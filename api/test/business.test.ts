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
  nombre: string
  unidad: string
}

interface ProveedorDto {
  id: string
  nombre: string
  esGeneral: boolean
  esSucursal: boolean
}

interface ComprobanteDto {
  id: string
  tipo: 'compra' | 'venta'
  origen: 'empresa' | 'sucursal'
  serie: string
  numero: number
  numeroDocumento: string
  estado: 'vigente' | 'anulada'
  totalCentavos: number
  anticipoAplicadoCentavos: number
  efectivoCentavos: number
  saldoProveedorCentavos?: number
  reversoCentavos?: number
  motivoAnulacion?: string | null
  anuladoEn?: string | null
  proveedorNombre?: string | null
  items: Array<{
    materialId: string
    cantidad: number
    precioCentavos: number
    subtotalCentavos: number
  }>
}

interface InventarioDto {
  materialId: string
  nombre: string
  unidad: string
  stock: number
  gramos: number
  movimientos: Array<{
    clase: string
    cantidad: number
    gramos: number
    saldo: number
    referencia: string
    contraparte: string
    motivo?: string
  }>
}

interface MovimientosMaterialDto {
  materialId: string
  stock: number
  gramos: number
  movimientos: InventarioDto['movimientos']
}

interface PromedioDto {
  materialId: string
  nombre: string
  precioCentavos: number | null
  precioPromedioCentavos: number | null
  cantidad: number
  invertidoCentavos: number
}

interface ReportesDto {
  kpis: {
    invertidoCentavos: number
    ventasCentavos: number
    facturas: number
    totalLibras: number
  }
  materialesComprados: Array<{
    materialId: string
    nombre: string
    cantidad: number
    invertidoCentavos: number
  }>
  ranking: Array<{ proveedorId: string; nombre: string; totalCentavos: number; facturas: number }>
  inventario: Array<{ materialId: string; nombre: string; stock: number; gramos: number }>
  matriz: {
    clientes: Array<{ id: string; nombre: string }>
    filas: Array<{
      materialId: string
      nombre: string
      mejorPrecioCentavos: number | null
      mejorClienteNombre: string | null
      clientes: Array<{
        clienteId: string
        nombre: string
        precioCentavos: number | null
        esMejor: boolean
      }>
    }>
  }
  sucursal: {
    proveedorId: string
    nombre: string
    precios: Array<{
      materialId: string
      precioCentavos: number | null
    }>
  }
}

const FECHA_NOV_ANTES = '2026-11-05T15:00:00.000Z'
const FECHA_NOV = '2026-11-10T15:00:00.000Z'
const FECHA_VENTA = '2026-11-12T15:00:00.000Z'
const FECHA_DIC = '2026-12-15T15:00:00.000Z'
const FECHA_DIC_ANTES = '2026-12-14T15:00:00.000Z'
const FECHA_DIC_DESPUES = '2026-12-20T15:00:00.000Z'

const DESDE_NOV = '2026-11-01T00:00:00.000Z'
const HASTA_NOV = '2026-12-01T00:00:00.000Z'

describe('business endpoints (T1-T4)', () => {
  let ctx: TestDatabase
  let app: FastifyInstance
  let operadora: LoginBody
  let jefe: LoginBody
  let cobre: MaterialDto
  let lata: MaterialDto
  let cobre1: MaterialDto
  let bronce: MaterialDto
  let hierro: MaterialDto
  let rosa: ProveedorDto
  let tipitapa: ProveedorDto

  const headers = () => authHeader(operadora.accessToken)

  async function getMateriales(): Promise<MaterialDto[]> {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: headers(),
    })
    expect(res.statusCode).toBe(200)
    return res.json<MaterialDto[]>()
  }

  async function getInventario(): Promise<InventarioDto[]> {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/inventario',
      headers: headers(),
    })
    expect(res.statusCode).toBe(200)
    return res.json<InventarioDto[]>()
  }

  beforeAll(async () => {
    ctx = await createTestDatabase()
    const db: Db = await prepareDatabase(ctx)
    app = buildApp({ pool: ctx.pool }, { logger: false })
    await createUser(db, { usuario: 'mostrador', rol: 'operadora' })
    await createUser(db, { usuario: 'socio', rol: 'jefe' })
    operadora = await loginAs(app, 'mostrador')
    jefe = await loginAs(app, 'socio')

    const materiales = await getMateriales()
    cobre = materiales.find((m) => m.nombre === 'Cobre No. 2') as MaterialDto
    lata = materiales.find((m) => m.nombre === 'Lata') as MaterialDto
    cobre1 = materiales.find((m) => m.nombre === 'Cobre No. 1') as MaterialDto
    bronce = materiales.find((m) => m.nombre === 'Bronce') as MaterialDto
    hierro = materiales.find((m) => m.nombre === 'Hierro') as MaterialDto
    if (!cobre || !lata || !cobre1 || !bronce || !hierro) {
      throw new Error('Faltan materiales del seed')
    }

    const providers = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores?incluirSucursal=true',
      headers: headers(),
    })
    expect(providers.statusCode).toBe(200)
    const listed = providers.json<ProveedorDto[]>()
    const branch = listed.find((p) => p.esSucursal)
    if (!branch) throw new Error('Falta Tipitapa en el seed')
    tipitapa = branch

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: headers(),
      payload: { nombre: 'Rosa Pérez' },
    })
    expect(created.statusCode).toBe(201)
    rosa = created.json<ProveedorDto>()

    // Rosa has her own Cobre No. 2 price (best price in the matrix example).
    const price = await app.inject({
      method: 'POST',
      url: '/api/v1/precios',
      headers: headers(),
      payload: {
        clienteId: rosa.id,
        materialId: cobre.id,
        precioCentavos: 1100,
        motivo: 'Precio acordado',
      },
    })
    expect(price.statusCode).toBe(201)
  })

  afterAll(async () => {
    await app.close()
    await ctx.close()
  })

  it('rechaza tara > peso con TARA_INVALIDA y precio 0 con SIN_PRECIO sin consumir numeración', async () => {
    const badTara = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000101',
        fecha: FECHA_NOV,
        proveedorId: rosa.id,
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 1100,
            pesadas: [{ peso: 50, tara: 60 }],
          },
        ],
      },
    })
    expect(badTara.statusCode).toBe(400)
    expect(badTara.json()).toMatchObject({ code: 'TARA_INVALIDA', message: 'Revisar tara' })

    const noPrice = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000102',
        fecha: FECHA_NOV,
        proveedorId: rosa.id,
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 0,
            pesadas: [{ peso: 10, tara: 0 }],
          },
        ],
      },
    })
    expect(noPrice.statusCode).toBe(400)
    expect(noPrice.json()).toEqual({
      code: 'SIN_PRECIO',
      message: 'Falta el precio de Cobre No. 2',
    })

    const emptyNet = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000103',
        fecha: FECHA_NOV,
        proveedorId: rosa.id,
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 1100,
            pesadas: [{ peso: 10, tara: 10 }],
          },
        ],
      },
    })
    expect(emptyNet.statusCode).toBe(400)
    expect(emptyNet.json()).toMatchObject({
      code: 'DATOS_INVALIDOS',
      message: 'Todavía no hay ninguna pesada cargada',
    })
  })

  it('emite 00001 (199 lb + 58 lb = C$ 2,310.80), aplica anticipo 1,500 (efectivo 810.80) y es idempotente', async () => {
    const advance = await app.inject({
      method: 'POST',
      url: '/api/v1/anticipos',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000201',
        proveedorId: rosa.id,
        montoCentavos: 150000,
        nota: 'Entrega inicial',
        fecha: '2026-11-01T15:00:00.000Z',
      },
    })
    expect(advance.statusCode).toBe(201)
    expect(advance.json()).toMatchObject({
      id: '00000000-0000-4000-8000-000000000201',
      tipo: 'entrega',
      montoCentavos: 150000,
      saldoProveedorCentavos: 150000,
    })

    const payload = {
      id: '00000000-0000-4000-8000-000000000301',
      fecha: FECHA_NOV,
      proveedorId: rosa.id,
      items: [
        {
          materialId: cobre.id,
          precioCentavos: 1100,
          pesadas: [
            { peso: 120, tara: 0 },
            { peso: 85, tara: 6 },
          ],
        },
        {
          materialId: lata.id,
          precioCentavos: 210,
          pesadas: [{ peso: 60, tara: 2 }],
        },
      ],
      anticipoAplicadoCentavos: 150000,
    }

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload,
    })
    expect(created.statusCode).toBe(201)
    const body = created.json<ComprobanteDto>()
    expect(body).toMatchObject({
      id: payload.id,
      tipo: 'compra',
      origen: 'empresa',
      serie: 'C',
      numero: 1,
      numeroDocumento: '00001',
      estado: 'vigente',
      totalCentavos: 231080,
      anticipoAplicadoCentavos: 150000,
      efectivoCentavos: 81080,
      saldoProveedorCentavos: 0,
    })
    expect(body.items).toHaveLength(2)
    expect(body.items[0]).toMatchObject({
      materialId: cobre.id,
      cantidad: 199,
      precioCentavos: 1100,
      subtotalCentavos: 218900,
    })
    expect(body.items[1]).toMatchObject({
      materialId: lata.id,
      cantidad: 58,
      precioCentavos: 210,
      subtotalCentavos: 12180,
    })

    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload,
    })
    expect(replay.statusCode).toBe(200)
    const repeated = replay.json<ComprobanteDto>()
    expect(repeated.id).toBe(body.id)
    expect(repeated.numero).toBe(1)
    expect(repeated.totalCentavos).toBe(231080)

    const inventario = await getInventario()
    const stockCobre = inventario.find((item) => item.materialId === cobre.id)
    expect(stockCobre).toMatchObject({ stock: 199, gramos: 90265 })
    expect(stockCobre?.movimientos).toHaveLength(1)
    expect(stockCobre?.movimientos[0]).toMatchObject({
      clase: 'compra',
      cantidad: 199,
      gramos: 90265,
      saldo: 199,
      referencia: 'Factura 00001',
      contraparte: 'Rosa Pérez',
    })
    expect(inventario.find((item) => item.materialId === lata.id)?.stock).toBe(58)

    const account = await app.inject({
      method: 'GET',
      url: `/api/v1/inventario/${cobre.id}/movimientos`,
      headers: headers(),
    })
    expect(account.statusCode).toBe(200)
    const state = account.json<MovimientosMaterialDto>()
    expect(state).toMatchObject({
      materialId: cobre.id,
      stock: 199,
      gramos: 90265,
    })
    expect(state.movimientos).toHaveLength(1)
    expect(state.movimientos[0]?.referencia).toBe('Factura 00001')
  })

  it('calcula el promedio Cobre No. 2 en 1,083 centavos con 239 lb', async () => {
    const earlier = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000302',
        fecha: FECHA_NOV_ANTES,
        proveedorId: rosa.id,
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 1000,
            pesadas: [{ peso: 40, tara: 0 }],
          },
        ],
      },
    })
    expect(earlier.statusCode).toBe(201)
    expect(earlier.json<ComprobanteDto>()).toMatchObject({
      numero: 2,
      totalCentavos: 40000,
      anticipoAplicadoCentavos: 0,
      efectivoCentavos: 40000,
    })

    const promedio = await app.inject({
      method: 'GET',
      url: `/api/v1/precios-promedio?desde=${encodeURIComponent(DESDE_NOV)}&hasta=${encodeURIComponent(HASTA_NOV)}`,
      headers: headers(),
    })
    expect(promedio.statusCode).toBe(200)
    const rows = promedio.json<PromedioDto[]>()
    const cobreRow = rows.find((row) => row.materialId === cobre.id)
    expect(cobreRow).toMatchObject({
      nombre: 'Cobre No. 2',
      precioCentavos: 1083,
      precioPromedioCentavos: 1083,
      cantidad: 239,
      invertidoCentavos: 258900,
    })

    const inventario = await getInventario()
    expect(inventario.find((item) => item.materialId === cobre.id)?.stock).toBe(239)
  })

  it('bloquea venta de 9999 lb con stock 239 y registra venta válida V-00001', async () => {
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/ventas',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000401',
        fecha: FECHA_VENTA,
        items: [{ materialId: cobre.id, cantidad: 9999, precioCentavos: 1400 }],
      },
    })
    expect(blocked.statusCode).toBe(409)
    expect(blocked.json()).toEqual({
      code: 'STOCK_INSUFICIENTE',
      message: 'No hay suficiente en bodega: hay 239 lb de Cobre No. 2',
    })
    const afterBlocked = await getInventario()
    expect(afterBlocked.find((item) => item.materialId === cobre.id)?.stock).toBe(239)

    const payload = {
      id: '00000000-0000-4000-8000-000000000402',
      fecha: FECHA_VENTA,
      items: [{ materialId: lata.id, cantidad: 10, precioCentavos: 300 }],
    }
    const sale = await app.inject({
      method: 'POST',
      url: '/api/v1/ventas',
      headers: headers(),
      payload,
    })
    expect(sale.statusCode).toBe(201)
    expect(sale.json<ComprobanteDto>()).toMatchObject({
      tipo: 'venta',
      origen: 'empresa',
      serie: 'V',
      numero: 1,
      numeroDocumento: 'V-00001',
      totalCentavos: 3000,
      efectivoCentavos: 3000,
    })

    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/ventas',
      headers: headers(),
      payload,
    })
    expect(replay.statusCode).toBe(200)
    expect(replay.json<ComprobanteDto>().numero).toBe(1)

    const inventario = await getInventario()
    expect(inventario.find((item) => item.materialId === lata.id)?.stock).toBe(48)
    expect(inventario.find((item) => item.materialId === cobre.id)?.stock).toBe(239)
  })

  it('sucursal: 6,000 − 6,120 = −120 a favor; T-00003 y su anulación revierten saldo y stock', async () => {
    for (const [id, montoCentavos] of [
      ['00000000-0000-4000-8000-000000000501', 400000],
      ['00000000-0000-4000-8000-000000000502', 200000],
    ] as const) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/anticipos',
        headers: headers(),
        payload: {
          id,
          proveedorId: tipitapa.id,
          montoCentavos,
          fecha: FECHA_DIC_ANTES,
        },
      })
      expect(res.statusCode).toBe(201)
    }

    const t1 = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000511',
        fecha: FECHA_DIC,
        proveedorId: tipitapa.id,
        origen: 'sucursal',
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 850,
            pesadas: [
              { peso: 200, tara: 0 },
              { peso: 200, tara: 0 },
            ],
          },
          {
            materialId: lata.id,
            precioCentavos: 160,
            pesadas: [{ peso: 100, tara: 0 }],
          },
        ],
      },
    })
    expect(t1.statusCode).toBe(201)
    expect(t1.json<ComprobanteDto>()).toMatchObject({
      serie: 'T',
      numero: 1,
      numeroDocumento: 'T-00001',
      origen: 'sucursal',
      totalCentavos: 356000,
      anticipoAplicadoCentavos: 356000,
      efectivoCentavos: 0,
      saldoProveedorCentavos: 244000,
    })

    const t2 = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000512',
        fecha: FECHA_DIC,
        proveedorId: tipitapa.id,
        origen: 'sucursal',
        items: [
          {
            materialId: cobre1.id,
            precioCentavos: 1000,
            pesadas: [{ peso: 200, tara: 0 }],
          },
          {
            materialId: bronce.id,
            precioCentavos: 700,
            pesadas: [{ peso: 80, tara: 0 }],
          },
        ],
      },
    })
    expect(t2.statusCode).toBe(201)
    expect(t2.json<ComprobanteDto>()).toMatchObject({
      serie: 'T',
      numero: 2,
      numeroDocumento: 'T-00002',
      totalCentavos: 256000,
      saldoProveedorCentavos: -12000,
    })

    const stockBefore = (await getInventario()).find((item) => item.materialId === cobre.id)?.stock
    expect(stockBefore).toBe(639)

    const t3Id = '00000000-0000-4000-8000-000000000513'
    const t3 = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: t3Id,
        fecha: FECHA_DIC,
        proveedorId: tipitapa.id,
        origen: 'sucursal',
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 850,
            pesadas: [{ peso: 100, tara: 0 }],
          },
        ],
      },
    })
    expect(t3.statusCode).toBe(201)
    expect(t3.json<ComprobanteDto>()).toMatchObject({
      serie: 'T',
      numero: 3,
      numeroDocumento: 'T-00003',
      totalCentavos: 85000,
      saldoProveedorCentavos: -97000,
    })
    expect((await getInventario()).find((item) => item.materialId === cobre.id)?.stock).toBe(739)

    for (const payload of [{}, { motivo: '   ' }]) {
      const missing = await app.inject({
        method: 'POST',
        url: `/api/v1/compras/${t3Id}/anular`,
        headers: headers(),
        payload,
      })
      expect(missing.statusCode).toBe(400)
      expect(missing.json()).toEqual({
        code: 'MOTIVO_REQUERIDO',
        message: 'Debe indicar el motivo de la anulación',
      })
    }

    const annulled = await app.inject({
      method: 'POST',
      url: `/api/v1/compras/${t3Id}/anular`,
      headers: headers(),
      payload: { motivo: 'Precio equivocado' },
    })
    expect(annulled.statusCode).toBe(200)
    expect(annulled.json<ComprobanteDto>()).toMatchObject({
      id: t3Id,
      estado: 'anulada',
      motivoAnulacion: 'Precio equivocado',
      saldoProveedorCentavos: -12000,
      reversoCentavos: 85000,
    })
    expect(annulled.json<ComprobanteDto>().anuladoEn).toBeTruthy()

    const inventario = await getInventario()
    const cobreStock = inventario.find((item) => item.materialId === cobre.id)
    expect(cobreStock?.stock).toBe(639)
    expect(cobreStock?.movimientos.some((m) => m.clase === 'anulacion-compra')).toBe(true)

    const state = await app.inject({
      method: 'GET',
      url: `/api/v1/inventario/${cobre.id}/movimientos`,
      headers: headers(),
    })
    expect(state.statusCode).toBe(200)
    const stateBody = state.json<MovimientosMaterialDto>()
    const reversal = stateBody.movimientos.find(
      (m) => m.clase === 'anulacion-compra' && m.referencia === 'CrisMetal T-00003',
    )
    expect(reversal).toMatchObject({
      cantidad: -100,
      motivo: 'Precio equivocado',
    })

    const again = await app.inject({
      method: 'POST',
      url: `/api/v1/compras/${t3Id}/anular`,
      headers: headers(),
      payload: { motivo: 'Otra vez' },
    })
    expect(again.statusCode).toBe(409)
    expect(again.json()).toMatchObject({ code: 'COMPROBANTE_ANULADO' })
  })

  it('recorta anticipo 3,000 a 2,310.80 y deja saldo 689.20', async () => {
    const client = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: headers(),
      payload: { nombre: 'Carlos Méndez' },
    })
    expect(client.statusCode).toBe(201)
    const carlos = client.json<ProveedorDto>()

    const advance = await app.inject({
      method: 'POST',
      url: '/api/v1/anticipos',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000601',
        proveedorId: carlos.id,
        montoCentavos: 300000,
        fecha: '2026-12-19T15:00:00.000Z',
      },
    })
    expect(advance.statusCode).toBe(201)

    const compra = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload: {
        id: '00000000-0000-4000-8000-000000000610',
        fecha: FECHA_DIC_DESPUES,
        proveedorId: carlos.id,
        anticipoAplicadoCentavos: 300000,
        items: [
          {
            materialId: cobre.id,
            precioCentavos: 1100,
            pesadas: [
              { peso: 120, tara: 0 },
              { peso: 85, tara: 6 },
            ],
          },
          {
            materialId: lata.id,
            precioCentavos: 210,
            pesadas: [{ peso: 60, tara: 2 }],
          },
        ],
      },
    })
    expect(compra.statusCode).toBe(201)
    expect(compra.json<ComprobanteDto>()).toMatchObject({
      totalCentavos: 231080,
      anticipoAplicadoCentavos: 231080,
      efectivoCentavos: 0,
      saldoProveedorCentavos: 68920,
    })
  })

  it('registra inventario inicial en el libro sin entrar al precio promedio', async () => {
    const payload = {
      id: '00000000-0000-4000-8000-000000000701',
      materialId: hierro.id,
      cantidadGramos: 4536,
      tipo: 'inicial',
      nota: 'Conteo en bodega',
      fecha: FECHA_NOV,
    }
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/ajustes-inventario',
      headers: headers(),
      payload,
    })
    expect(created.statusCode).toBe(201)
    expect(created.json()).toMatchObject({
      id: payload.id,
      materialId: hierro.id,
      cantidadGramos: 4536,
      tipo: 'inicial',
      nota: 'Conteo en bodega',
    })

    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/ajustes-inventario',
      headers: headers(),
      payload,
    })
    expect(replay.statusCode).toBe(200)

    const inventario = await getInventario()
    const stock = inventario.find((item) => item.materialId === hierro.id)
    expect(stock).toMatchObject({ stock: 10, gramos: 4536 })
    expect(stock?.movimientos[0]).toMatchObject({
      clase: 'inicial',
      referencia: 'Inventario inicial',
      motivo: 'Conteo en bodega',
    })

    const promedio = await app.inject({
      method: 'GET',
      url: `/api/v1/precios-promedio?desde=${encodeURIComponent(DESDE_NOV)}&hasta=${encodeURIComponent(HASTA_NOV)}`,
      headers: headers(),
    })
    expect(promedio.statusCode).toBe(200)
    const hierroRow = promedio
      .json<PromedioDto[]>()
      .find((row) => row.materialId === hierro.id)
    expect(hierroRow).toMatchObject({
      precioCentavos: null,
      precioPromedioCentavos: null,
      cantidad: 0,
      invertidoCentavos: 0,
    })
  })

  it('consulta facturas, reportes y matriz sin sucursal en la matriz pero sí en el ranking', async () => {
    const branchInvoices = await app.inject({
      method: 'GET',
      url: '/api/v1/facturas?numero=3&sucursal=true',
      headers: headers(),
    })
    expect(branchInvoices.statusCode).toBe(200)
    const t3 = branchInvoices
      .json<ComprobanteDto[]>()
      .find((doc) => doc.serie === 'T' && doc.numero === 3)
    expect(t3).toMatchObject({
      id: '00000000-0000-4000-8000-000000000513',
      estado: 'anulada',
      motivoAnulacion: 'Precio equivocado',
    })

    const companyInvoices = await app.inject({
      method: 'GET',
      url: '/api/v1/facturas?sucursal=false',
      headers: headers(),
    })
    expect(companyInvoices.statusCode).toBe(200)
    expect(companyInvoices.json<ComprobanteDto[]>().every((doc) => doc.origen === 'empresa')).toBe(
      true,
    )

    const byProvider = await app.inject({
      method: 'GET',
      url: `/api/v1/facturas?proveedor=${encodeURIComponent('Rosa')}`,
      headers: headers(),
    })
    expect(byProvider.statusCode).toBe(200)
    const rosaDocs = byProvider.json<ComprobanteDto[]>()
    expect(rosaDocs.length).toBeGreaterThanOrEqual(2)
    expect(rosaDocs.every((doc) => doc.proveedorNombre === 'Rosa Pérez')).toBe(true)

    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/facturas?tipo=venta',
      headers: headers(),
    })
    expect(sales.statusCode).toBe(200)
    expect(sales.json<ComprobanteDto[]>().map((doc) => doc.numeroDocumento)).toContain('V-00001')

    const report = await app.inject({
      method: 'GET',
      url: `/api/v1/reportes?desde=${encodeURIComponent(DESDE_NOV)}&hasta=${encodeURIComponent(HASTA_NOV)}`,
      headers: headers(),
    })
    expect(report.statusCode).toBe(200)
    const body = report.json<ReportesDto>()
    expect(body.kpis).toMatchObject({
      invertidoCentavos: 271080,
      ventasCentavos: 3000,
      facturas: 2,
      totalLibras: 297,
    })
    const cobreBought = body.materialesComprados.find((row) => row.materialId === cobre.id)
    expect(cobreBought).toMatchObject({
      nombre: 'Cobre No. 2',
      cantidad: 239,
      invertidoCentavos: 258900,
    })
    expect(body.ranking[0]).toMatchObject({
      nombre: 'Rosa Pérez',
      totalCentavos: 271080,
      facturas: 2,
    })

    const clientNames = body.matriz.clientes.map((c) => c.nombre)
    expect(clientNames).not.toContain('Tipitapa')
    const cobreRow = body.matriz.filas.find((row) => row.materialId === cobre.id)
    expect(cobreRow).toMatchObject({
      mejorPrecioCentavos: 1100,
      mejorClienteNombre: 'Rosa Pérez',
    })
    const rosaCell = cobreRow?.clientes.find((c) => c.nombre === 'Rosa Pérez')
    expect(rosaCell).toMatchObject({ precioCentavos: 1100, esMejor: true })
    expect(body.sucursal).toMatchObject({
      proveedorId: tipitapa.id,
      nombre: 'Tipitapa',
    })
    expect(
      body.sucursal.precios.find((row) => row.materialId === cobre.id)?.precioCentavos,
    ).toBe(850)
  })

  it('mantiene lectura para el jefe en consultas y rechaza escrituras de negocio', async () => {
    for (const url of [
      '/api/v1/inventario',
      `/api/v1/inventario/${cobre.id}/movimientos`,
      '/api/v1/facturas',
      `/api/v1/precios-promedio?desde=${encodeURIComponent(DESDE_NOV)}&hasta=${encodeURIComponent(HASTA_NOV)}`,
      `/api/v1/reportes?desde=${encodeURIComponent(DESDE_NOV)}&hasta=${encodeURIComponent(HASTA_NOV)}`,
    ]) {
      const res = await app.inject({
        method: 'GET',
        url,
        headers: authHeader(jefe.accessToken),
      })
      expect(res.statusCode, url).toBe(200)
    }

    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/ventas',
      headers: authHeader(jefe.accessToken),
      payload: {},
    })
    expect(denied.statusCode).toBe(403)
    expect(denied.json()).toMatchObject({ code: 'NO_AUTORIZADO' })
  })

  it('acepta pesos con un decimal (1.5 lb) y redondea el subtotal half-up', async () => {
    const payload = {
      id: '01930000-0000-7000-8000-000000000801',
      fecha: FECHA_NOV,
      proveedorId: rosa.id,
      items: [
        {
          materialId: cobre.id,
          precioCentavos: 1101,
          pesadas: [{ peso: 1.5, tara: 0 }],
        },
      ],
    }
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: headers(),
      payload,
    })
    expect(created.statusCode).toBe(201)
    const body = created.json<ComprobanteDto>()
    expect(body).toMatchObject({ totalCentavos: 1652 })
    expect(body.items).toHaveLength(1)
    expect(body.items[0]).toMatchObject({
      materialId: cobre.id,
      cantidad: 1.5,
      precioCentavos: 1101,
      subtotalCentavos: 1652,
    })

    const { rows: items } = await ctx.pool.query<{ cantidad: string }>(
      `select cantidad from comprobante_item where comprobante_id = $1`,
      [payload.id],
    )
    expect(items).toHaveLength(1)
    expect(Number(items[0]?.cantidad)).toBe(1.5)

    const { rows: pesadas } = await ctx.pool.query<{ peso: string }>(
      `select p.peso from comprobante_item_pesada p
       join comprobante_item i on i.id = p.item_id
       where i.comprobante_id = $1`,
      [payload.id],
    )
    expect(pesadas).toHaveLength(1)
    expect(Number(pesadas[0]?.peso)).toBe(1.5)
  })
})
