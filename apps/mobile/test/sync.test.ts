import { describe, expect, it } from 'vitest'
import { ApiClient } from '../src/api/client'
import { OfflineStore } from '../src/lib/cache'
import { SyncEngine } from '../src/lib/sync'
import { MemoryCacheDriver, MemoryTokenStorage } from './memory'

const BASE_URL = 'https://api.test'
const NOW = new Date('2026-11-15T12:00:00.000Z')
const USER = {
  id: 'user-1',
  nombre: 'Socia',
  usuario: 'socia',
  email: 'socia@ejemplo.test',
  rol: 'jefe' as const,
  activo: true,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

interface Call {
  url: string
  method: string
  body: Record<string, unknown> | null
}

async function createRuntime(
  handler: (call: Call) => Response | Promise<Response>,
  options: { withSession?: boolean } = {},
) {
  const driver = new MemoryCacheDriver()
  const store = new OfflineStore(driver, () => NOW)
  await store.initialize()
  const tokenStorage = new MemoryTokenStorage()
  if (options.withSession !== false) {
    await tokenStorage.save({ accessToken: 'access-1', refreshToken: 'refresh-1', usuario: USER })
  }
  const calls: Call[] = []
  const api = new ApiClient({
    baseUrl: BASE_URL,
    tokenStorage,
    fetchImpl: async (url, init) => {
      const headers = new Headers(init?.headers)
      const rawBody = typeof init?.body === 'string' ? init.body : null
      const call: Call = {
        url,
        method: init?.method ?? 'GET',
        body: rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null,
      }
      void headers
      calls.push(call)
      return handler(call)
    },
  })
  const engine = new SyncEngine({ api, store, now: () => NOW })
  return { driver, store, tokenStorage, api, engine, calls }
}

const SNAPSHOT_RESPONSES: Record<string, unknown> = {
  '/api/v1/proveedores?incluirSucursal=true': [
    { id: 'general', nombre: 'Cliente común', esGeneral: true, esSucursal: false, activo: true },
    { id: 'tipitapa', nombre: 'Tipitapa', esGeneral: false, esSucursal: true, activo: true },
  ],
  '/api/v1/materiales': [
    { id: 'cobre', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb', activo: true },
  ],
  '/api/v1/precios': [
    {
      id: 'price-general-cobre',
      clienteId: 'general',
      materialId: 'cobre',
      precioCentavos: 1000,
      vigenteDesde: '2026-11-01T00:00:00.000Z',
    },
  ],
  '/api/v1/inventario': [
    {
      materialId: 'cobre',
      nombre: 'Cobre No. 2',
      unidad: 'lb',
      stock: 239,
      gramos: 108408,
      movimientos: [],
    },
  ],
  '/api/v1/facturas?sucursal=false': [],
}

function syncHandler(
  call: Call,
  overrides: {
    push?: (body: Record<string, unknown>) => unknown
    pull?: (cursor: number) => unknown
    failAll?: boolean
  } = {},
): Response | Promise<Response> {
  if (overrides.failAll) throw new TypeError('Network request failed')
  const path = call.url.replace(BASE_URL, '')
  if (path === '/api/v1/sync/push' && call.body) {
    const defaultPush = {
      resultados: ((call.body.opIds as string[]) ?? []).map((opId) => ({
        opId,
        ok: true,
        status: 'ok',
      })),
    }
    return jsonResponse(overrides.push ? overrides.push(call.body) : defaultPush)
  }
  if (path.startsWith('/api/v1/sync/pull')) {
    const cursor = Number(new URL(call.url).searchParams.get('cursor') ?? '0')
    return jsonResponse(
      overrides.pull ? overrides.pull(cursor) : { cambios: [], cursor, hayMas: false },
    )
  }
  if (path in SNAPSHOT_RESPONSES) return jsonResponse(SNAPSHOT_RESPONSES[path])
  return jsonResponse({ code: 'NO_ENCONTRADO', message: `Sin ruta ${path}` }, 404)
}

describe('offline sync engine', () => {
  it('pushes the outbox, pulls anticipos, refreshes allowed reads and persists cursor/timestamps', async () => {
    const { store, engine, calls } = await createRuntime((call) =>
      syncHandler(call, {
        pull: (cursor) =>
          cursor === 0
            ? {
                cambios: [
                  {
                    seq: 7,
                    entidad: 'movimiento_anticipo',
                    entidadId: 'mov-1',
                    operacion: 'upsert',
                    payload: {
                      id: 'mov-1',
                      proveedorId: 'rosa',
                      fecha: '2026-11-10T15:00:00.000Z',
                      tipo: 'entrega',
                      montoCentavos: 150000,
                    },
                  },
                ],
                cursor: 7,
                hayMas: false,
              }
            : { cambios: [], cursor, hayMas: false },
      }),
    )
    await store.setSnapshot(
      'proveedores',
      [],
      '2026-11-15T10:00:00.000Z',
    )
    const queued = await store.enqueuePriceChange({
      clienteId: 'rosa',
      materialId: 'cobre',
      precioCentavos: 1150,
    })

    const result = await engine.sync()

    expect(result.online).toBe(true)
    expect(result.error).toBeNull()
    expect(result.warning).toBeNull()
    expect(result.errors).toEqual([])
    expect(result.pushed).toMatchObject({ batches: 1, sent: 1, applied: 1, failed: 0 })
    expect(result.pulled).toMatchObject({ pages: 1, applied: 1, cursor: 7 })

    const pushCall = calls.find((call) => call.url.endsWith('/api/v1/sync/push'))
    expect(pushCall?.method).toBe('POST')
    expect(pushCall?.body).toMatchObject({
      opIds: [queued.opId],
      operaciones: [
        {
          entidad: 'precio',
          entidadId: queued.entidadId,
          operacion: 'upsert',
          payload: queued.payload,
        },
      ],
    })

    const readPaths = calls
      .filter((call) => call.url !== `${BASE_URL}/api/v1/sync/push` && !call.url.includes('/sync/pull'))
      .map((call) => call.url.replace(BASE_URL, ''))
      .sort()
    expect(readPaths).toEqual(Object.keys(SNAPSHOT_RESPONSES).sort())

    expect(await store.listOutbox()).toEqual([])
    expect(await store.getCursor()).toBe(7)
    expect(await store.getLastSyncAt()).toBe(NOW.toISOString())
    expect((await store.getSnapshot('proveedores'))?.fetchedAt).toBe(NOW.toISOString())
    expect((await store.getSnapshot<unknown[]>('proveedores'))?.data).toHaveLength(2)
    expect(await store.listAnticipos()).toEqual([
      expect.objectContaining({
        id: 'mov-1',
        clienteId: 'rosa',
        tipo: 'entrega',
        montoCentavos: 150000,
      }),
    ])
  })

  it('keeps rejected operations with their code, continues the rest and formats the exact warning', async () => {
    const { store, engine } = await createRuntime((call) =>
      syncHandler(call, {
        push: (body) => {
          const opIds = (body.opIds as string[]) ?? []
          const operaciones = (body.operaciones as Array<{ entidad: string }>) ?? []
          return {
            resultados: opIds.map((opId, index) => {
              const ok = operaciones[index]?.entidad !== 'proveedor'
              return {
                opId,
                ok,
                status: ok ? 'ok' : 'error',
                ...(ok
                  ? {}
                  : {
                      code: 'DATOS_INVALIDOS',
                      message: 'El precio debe ser un entero no negativo en centavos',
                    }),
              }
            }),
          }
        },
      }),
    )
    await store.setSnapshot('proveedores', [], '2026-11-15T10:00:00.000Z')
    await store.enqueuePriceChange({
      clienteId: 'rosa',
      materialId: 'cobre',
      precioCentavos: 1150,
    })
    const failing = await store.enqueueNewProvider({ nombre: 'Cliente Nuevo' })

    const result = await engine.sync()

    expect(result.online).toBe(true)
    expect(result.warning).toBe('1 operación no se pudo sincronizar: DATOS_INVALIDOS')
    expect(result.errors).toEqual([
      {
        opId: failing.row.opId,
        code: 'DATOS_INVALIDOS',
        message: 'El precio debe ser un entero no negativo en centavos',
      },
    ])
    expect(result.pushed).toMatchObject({ sent: 2, applied: 1, failed: 1 })

    const outbox = await store.listOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({
      opId: failing.row.opId,
      intentos: 1,
      ultimoError: 'DATOS_INVALIDOS',
    })
    // The valid read snapshots still refreshed even though one write failed.
    expect((await store.getSnapshot<unknown[]>('proveedores'))?.data).toHaveLength(2)

    const second = await engine.sync()
    expect(second.warning).toBe('1 operación no se pudo sincronizar: DATOS_INVALIDOS')
    expect((await store.listOutbox())[0]).toMatchObject({ intentos: 2 })
  })

  it('reports offline without losing the outbox or cached snapshots', async () => {
    const { store, engine } = await createRuntime((call) =>
      syncHandler(call, { failAll: true }),
    )
    await store.setSnapshot('proveedores', [{ id: 'cached', nombre: 'Cacheado' }], '2026-11-15T10:00:00.000Z')
    await store.enqueuePriceChange({
      clienteId: 'rosa',
      materialId: 'cobre',
      precioCentavos: 1150,
    })

    const result = await engine.sync()

    expect(result.online).toBe(false)
    expect(result.error).toEqual({
      code: 'SIN_CONEXION',
      message: 'No hay conexión con el servidor',
    })
    expect(await store.listOutbox()).toHaveLength(1)
    const cached = await store.getSnapshot<Array<Record<string, unknown>>>('proveedores')
    expect(cached?.fetchedAt).toBe('2026-11-15T10:00:00.000Z')
    expect(cached?.data).toEqual([{ id: 'cached', nombre: 'Cacheado' }])
  })
})
