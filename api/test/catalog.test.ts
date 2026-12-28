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

const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000099'

describe('catalog and append-only prices', () => {
  let ctx: TestDatabase
  let app: FastifyInstance
  let session: LoginBody

  beforeAll(async () => {
    ctx = await createTestDatabase()
    const db: Db = await prepareDatabase(ctx)
    app = buildApp({ pool: ctx.pool }, { logger: false })
    await createUser(db, { usuario: 'mostrador', rol: 'operadora' })
    session = await loginAs(app, 'mostrador')
  })

  afterAll(async () => {
    await app.close()
    await ctx.close()
  })

  const headers = () => authHeader(session.accessToken)

  it('GET /materiales lista los 13 activos y POST crea material con precio general opcional', async () => {
    const initial = await app.inject({ method: 'GET', url: '/api/v1/materiales', headers: headers() })
    expect(initial.statusCode).toBe(200)
    const materiales = initial.json<Array<{ id: string; nombre: string; unidad: string }>>()
    expect(materiales).toHaveLength(13)
    expect(materiales.map((m) => m.nombre)).toContain('Cobre No. 2')

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/materiales',
      headers: headers(),
      payload: { nombre: 'Zinc', unidad: 'kg', precioGeneral: 1250 },
    })
    expect(created.statusCode).toBe(201)
    const zinc = created.json<{ id: string; codigo: string; nombre: string; unidad: string }>()
    expect(zinc).toMatchObject({ nombre: 'Zinc', unidad: 'kg' })
    expect(zinc.codigo.length).toBeGreaterThan(0)

    const after = await app.inject({ method: 'GET', url: '/api/v1/materiales', headers: headers() })
    expect(after.json<Array<{ nombre: string }>>()).toHaveLength(14)

    const providers = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores',
      headers: headers(),
    })
    const general = providers
      .json<Array<{ id: string; esGeneral: boolean }>>()
      .find((p) => p.esGeneral)
    if (!general) throw new Error('Falta Cliente común')

    const price = await app.inject({
      method: 'GET',
      url: `/api/v1/precios?cliente=${general.id}&material=${zinc.id}`,
      headers: headers(),
    })
    expect(price.statusCode).toBe(200)
    expect(price.json()).toMatchObject({
      clienteId: general.id,
      materialId: zinc.id,
      precioCentavos: 1250,
    })
  })

  it('POST /materiales rechaza duplicados y datos inválidos con el envelope', async () => {
    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/materiales',
      headers: headers(),
      payload: { nombre: 'Zinc', unidad: 'kg' },
    })
    expect(duplicate.statusCode).toBe(409)
    expect(duplicate.json()).toEqual({
      code: 'MATERIAL_DUPLICADO',
      message: 'Ya existe un material con ese nombre o código',
    })

    for (const payload of [
      { nombre: 'Material X', unidad: 'ton' },
      { nombre: '   ', unidad: 'lb' },
      { nombre: 'Material Y', unidad: 'lb', precioGeneral: -1 },
      { nombre: 'Material Z', unidad: 'lb', precioGeneral: 1.5 },
    ]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/materiales',
        headers: headers(),
        payload,
      })
      expect(res.statusCode, JSON.stringify(payload)).toBe(400)
      expect(res.json(), JSON.stringify(payload)).toMatchObject({
        code: 'DATOS_INVALIDOS',
        message: expect.any(String),
      })
    }
  })

  it('GET /proveedores excluye la sucursal por defecto y la incluye con incluirSucursal=true', async () => {
    const defaultList = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores',
      headers: headers(),
    })
    expect(defaultList.statusCode).toBe(200)
    const names = defaultList.json<Array<{ nombre: string }>>().map((p) => p.nombre)
    expect(names).toContain('Cliente común')
    expect(names).not.toContain('Tipitapa')

    const withBranch = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores?incluirSucursal=true',
      headers: headers(),
    })
    expect(withBranch.json<Array<{ nombre: string }>>().map((p) => p.nombre)).toContain('Tipitapa')

    const search = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores?q=cliente',
      headers: headers(),
    })
    expect(search.json<Array<{ nombre: string }>>().map((p) => p.nombre)).toEqual(['Cliente común'])
  })

  it('POST y PATCH /proveedores crean y actualizan clientes', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: headers(),
      payload: { nombre: 'Rosa Pérez', telefono: '8888-1111', notas: 'Cobre' },
    })
    expect(created.statusCode).toBe(201)
    const rosa = created.json<{ id: string; nombre: string; telefono: string | null }>()
    expect(rosa).toMatchObject({ nombre: 'Rosa Pérez', telefono: '8888-1111' })

    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/v1/proveedores/${rosa.id}`,
      headers: headers(),
      payload: { telefono: '8888-2222', notas: 'Cobre y bronce' },
    })
    expect(updated.statusCode).toBe(200)
    expect(updated.json()).toMatchObject({
      id: rosa.id,
      nombre: 'Rosa Pérez',
      telefono: '8888-2222',
      notas: 'Cobre y bronce',
    })

    const notFound = await app.inject({
      method: 'PATCH',
      url: `/api/v1/proveedores/${UNKNOWN_UUID}`,
      headers: headers(),
      payload: { telefono: '0000-0000' },
    })
    expect(notFound.statusCode).toBe(404)
    expect(notFound.json()).toEqual({
      code: 'PROVEEDOR_NO_ENCONTRADO',
      message: 'No se encontró el proveedor',
    })

    const invalidId = await app.inject({
      method: 'PATCH',
      url: '/api/v1/proveedores/no-es-uuid',
      headers: headers(),
      payload: { telefono: '0000-0000' },
    })
    expect(invalidId.statusCode).toBe(400)
    expect(invalidId.json()).toMatchObject({ code: 'ID_INVALIDO' })
  })

  it('POST /precios es append-only: agrega versiones nuevas y nunca edita la anterior', async () => {
    const providers = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores?q=Rosa',
      headers: headers(),
    })
    const rosa = providers.json<Array<{ id: string }>>()[0]
    const materiales = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: headers(),
    })
    const cobre = materiales
      .json<Array<{ id: string; nombre: string }>>()
      .find((m) => m.nombre === 'Cobre No. 2')
    if (!rosa || !cobre) throw new Error('Faltan datos de prueba')

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/precios',
      headers: headers(),
      payload: {
        clienteId: rosa.id,
        materialId: cobre.id,
        precioCentavos: 1100,
        motivo: 'Ajuste inicial',
      },
    })
    expect(first.statusCode).toBe(201)
    const firstPrice = first.json<{ id: string; precioCentavos: number }>()
    expect(firstPrice.precioCentavos).toBe(1100)

    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/precios',
      headers: headers(),
      payload: {
        clienteId: rosa.id,
        materialId: cobre.id,
        precioCentavos: 1150,
        motivo: 'Nuevo acuerdo',
      },
    })
    expect(second.statusCode).toBe(201)
    const secondPrice = second.json<{ id: string; precioCentavos: number }>()
    expect(secondPrice.id).not.toBe(firstPrice.id)

    const current = await app.inject({
      method: 'GET',
      url: `/api/v1/precios?cliente=${rosa.id}&material=${cobre.id}`,
      headers: headers(),
    })
    expect(current.statusCode).toBe(200)
    expect(current.json()).toMatchObject({
      id: secondPrice.id,
      precioCentavos: 1150,
      motivo: 'Nuevo acuerdo',
      creadoPor: session.usuario.id,
    })

    // Append-only invariant: both rows persist and the older version keeps its original value.
    const { rows } = await ctx.pool.query<{ id: string; precio_centavos: number }>(
      `select id, precio_centavos from precio where cliente_id = $1 and material_id = $2 order by vigente_desde`,
      [rosa.id, cobre.id],
    )
    expect(rows).toEqual([
      { id: firstPrice.id, precio_centavos: 1100 },
      { id: secondPrice.id, precio_centavos: 1150 },
    ])
  })

  it('GET /precios devuelve SIN_PRECIO cuando no hay precio vigente y valida filtros', async () => {
    const providers = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores?q=Rosa',
      headers: headers(),
    })
    const rosa = providers.json<Array<{ id: string }>>()[0]
    const materiales = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: headers(),
    })
    const zinc = materiales.json<Array<{ id: string; nombre: string }>>().find((m) => m.nombre === 'Zinc')
    if (!rosa || !zinc) throw new Error('Faltan datos de prueba')

    const missing = await app.inject({
      method: 'GET',
      url: `/api/v1/precios?cliente=${rosa.id}&material=${zinc.id}`,
      headers: headers(),
    })
    expect(missing.statusCode).toBe(404)
    expect(missing.json()).toEqual({
      code: 'SIN_PRECIO',
      message: 'Falta el precio de Zinc',
    })

    const badFilter = await app.inject({
      method: 'GET',
      url: '/api/v1/precios?cliente=no-es-uuid',
      headers: headers(),
    })
    expect(badFilter.statusCode).toBe(400)
    expect(badFilter.json()).toMatchObject({ code: 'ID_INVALIDO' })
  })

  it('POST /precios valida monto, cliente y material', async () => {
    const providers = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores?q=Rosa',
      headers: headers(),
    })
    const rosa = providers.json<Array<{ id: string }>>()[0]
    const materiales = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: headers(),
    })
    const cobre = materiales
      .json<Array<{ id: string; nombre: string }>>()
      .find((m) => m.nombre === 'Cobre No. 2')
    if (!rosa || !cobre) throw new Error('Faltan datos de prueba')

    for (const invalid of [-1, 10.5, '100']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/precios',
        headers: headers(),
        payload: {
          clienteId: rosa.id,
          materialId: cobre.id,
          precioCentavos: invalid,
          motivo: 'Inválido',
        },
      })
      expect(res.statusCode, String(invalid)).toBe(400)
      expect(res.json()).toMatchObject({ code: 'DATOS_INVALIDOS', message: expect.any(String) })
    }

    const missingClient = await app.inject({
      method: 'POST',
      url: '/api/v1/precios',
      headers: headers(),
      payload: {
        clienteId: UNKNOWN_UUID,
        materialId: cobre.id,
        precioCentavos: 100,
        motivo: 'Prueba',
      },
    })
    expect(missingClient.statusCode).toBe(404)
    expect(missingClient.json()).toEqual({
      code: 'PROVEEDOR_NO_ENCONTRADO',
      message: 'No se encontró el proveedor',
    })

    const missingMaterial = await app.inject({
      method: 'POST',
      url: '/api/v1/precios',
      headers: headers(),
      payload: {
        clienteId: rosa.id,
        materialId: UNKNOWN_UUID,
        precioCentavos: 100,
        motivo: 'Prueba',
      },
    })
    expect(missingMaterial.statusCode).toBe(404)
    expect(missingMaterial.json()).toEqual({
      code: 'MATERIAL_NO_ENCONTRADO',
      message: 'No se encontró el material',
    })
  })
})
