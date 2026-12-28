import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import type { Db } from '../src/db/db.js'
import { createTestDatabase, type TestDatabase } from './helpers/db.js'
import {
  authHeader,
  createUser,
  loginAs,
  prepareDatabase,
  type LoginBody,
} from './helpers/fixtures.js'

interface MaterialDto {
  id: string
  codigo: string
  nombre: string
  unidad: string
}

interface ProveedorDto {
  id: string
  nombre: string
  esGeneral: boolean
  esSucursal: boolean
}

interface CambioDto {
  seq: number
  entidad: string
  entidadId: string
  operacion: string
  payload: Record<string, unknown>
  serverTs: string
}

interface PullDto {
  cambios: CambioDto[]
  cursor: number
  hayMas: boolean
}

interface PushResultDto {
  opId: string | null
  entidad: string
  entidadId: string | null
  status: 'ok' | 'error'
  ok: boolean
  code?: string
  message?: string
}

interface PushDto {
  resultados: PushResultDto[]
}

interface LinkDto {
  accessToken: string
  refreshToken: string
  usuario: { id: string; usuario: string; rol: string }
  dispositivo: { id: string; nombre: string; tipo: string; usuarioId: string }
}

const FECHA_COMPRA = '2026-11-20T15:00:00.000Z'
const FECHA_VENTA = '2026-11-21T15:00:00.000Z'
const FECHA_ANTICIPO = '2026-11-18T15:00:00.000Z'

function decodeJwtPayload(token: string): Record<string, unknown> {
  const [, payload] = token.split('.')
  if (!payload) throw new Error('JWT sin payload')
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>
}

describe('sync push/pull, numbering and device linking', () => {
  let ctx: TestDatabase
  let db: Db
  let app: FastifyInstance
  let operadora: LoginBody
  let cobre: MaterialDto
  let lata: MaterialDto
  let bronce: MaterialDto
  let hierro: MaterialDto
  let rosa: ProveedorDto

  const headers = () => authHeader(operadora.accessToken)

  async function latestCursor(): Promise<number> {
    let cursor = 0
    for (;;) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/sync/pull?cursor=${cursor}`,
        headers: headers(),
      })
      expect(res.statusCode).toBe(200)
      const body = res.json<PullDto>()
      if (!body.hayMas) return body.cursor
      cursor = body.cursor
    }
  }

  async function collectChanges(from: number): Promise<CambioDto[]> {
    const all: CambioDto[] = []
    let cursor = from
    for (;;) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/sync/pull?cursor=${cursor}`,
        headers: headers(),
      })
      expect(res.statusCode).toBe(200)
      const body = res.json<PullDto>()
      all.push(...body.cambios)
      cursor = body.cursor
      if (!body.hayMas) break
    }
    return all
  }

  async function insertDeviceWithCode(nombre: string, codigo: string): Promise<string> {
    const { rows } = await ctx.pool.query<{ id: string }>(
      `insert into dispositivo (nombre, tipo, codigo_vinculacion)
       values ($1, 'escritorio', $2) returning id`,
      [nombre, codigo],
    )
    const row = rows[0]
    if (!row) throw new Error('No se pudo crear el dispositivo de prueba')
    return row.id
  }

  async function linkDevice(codigo: string, nombre?: string): Promise<LinkDto> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/dispositivos/vincular',
      payload: { codigo, ...(nombre ? { nombre } : {}) },
    })
    expect(res.statusCode).toBe(200)
    return res.json<LinkDto>()
  }

  beforeAll(async () => {
    ctx = await createTestDatabase()
    db = await prepareDatabase(ctx)
    app = buildApp({ pool: ctx.pool }, { logger: false })
    await createUser(db, { usuario: 'mostrador', rol: 'operadora' })
    operadora = await loginAs(app, 'mostrador')

    const materialesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: headers(),
    })
    expect(materialesRes.statusCode).toBe(200)
    const materiales = materialesRes.json<MaterialDto[]>()
    cobre = materiales.find((m) => m.nombre === 'Cobre No. 2') as MaterialDto
    lata = materiales.find((m) => m.nombre === 'Lata') as MaterialDto
    bronce = materiales.find((m) => m.nombre === 'Bronce') as MaterialDto
    hierro = materiales.find((m) => m.nombre === 'Hierro') as MaterialDto
    if (!cobre || !lata || !bronce || !hierro) throw new Error('Faltan materiales del seed')

    const rosaRes = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: headers(),
      payload: { nombre: 'Rosa Pérez' },
    })
    expect(rosaRes.statusCode).toBe(201)
    rosa = rosaRes.json<ProveedorDto>()
  })

  afterAll(async () => {
    await app.close()
    await ctx.close()
  })

  it('vincula un dispositivo con código de un solo uso y lo invalida tras usarlo', async () => {
    const deviceId = await insertDeviceWithCode('PC pre-registrada', 'CODE-UNICO-001')

    const linked = await linkDevice('CODE-UNICO-001', 'PC del mostrador')
    expect(linked.usuario.rol).toBe('operadora')
    expect(linked.dispositivo).toMatchObject({
      id: deviceId,
      nombre: 'PC del mostrador',
      tipo: 'escritorio',
    })
    expect(linked.dispositivo.usuarioId).toBe(linked.usuario.id)
    expect(typeof linked.accessToken).toBe('string')
    expect(typeof linked.refreshToken).toBe('string')

    const jwt = decodeJwtPayload(linked.accessToken)
    expect(jwt.rol).toBe('operadora')
    expect(jwt.sub).toBe(linked.usuario.id)

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: authHeader(linked.accessToken),
    })
    expect(me.statusCode).toBe(200)
    expect(me.json()).toMatchObject({ rol: 'operadora', activo: true })

    const reused = await app.inject({
      method: 'POST',
      url: '/api/v1/dispositivos/vincular',
      payload: { codigo: 'CODE-UNICO-001' },
    })
    expect(reused.statusCode).toBe(401)
    expect(reused.json()).toMatchObject({ code: 'CODIGO_INVALIDO' })

    const { rows } = await ctx.pool.query<{ codigo_vinculacion: string | null }>(
      `select codigo_vinculacion from dispositivo where id = $1`,
      [deviceId],
    )
    expect(rows[0]?.codigo_vinculacion).toBeNull()

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/dispositivos/vincular',
      payload: { codigo: 'NO-EXISTE' },
    })
    expect(unknown.statusCode).toBe(401)
    expect(unknown.json()).toMatchObject({ code: 'CODIGO_INVALIDO' })
  })

  it('push aplica una compra y es idempotente al reenviar la misma operación', async () => {
    const compraId = '10000000-0000-4000-8000-000000000001'
    const opId = '10000000-0000-4000-8000-0000000000a1'
    const payload = {
      id: compraId,
      fecha: FECHA_COMPRA,
      proveedorId: rosa.id,
      items: [
        {
          materialId: cobre.id,
          precioCentavos: 1100,
          pesadas: [{ peso: 12, tara: 2 }],
        },
      ],
    }
    const body = {
      opIds: [opId],
      operaciones: [
        {
          entidad: 'comprobante',
          entidadId: compraId,
          operacion: 'upsert',
          payload,
        },
      ],
    }

    const push = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: headers(),
      payload: body,
    })
    expect(push.statusCode).toBe(200)
    const result = push.json<PushDto>().resultados
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ opId, status: 'ok', ok: true, entidadId: compraId })

    const facturas = await app.inject({
      method: 'GET',
      url: '/api/v1/facturas',
      headers: headers(),
    })
    expect(facturas.json<Array<{ id: string }>>().filter((f) => f.id === compraId)).toHaveLength(1)

    const invBefore = await app.inject({
      method: 'GET',
      url: '/api/v1/inventario',
      headers: headers(),
    })
    const stockBefore = invBefore
      .json<Array<{ materialId: string; stock: number }>>()
      .find((row) => row.materialId === cobre.id)?.stock
    expect(stockBefore).toBe(10)

    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: headers(),
      payload: body,
    })
    expect(replay.statusCode).toBe(200)
    expect(replay.json<PushDto>().resultados[0]).toMatchObject({ status: 'ok', ok: true })

    const facturasAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/facturas',
      headers: headers(),
    })
    expect(
      facturasAfter.json<Array<{ id: string }>>().filter((f) => f.id === compraId),
    ).toHaveLength(1)
    const invAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/inventario',
      headers: headers(),
    })
    expect(
      invAfter
        .json<Array<{ materialId: string; stock: number }>>()
        .find((row) => row.materialId === cobre.id)?.stock,
    ).toBe(10)
  })

  it('push no frena el lote ante una op inválida y rechaza la segunda venta sin stock', async () => {
    const stockCompraId = '10000000-0000-4000-8000-000000000010'
    const saleA = '10000000-0000-4000-8000-000000000011'
    const saleB = '10000000-0000-4000-8000-000000000012'
    const ajusteId = '10000000-0000-4000-8000-000000000013'

    const seedStock = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: headers(),
      payload: {
        opIds: ['10000000-0000-4000-8000-0000000000a2'],
        operaciones: [
          {
            entidad: 'comprobante',
            entidadId: stockCompraId,
            operacion: 'upsert',
            payload: {
              id: stockCompraId,
              fecha: FECHA_COMPRA,
              proveedorId: rosa.id,
              items: [
                {
                  materialId: hierro.id,
                  precioCentavos: 100,
                  pesadas: [{ peso: 10, tara: 0 }],
                },
              ],
            },
          },
        ],
      },
    })
    expect(seedStock.statusCode).toBe(200)
    expect(seedStock.json<PushDto>().resultados[0]?.status).toBe('ok')

    const batch = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: headers(),
      payload: {
        opIds: [
          '10000000-0000-4000-8000-0000000000a3',
          '10000000-0000-4000-8000-0000000000a4',
          '10000000-0000-4000-8000-0000000000a5',
        ],
        operaciones: [
          {
            entidad: 'comprobante',
            entidadId: saleA,
            operacion: 'upsert',
            payload: {
              id: saleA,
              fecha: FECHA_VENTA,
              items: [{ materialId: hierro.id, cantidad: 7, precioCentavos: 200 }],
            },
          },
          {
            entidad: 'comprobante',
            entidadId: saleB,
            operacion: 'upsert',
            payload: {
              id: saleB,
              fecha: FECHA_VENTA,
              items: [{ materialId: hierro.id, cantidad: 7, precioCentavos: 200 }],
            },
          },
          {
            entidad: 'ajuste_inventario',
            entidadId: ajusteId,
            operacion: 'upsert',
            payload: {
              id: ajusteId,
              materialId: bronce.id,
              cantidadGramos: 4536,
              tipo: 'inicial',
              fecha: FECHA_VENTA,
            },
          },
        ],
      },
    })
    expect(batch.statusCode).toBe(200)
    const results = batch.json<PushDto>().resultados
    expect(results).toHaveLength(3)
    expect(results[0]).toMatchObject({ entidadId: saleA, status: 'ok', ok: true })
    expect(results[1]).toMatchObject({
      entidadId: saleB,
      status: 'error',
      ok: false,
      code: 'STOCK_INSUFICIENTE',
    })
    expect(results[2]).toMatchObject({ entidadId: ajusteId, status: 'ok', ok: true })

    const facturas = await app.inject({
      method: 'GET',
      url: '/api/v1/facturas',
      headers: headers(),
    })
    const docs = facturas.json<Array<{ id: string }>>()
    expect(docs.filter((doc) => doc.id === saleA)).toHaveLength(1)
    expect(docs.filter((doc) => doc.id === saleB)).toHaveLength(0)

    const inventario = await app.inject({
      method: 'GET',
      url: '/api/v1/inventario',
      headers: headers(),
    })
    const rows = inventario.json<Array<{ materialId: string; stock: number }>>()
    expect(rows.find((row) => row.materialId === hierro.id)?.stock).toBe(3)
    expect(rows.find((row) => row.materialId === bronce.id)?.stock).toBe(10)
  })

  it('pull devuelve cambios con seq > cursor, en orden y con paginación por lote', async () => {
    const baseline = await latestCursor()

    const providerRes = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: headers(),
      payload: { nombre: 'Cliente Pull' },
    })
    expect(providerRes.statusCode).toBe(201)
    const provider = providerRes.json<ProveedorDto>()

    const priceRes = await app.inject({
      method: 'POST',
      url: '/api/v1/precios',
      headers: headers(),
      payload: {
        clienteId: provider.id,
        materialId: cobre.id,
        precioCentavos: 1234,
        motivo: 'Precio de pull',
      },
    })
    expect(priceRes.statusCode).toBe(201)

    const first = await app.inject({
      method: 'GET',
      url: `/api/v1/sync/pull?cursor=${baseline}&limit=1`,
      headers: headers(),
    })
    expect(first.statusCode).toBe(200)
    const firstBody = first.json<PullDto>()
    expect(firstBody.cambios).toHaveLength(1)
    expect(firstBody.hayMas).toBe(true)
    expect(firstBody.cursor).toBe(firstBody.cambios[0]?.seq)
    expect(firstBody.cursor).toBeGreaterThan(baseline)
    expect(firstBody.cambios[0]).toMatchObject({
      entidad: 'proveedor',
      entidadId: provider.id,
      operacion: 'upsert',
    })
    expect(Number.isNaN(Date.parse(firstBody.cambios[0]?.serverTs ?? ''))).toBe(false)

    const second = await app.inject({
      method: 'GET',
      url: `/api/v1/sync/pull?cursor=${firstBody.cursor}&limit=5`,
      headers: headers(),
    })
    expect(second.statusCode).toBe(200)
    const secondBody = second.json<PullDto>()
    expect(secondBody.cambios.length).toBeGreaterThanOrEqual(1)
    expect(secondBody.cambios[0]).toMatchObject({ entidad: 'precio' })
    expect(secondBody.cambios[0]?.seq).toBeGreaterThan(firstBody.cursor)
    expect(secondBody.hayMas).toBe(false)

    const empty = await app.inject({
      method: 'GET',
      url: `/api/v1/sync/pull?cursor=${secondBody.cursor}`,
      headers: headers(),
    })
    expect(empty.statusCode).toBe(200)
    expect(empty.json<PullDto>()).toMatchObject({
      cambios: [],
      cursor: secondBody.cursor,
      hayMas: false,
    })

    const invalid = await app.inject({
      method: 'GET',
      url: '/api/v1/sync/pull?cursor=abc',
      headers: headers(),
    })
    expect(invalid.statusCode).toBe(400)
    expect(invalid.json()).toMatchObject({ code: 'DATOS_INVALIDOS' })
  })

  it('registra cambio en todas las escrituras y guarda fecha del dispositivo y server_ts', async () => {
    const baseline = await latestCursor()

    const providerRes = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: headers(),
      payload: { nombre: 'Proveedor Cambios', telefono: '8888-0000' },
    })
    expect(providerRes.statusCode).toBe(201)
    const provider = providerRes.json<ProveedorDto>()

    const materialRes = await app.inject({
      method: 'POST',
      url: '/api/v1/materiales',
      headers: headers(),
      payload: { nombre: 'Zinc', unidad: 'kg', precioGeneral: 1250 },
    })
    expect(materialRes.statusCode).toBe(201)
    const zinc = materialRes.json<MaterialDto>()

    const priceRes = await app.inject({
      method: 'POST',
      url: '/api/v1/precios',
      headers: headers(),
      payload: {
        clienteId: provider.id,
        materialId: cobre.id,
        precioCentavos: 1200,
        motivo: 'Precio de cambios',
      },
    })
    expect(priceRes.statusCode).toBe(201)
    const price = priceRes.json<{ id: string }>()

    const ajusteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ajustes-inventario',
      headers: headers(),
      payload: {
        id: '10000000-0000-4000-8000-000000000020',
        materialId: bronce.id,
        cantidadGramos: 4536,
        tipo: 'inicial',
        nota: 'Conteo',
        fecha: FECHA_COMPRA,
      },
    })
    expect(ajusteRes.statusCode).toBe(201)

    const anticipoRes = await app.inject({
      method: 'POST',
      url: '/api/v1/anticipos',
      headers: headers(),
      payload: {
        id: '10000000-0000-4000-8000-000000000021',
        proveedorId: provider.id,
        montoCentavos: 5000,
        fecha: FECHA_ANTICIPO,
      },
    })
    expect(anticipoRes.statusCode).toBe(201)

    const compraId = '10000000-0000-4000-8000-000000000022'
    const compraRes = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: compraId,
        fecha: FECHA_COMPRA,
        proveedorId: provider.id,
        anticipoAplicadoCentavos: 5000,
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 1000,
            pesadas: [{ peso: 5, tara: 0 }],
          },
        ],
      },
    })
    expect(compraRes.statusCode).toBe(201)

    const anularRes = await app.inject({
      method: 'POST',
      url: `/api/v1/compras/${compraId}/anular`,
      headers: headers(),
      payload: { motivo: 'Prueba de cambios' },
    })
    expect(anularRes.statusCode).toBe(200)

    const ventaId = '10000000-0000-4000-8000-000000000023'
    const ventaRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ventas',
      headers: headers(),
      payload: {
        id: ventaId,
        fecha: FECHA_VENTA,
        items: [{ materialId: bronce.id, cantidad: 1, precioCentavos: 500 }],
      },
    })
    expect(ventaRes.statusCode).toBe(201)

    const cambios = await collectChanges(baseline)
    const entities = new Set(cambios.map((c) => c.entidad))
    for (const expected of [
      'material',
      'proveedor',
      'precio',
      'comprobante',
      'ajuste_inventario',
      'movimiento_anticipo',
    ]) {
      expect(entities, expected).toContain(expected)
    }
    expect(cambios.some((c) => c.entidad === 'material' && c.entidadId === zinc.id)).toBe(true)
    expect(cambios.some((c) => c.entidad === 'precio' && c.entidadId === price.id)).toBe(true)
    expect(cambios.every((c) => c.operacion === 'upsert')).toBe(true)
    expect(cambios.every((c) => !Number.isNaN(Date.parse(c.serverTs)))).toBe(true)

    const compraCambios = cambios.filter(
      (c) => c.entidad === 'comprobante' && c.entidadId === compraId,
    )
    expect(compraCambios.length).toBeGreaterThanOrEqual(2)
    expect(compraCambios[0]?.payload.fecha).toBe(FECHA_COMPRA)
    expect(compraCambios.some((c) => c.payload.estado === 'anulada')).toBe(true)
    expect(cambios.some((c) => c.entidad === 'comprobante' && c.entidadId === ventaId)).toBe(true)
  })

  it('reserva rangos de numeración por serie sin solaparse entre dispositivos', async () => {
    const device1Id = await insertDeviceWithCode('Caja 1', 'CODE-RANGO-001')
    const device2Id = await insertDeviceWithCode('Caja 2', 'CODE-RANGO-002')
    const link1 = await linkDevice('CODE-RANGO-001')
    const link2 = await linkDevice('CODE-RANGO-002')
    expect(link1.dispositivo.id).toBe(device1Id)
    expect(link2.dispositivo.id).toBe(device2Id)

    const reserve = async (token: string, serie: string, cantidad: number) => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/sync/numero',
        headers: authHeader(token),
        payload: { serie, cantidad },
      })
      expect(res.statusCode).toBe(200)
      return res.json<{ desde: number; hasta: number }>()
    }

    const c1 = await reserve(link1.accessToken, 'C', 10)
    const c2 = await reserve(link2.accessToken, 'C', 10)
    const c3 = await reserve(link1.accessToken, 'C', 5)
    expect(c1.hasta - c1.desde + 1).toBe(10)
    expect(c2.desde).toBe(c1.hasta + 1)
    expect(c3.desde).toBe(c2.hasta + 1)

    const v1 = await reserve(link1.accessToken, 'V', 3)
    const v2 = await reserve(link2.accessToken, 'V', 4)
    expect(v2.desde).toBe(v1.hasta + 1)

    const t1 = await reserve(link2.accessToken, 'T', 2)
    expect(t1.hasta - t1.desde + 1).toBe(2)

    const rows = await ctx.pool.query<{
      serie: string
      dispositivo_id: string
      desde: number
      hasta: number
    }>(`select serie, dispositivo_id, desde, hasta from rango_numeracion order by serie, desde`)
    const bySerie = new Map<string, Array<{ desde: number; hasta: number }>>()
    for (const row of rows.rows) {
      const list = bySerie.get(row.serie) ?? []
      list.push({ desde: row.desde, hasta: row.hasta })
      bySerie.set(row.serie, list)
    }
    for (const list of bySerie.values()) {
      for (let i = 1; i < list.length; i += 1) {
        expect(list[i]!.desde).toBeGreaterThan(list[i - 1]!.hasta)
      }
    }

    for (const payload of [
      { serie: 'X', cantidad: 5 },
      { serie: 'C', cantidad: 0 },
      { serie: 'C', cantidad: 1.5 },
    ]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/sync/numero',
        headers: authHeader(link1.accessToken),
        payload,
      })
      expect(res.statusCode, JSON.stringify(payload)).toBe(400)
      expect(res.json()).toMatchObject({ code: 'DATOS_INVALIDOS' })
    }

    // An offline-pushed purchase may carry the number taken from a reserved range.
    const offlineId = '10000000-0000-4000-8000-000000000030'
    const push = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: authHeader(link1.accessToken),
      payload: {
        opIds: ['10000000-0000-4000-8000-0000000000b1'],
        operaciones: [
          {
            entidad: 'comprobante',
            entidadId: offlineId,
            operacion: 'upsert',
            payload: {
              id: offlineId,
              fecha: FECHA_COMPRA,
              proveedorId: rosa.id,
              numero: c1.desde,
              serie: 'C',
              items: [
                {
                  materialId: lata.id,
                  precioCentavos: 200,
                  pesadas: [{ peso: 1, tara: 0 }],
                },
              ],
            },
          },
        ],
      },
    })
    expect(push.statusCode).toBe(200)
    expect(push.json<PushDto>().resultados[0]?.status).toBe('ok')
    const facturas = await app.inject({
      method: 'GET',
      url: '/api/v1/facturas',
      headers: headers(),
    })
    const pushed = facturas.json<Array<{ id: string; numero: number; serie: string }>>()
      .find((doc) => doc.id === offlineId)
    expect(pushed).toMatchObject({ id: offlineId, numero: c1.desde, serie: 'C' })
  })
})
