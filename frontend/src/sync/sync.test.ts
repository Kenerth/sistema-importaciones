import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocalRepository } from '@/db/repository'
import { NodeSqliteDriver } from '@/db/node-driver'
import { uuidv7 } from '@/db/ids'
import {
  SyncApiError,
  SESSION_PARAM_KEY,
  SIN_NUMEROS_MESSAGE,
  SyncClient,
  buildSyncStatus,
  createConfiguredSyncClient,
  formatOutboxErrorWarning,
  isSyncConfigured,
  type SyncFetch,
} from './index'

const FIXED_NOW = '2026-11-15T12:00:00.000Z'
const BASE_URL = 'http://api.test'

const drivers: Array<{ close: () => Promise<void> }> = []

afterEach(async () => {
  vi.unstubAllEnvs()
  while (drivers.length > 0) {
    const driver = drivers.pop()
    await driver?.close()
  }
})

describe('sync configuration', () => {
  it('stays off without VITE_API_URL so the client is never created or called', async () => {
    vi.stubEnv('VITE_API_URL', '')
    expect(isSyncConfigured()).toBe(false)
    const { repo } = await openSeeded()
    let called = 0
    const fetchImpl: SyncFetch = async () => {
      called += 1
      throw new Error('network should not be used')
    }
    expect(createConfiguredSyncClient(repo, { fetchImpl })).toBeNull()
    expect(called).toBe(0)
  })

  it('uses VITE_API_URL when set and keeps the existing sync behavior', async () => {
    vi.stubEnv('VITE_API_URL', 'http://192.168.1.50:8787/')
    expect(isSyncConfigured()).toBe(true)
    const { repo } = await openSeeded()
    const { fetchImpl, calls } = recordingFetch(() =>
      jsonResponse({ cambios: [], cursor: 0, hayMas: false }),
    )
    const client = createConfiguredSyncClient(repo, { fetchImpl })
    expect(client).not.toBeNull()
    expect(client?.baseUrl).toBe('http://192.168.1.50:8787')
    await client?.pullChanges()
    expect(calls[0]?.url).toBe('http://192.168.1.50:8787/api/v1/sync/pull?cursor=0')
  })
})

async function openSeeded() {
  const driver = new NodeSqliteDriver(':memory:')
  drivers.push(driver)
  const repo = new LocalRepository(driver)
  await repo.migrate()
  await repo.seedIfEmpty(FIXED_NOW)
  await repo.setParametro(
    SESSION_PARAM_KEY,
    JSON.stringify({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      dispositivoId: uuidv7(),
      linkedAt: FIXED_NOW,
    }),
  )
  return { driver, repo }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

interface RecordedCall {
  url: string
  method: string
  body: Record<string, unknown> | null
  authorization: string | null
}

function recordingFetch(
  handler: (call: RecordedCall) => Response | Promise<Response>,
): { fetchImpl: SyncFetch; calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  const fetchImpl: SyncFetch = async (url, init) => {
    const headers = new Headers(init?.headers)
    const rawBody = typeof init?.body === 'string' ? init.body : null
    const call: RecordedCall = {
      url,
      method: init?.method ?? 'GET',
      body: rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null,
      authorization: headers.get('authorization'),
    }
    calls.push(call)
    return handler(call)
  }
  return { fetchImpl, calls }
}

describe('device linking and token persistence', () => {
  it('links with a single-use code, persists tokens and parses the error envelope', async () => {
    const { repo } = await openSeeded()
    await repo.setParametro(SESSION_PARAM_KEY, '')

    const deviceId = '10000000-0000-4000-8000-0000000000d1'
    let call = 0
    const { fetchImpl, calls } = recordingFetch(() => {
      call += 1
      if (call === 1) {
        return jsonResponse({
          accessToken: 'new-access',
          refreshToken: 'new-refresh',
          usuario: { id: 'user-1', usuario: 'mostrador-1', rol: 'operadora' },
          dispositivo: { id: deviceId, nombre: 'PC mostrador', tipo: 'escritorio' },
        })
      }
      return jsonResponse(
        { code: 'CODIGO_INVALIDO', message: 'El código de vinculación no es válido o ya fue utilizado' },
        401,
      )
    })

    const client = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl })
    const session = await client.linkDevice('CODE-001', { nombre: 'PC mostrador' })

    expect(session.accessToken).toBe('new-access')
    expect(session.refreshToken).toBe('new-refresh')
    expect(session.dispositivoId).toBe(deviceId)
    expect(calls[0]?.url).toBe(`${BASE_URL}/api/v1/dispositivos/vincular`)
    expect(calls[0]?.body).toMatchObject({ codigo: 'CODE-001', nombre: 'PC mostrador' })

    const stored = await repo.getParametro(SESSION_PARAM_KEY)
    expect(stored).toContain('new-access')
    expect(stored).toContain('new-refresh')
    const devices = await repo.listDispositivos()
    expect(devices.map((device) => device.id)).toContain(deviceId)

    await expect(client.linkDevice('CODE-001')).rejects.toMatchObject({
      code: 'CODIGO_INVALIDO',
      status: 401,
      message: 'El código de vinculación no es válido o ya fue utilizado',
    })
    expect(SyncApiError).toBeDefined()
  })

  it('refreshes the access token on 401 and persists the renewed tokens', async () => {
    const { repo } = await openSeeded()
    let authAttempt = 0
    const { fetchImpl, calls } = recordingFetch((call) => {
      if (call.url.endsWith('/api/v1/auth/refresh')) {
        expect(call.body).toEqual({ refreshToken: 'refresh-token' })
        return jsonResponse({ accessToken: 'renewed-access', refreshToken: 'renewed-refresh' })
      }
      authAttempt += 1
      if (authAttempt === 1) {
        return jsonResponse(
          { code: 'NO_AUTENTICADO', message: 'Debe iniciar sesión para continuar' },
          401,
        )
      }
      expect(call.authorization).toBe('Bearer renewed-access')
      return jsonResponse({ cambios: [], cursor: 0, hayMas: false })
    })

    const client = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl })
    await client.pullChanges()
    expect(calls.map((call) => call.url)).toEqual([
      `${BASE_URL}/api/v1/sync/pull?cursor=0`,
      `${BASE_URL}/api/v1/auth/refresh`,
      `${BASE_URL}/api/v1/sync/pull?cursor=0`,
    ])
    const stored = await repo.getParametro(SESSION_PARAM_KEY)
    expect(stored).toContain('renewed-access')
    expect(stored).toContain('renewed-refresh')
  })
})

describe('outbox push', () => {
  it('sends a mixed batch in one request and marks errors without stopping the rest', async () => {
    const { repo } = await openSeeded()
    const first = await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-cobre2',
      precioCentavos: 1100,
      vigenteDesde: FIXED_NOW,
    })
    const second = await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-lata',
      precioCentavos: 220,
      vigenteDesde: FIXED_NOW,
    })
    const third = await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-hierro',
      precioCentavos: 120,
      vigenteDesde: FIXED_NOW,
    })
    const rows = await repo.listOutbox()
    expect(rows).toHaveLength(3)

    const { fetchImpl, calls } = recordingFetch((call) => {
      expect(call.url).toBe(`${BASE_URL}/api/v1/sync/push`)
      expect(call.method).toBe('POST')
      expect(call.authorization).toBe('Bearer access-token')
      const body = call.body as { opIds: string[]; operaciones: unknown[] }
      expect(body.opIds).toEqual(rows.map((row) => row.op_id))
      expect(body.operaciones).toHaveLength(3)
      return jsonResponse({
        resultados: [
          { opId: rows[0].op_id, status: 'ok', ok: true },
          {
            opId: rows[1].op_id,
            status: 'error',
            ok: false,
            code: 'STOCK_INSUFICIENTE',
            message: 'No hay suficiente en bodega',
          },
          { opId: rows[2].op_id, status: 'ok', ok: true },
        ],
      })
    })

    const client = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl })
    const summary = await client.pushOutbox()

    expect(calls).toHaveLength(1)
    expect(summary).toMatchObject({ batches: 1, sent: 3, applied: 2, failed: 1 })
    expect(summary.failedOpIds).toEqual([rows[1].op_id])

    const remaining = await repo.listOutbox()
    expect(remaining).toHaveLength(1)
    expect(remaining[0]).toMatchObject({
      op_id: rows[1].op_id,
      entidad_id: second.id,
      intentos: 1,
      ultimo_error: 'STOCK_INSUFICIENTE',
    })
    expect(remaining[0]?.op_id).not.toBe(first.id)
    expect(third.id).toBe(rows[2].entidad_id)

    const status = await buildSyncStatus(repo)
    expect(status.failed).toBe(1)
    expect(status.warning).toBe('1 operación no se pudo sincronizar: STOCK_INSUFICIENTE')
    expect(formatOutboxErrorWarning(['STOCK_INSUFICIENTE'])).toBe(
      '1 operación no se pudo sincronizar: STOCK_INSUFICIENTE',
    )
  })

  it('splits more than 200 rows into batches and replays idempotently', async () => {
    const { driver, repo } = await openSeeded()
    const client0 = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl: async () => jsonResponse({}) })
    await client0.ensureDispositivo('dev-batch')
    const rows = []
    for (let index = 0; index < 205; index += 1) {
      const opId = uuidv7()
      const entidadId = `batch-${index}`
      await driver.execute(
        `INSERT INTO outbox (op_id, entidad, entidad_id, operacion, payload, creado_en, intentos, ultimo_error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [opId, 'precio', entidadId, 'upsert', JSON.stringify({ id: entidadId }), FIXED_NOW, 0, null],
      )
      rows.push({ opId, entidadId })
    }
    const appliedIds = new Set<string>()
    let pushCalls = 0
    const { fetchImpl, calls } = recordingFetch((call) => {
      pushCalls += 1
      const body = call.body as {
        opIds: string[]
        operaciones: Array<{ payload: { id: string } }>
      }
      expect(body.opIds.length).toBeLessThanOrEqual(200)
      const resultados = body.operaciones.map((op, index) => {
        const payloadId = op.payload.id
        if (appliedIds.has(payloadId)) {
          return { opId: body.opIds[index], status: 'ok', ok: true }
        }
        appliedIds.add(payloadId)
        return { opId: body.opIds[index], status: 'ok', ok: true }
      })
      return jsonResponse({ resultados })
    })

    const client = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl })
    const summary = await client.pushOutbox()
    expect(summary.batches).toBe(2)
    expect(summary.sent).toBe(205)
    expect(summary.applied).toBe(205)
    expect(calls.map((call) => (call.body as { opIds: string[] }).opIds.length)).toEqual([
      200, 5,
    ])
    expect(await repo.listOutbox()).toHaveLength(0)
    expect(pushCalls).toBe(2)
    expect(appliedIds.size).toBe(205)

    // Replaying the same outbox row is safe: the server accepts it again and nothing duplicates.
    const replay = rows[0]
    await driver.execute(
      `INSERT INTO outbox (op_id, entidad, entidad_id, operacion, payload, creado_en, intentos, ultimo_error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        replay.opId,
        'precio',
        replay.entidadId,
        'upsert',
        JSON.stringify({ id: replay.entidadId }),
        FIXED_NOW,
        0,
        null,
      ],
    )
    await client.pushOutbox()
    expect(await repo.listOutbox()).toHaveLength(0)
    expect(appliedIds.size).toBe(205)
    expect(pushCalls).toBe(3)
  })

  it('retries failed operations on the next push and clears them once accepted', async () => {
    const { repo } = await openSeeded()
    await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-cobre2',
      precioCentavos: 1100,
      vigenteDesde: FIXED_NOW,
    })
    await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-lata',
      precioCentavos: 220,
      vigenteDesde: FIXED_NOW,
    })
    const rows = await repo.listOutbox()

    let attempt = 0
    const { fetchImpl, calls } = recordingFetch((call) => {
      attempt += 1
      const body = call.body as { opIds: string[] }
      if (attempt === 1) {
        return jsonResponse({
          resultados: body.opIds.map((opId, index) =>
            index === 1
              ? {
                  opId,
                  status: 'error',
                  ok: false,
                  code: 'STOCK_INSUFICIENTE',
                  message: 'No hay suficiente en bodega',
                }
              : { opId, status: 'ok', ok: true },
          ),
        })
      }
      return jsonResponse({
        resultados: body.opIds.map((opId) => ({ opId, status: 'ok', ok: true })),
      })
    })

    const client = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl })
    await client.pushOutbox()
    let pending = await repo.listOutbox()
    expect(pending).toHaveLength(1)
    expect(pending[0]).toMatchObject({ op_id: rows[1].op_id, intentos: 1, ultimo_error: 'STOCK_INSUFICIENTE' })

    await client.pushOutbox()
    pending = await repo.listOutbox()
    expect(pending).toHaveLength(0)
    expect(calls).toHaveLength(2)
    expect((calls[1]?.body as { opIds: string[] }).opIds).toEqual([rows[1].op_id])
  })
})

describe('pull', () => {
  it('applies upserts and deletes across pages and advances sync_cursor in the same transaction', async () => {
    const driver = new NodeSqliteDriver(':memory:')
    drivers.push(driver)
    const repo = new LocalRepository(driver)
    await repo.migrate()
    await repo.setParametro(
      SESSION_PARAM_KEY,
      JSON.stringify({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        dispositivoId: uuidv7(),
      }),
    )
    await driver.execute(
      'INSERT INTO proveedor (id, nombre, es_general, es_sucursal, activo) VALUES (?, ?, ?, ?, ?)',
      ['p-old', 'Viejo', 0, 0, 1],
    )

    const materialId = 'm-sync-1'
    const proveedorId = 'p-sync-1'
    const precioId = 'precio-sync-1'
    const { fetchImpl, calls } = recordingFetch((call) => {
      if (call.url.endsWith('cursor=0')) {
        return jsonResponse({
          cambios: [
            {
              seq: 4,
              entidad: 'material',
              entidadId: materialId,
              operacion: 'upsert',
              payload: {
                id: materialId,
                codigo: 'ZN',
                nombre: 'Zinc',
                unidad: 'kg',
                activo: true,
                creadoEn: FIXED_NOW,
              },
              serverTs: FIXED_NOW,
            },
            {
              seq: 5,
              entidad: 'proveedor',
              entidadId: proveedorId,
              operacion: 'upsert',
              payload: {
                id: proveedorId,
                nombre: 'Cliente Sync',
                esGeneral: false,
                esSucursal: false,
                activo: true,
                creadoEn: FIXED_NOW,
              },
              serverTs: FIXED_NOW,
            },
            {
              seq: 6,
              entidad: 'proveedor',
              entidadId: 'p-old',
              operacion: 'delete',
              payload: { id: 'p-old' },
              serverTs: FIXED_NOW,
            },
          ],
          cursor: 6,
          hayMas: true,
        })
      }
      if (call.url.endsWith('cursor=6')) {
        return jsonResponse({
          cambios: [
            {
              seq: 7,
              entidad: 'precio',
              entidadId: precioId,
              operacion: 'upsert',
              payload: {
                id: precioId,
                clienteId: proveedorId,
                materialId,
                precioCentavos: 1250,
                vigenteDesde: FIXED_NOW,
                motivo: 'Precio sync',
                creadoEn: FIXED_NOW,
              },
              serverTs: FIXED_NOW,
            },
          ],
          cursor: 7,
          hayMas: false,
        })
      }
      throw new Error(`Unexpected pull url ${call.url}`)
    })

    const client = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl })
    const summary = await client.pullChanges()

    expect(calls.map((call) => call.url)).toEqual([
      `${BASE_URL}/api/v1/sync/pull?cursor=0`,
      `${BASE_URL}/api/v1/sync/pull?cursor=6`,
    ])
    expect(summary).toMatchObject({ pages: 2, applied: 4, cursor: 7 })
    expect(await repo.getSyncCursor('cambio')).toBe(7)

    const state = await repo.loadState()
    expect(state.materiales.find((material) => material.id === materialId)).toMatchObject({
      nombre: 'Zinc',
      unidad: 'kg',
    })
    expect(state.proveedores.map((proveedor) => proveedor.id)).toContain(proveedorId)
    expect(state.proveedores.map((proveedor) => proveedor.id)).not.toContain('p-old')
    expect(
      state.precios.find(
        (precio) => precio.clienteId === proveedorId && precio.materialId === materialId,
      )?.precioCentavos,
    ).toBe(1250)

    // An already advanced cursor does not re-fetch older changes.
    const { fetchImpl: emptyFetch, calls: emptyCalls } = recordingFetch(() =>
      jsonResponse({ cambios: [], cursor: 7, hayMas: false }),
    )
    const client2 = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl: emptyFetch })
    await client2.pullChanges()
    expect(emptyCalls[0]?.url).toBe(`${BASE_URL}/api/v1/sync/pull?cursor=7`)
  })
})

describe('numbering ranges', () => {
  it('reserves a range, consumes it locally and blocks with the exact message when exhausted offline', async () => {
    const { repo } = await openSeeded()
    let reserveCalls = 0
    const { fetchImpl, calls } = recordingFetch((call) => {
      expect(call.url).toBe(`${BASE_URL}/api/v1/sync/numero`)
      expect(call.body).toEqual({ serie: 'C', cantidad: 2 })
      reserveCalls += 1
      return jsonResponse({ desde: 5, hasta: 6 })
    })

    const client = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl })
    expect(await client.takeNumber('C', { cantidad: 2 })).toBe(5)
    expect(await client.takeNumber('C', { cantidad: 2 })).toBe(6)
    expect(reserveCalls).toBe(1)
    expect(calls).toHaveLength(1)

    const ranges = await repo.listNumberingRanges('C')
    expect(ranges).toHaveLength(1)
    expect(ranges[0]).toMatchObject({ serie: 'C', desde: 5, hasta: 6, siguiente: 7 })

    const offlineFetch: SyncFetch = async () => {
      throw new TypeError('fetch failed')
    }
    const offlineClient = new SyncClient(repo, { baseUrl: BASE_URL, fetchImpl: offlineFetch })
    await expect(offlineClient.takeNumber('C', { cantidad: 2 })).rejects.toThrow(
      SIN_NUMEROS_MESSAGE,
    )
    await expect(offlineClient.takeNumber('C', { cantidad: 2 })).rejects.toThrow(
      'Sin números disponibles hasta reconectar',
    )

    const status = await buildSyncStatus(repo, { numberingBlocked: true })
    expect(status.numberingWarning).toBe('Sin números disponibles hasta reconectar')
    expect(status.numberingBlocked).toBe(true)
  })
})
