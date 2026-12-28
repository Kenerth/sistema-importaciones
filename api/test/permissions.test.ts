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

describe('permission matrix and requireRole', () => {
  let ctx: TestDatabase
  let app: FastifyInstance
  let operadora: LoginBody
  let jefe: LoginBody
  let admin: LoginBody

  beforeAll(async () => {
    ctx = await createTestDatabase()
    const db: Db = await prepareDatabase(ctx)
    app = buildApp({ pool: ctx.pool }, { logger: false })
    await createUser(db, { usuario: 'operadora1', rol: 'operadora' })
    await createUser(db, { usuario: 'jefe1', rol: 'jefe' })
    await createUser(db, { usuario: 'admin1', rol: 'admin' })
    operadora = await loginAs(app, 'operadora1')
    jefe = await loginAs(app, 'jefe1')
    admin = await loginAs(app, 'admin1')
  })

  afterAll(async () => {
    await app.close()
    await ctx.close()
  })

  it('exige autenticación en las rutas de catálogo y de negocio', async () => {
    for (const [method, url] of [
      ['GET', '/api/v1/materiales'],
      ['GET', '/api/v1/proveedores'],
      ['GET', '/api/v1/precios'],
      ['POST', '/api/v1/compras'],
    ] as const) {
      const res = await app.inject({ method, url, payload: method === 'POST' ? {} : undefined })
      expect(res.statusCode, `${method} ${url}`).toBe(401)
      expect(res.json()).toEqual({
        code: 'NO_AUTENTICADO',
        message: 'Debe iniciar sesión para continuar',
      })
    }
  })

  it('el jefe no puede comprar, vender ni entregar anticipos (403 con envelope)', async () => {
    for (const url of [
      '/api/v1/compras',
      '/api/v1/compras/00000000-0000-4000-8000-000000000001/anular',
      '/api/v1/ventas',
      '/api/v1/anticipos',
      '/api/v1/ajustes-inventario',
    ]) {
      const res = await app.inject({
        method: 'POST',
        url,
        headers: authHeader(jefe.accessToken),
        payload: {},
      })
      expect(res.statusCode, url).toBe(403)
      expect(res.json(), url).toEqual({
        code: 'NO_AUTORIZADO',
        message: 'No tiene permiso para realizar esta acción',
      })
    }
  })

  it('operadora y admin pasan el filtro de rol y reciben validación en las rutas de negocio', async () => {
    for (const session of [operadora, admin]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/compras',
        headers: authHeader(session.accessToken),
        payload: {},
      })
      expect(res.statusCode).toBe(400)
      expect(res.json()).toMatchObject({
        code: 'DATOS_INVALIDOS',
        message: expect.any(String),
      })
    }
  })

  it('materiales: todos leen, solo operadora/admin crean', async () => {
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: authHeader(jefe.accessToken),
    })
    expect(read.statusCode).toBe(200)

    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/materiales',
      headers: authHeader(jefe.accessToken),
      payload: { nombre: 'Material Jefe', unidad: 'lb' },
    })
    expect(denied.statusCode).toBe(403)
    expect(denied.json()).toMatchObject({ code: 'NO_AUTORIZADO' })

    for (const [session, nombre] of [
      [operadora, 'Material Operadora'],
      [admin, 'Material Admin'],
    ] as const) {
      const created = await app.inject({
        method: 'POST',
        url: '/api/v1/materiales',
        headers: authHeader(session.accessToken),
        payload: { nombre, unidad: 'lb' },
      })
      expect(created.statusCode, nombre).toBe(201)
    }
  })

  it('proveedores: el jefe agrega pero no edita; operadora y admin editan', async () => {
    const added = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: authHeader(jefe.accessToken),
      payload: { nombre: 'Cliente del Jefe' },
    })
    expect(added.statusCode).toBe(201)
    const proveedor = added.json<{ id: string }>()

    const denied = await app.inject({
      method: 'PATCH',
      url: `/api/v1/proveedores/${proveedor.id}`,
      headers: authHeader(jefe.accessToken),
      payload: { telefono: '0000-0000' },
    })
    expect(denied.statusCode).toBe(403)
    expect(denied.json()).toMatchObject({ code: 'NO_AUTORIZADO' })

    for (const session of [operadora, admin]) {
      const updated = await app.inject({
        method: 'PATCH',
        url: `/api/v1/proveedores/${proveedor.id}`,
        headers: authHeader(session.accessToken),
        payload: { notas: `editado por ${session.usuario.rol}` },
      })
      expect(updated.statusCode).toBe(200)
    }
  })

  it('precios: los tres roles pueden ver y crear versiones', async () => {
    const proveedores = await app.inject({
      method: 'GET',
      url: '/api/v1/proveedores',
      headers: authHeader(jefe.accessToken),
    })
    const general = proveedores
      .json<Array<{ id: string; esGeneral: boolean }>>()
      .find((p) => p.esGeneral)
    const materiales = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: authHeader(jefe.accessToken),
    })
    const material = materiales.json<Array<{ id: string; nombre: string }>>()[0]
    if (!general || !material) throw new Error('Faltan datos del seed')

    for (const [session, precioCentavos] of [
      [jefe, 1111],
      [operadora, 1222],
      [admin, 1333],
    ] as const) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/precios',
        headers: authHeader(session.accessToken),
        payload: {
          clienteId: general.id,
          materialId: material.id,
          precioCentavos,
          motivo: `Prueba ${session.usuario.rol}`,
        },
      })
      expect(res.statusCode, session.usuario.rol).toBe(201)
    }

    const current = await app.inject({
      method: 'GET',
      url: `/api/v1/precios?cliente=${general.id}&material=${material.id}`,
      headers: authHeader(jefe.accessToken),
    })
    expect(current.statusCode).toBe(200)
    expect(current.json()).toMatchObject({ precioCentavos: 1333 })
  })
})
