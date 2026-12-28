import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import type { FastifyInstance } from 'fastify'
import { createTestDatabase, type TestDatabase } from './helpers/db.js'
import {
  authHeader,
  createUser,
  loginAs,
  prepareDatabase,
  TEST_PASSWORD,
  type LoginBody,
} from './helpers/fixtures.js'
import type { Db } from '../src/db/db.js'

function decodeJwtPayload(token: string): Record<string, unknown> {
  const [, payload] = token.split('.')
  if (!payload) throw new Error('JWT sin payload')
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>
}

describe('session endpoints', () => {
  let ctx: TestDatabase
  let db: Db
  let app: FastifyInstance

  beforeAll(async () => {
    ctx = await createTestDatabase()
    db = await prepareDatabase(ctx)
    app = buildApp({ pool: ctx.pool }, { logger: false })
    await createUser(db, { usuario: 'socio', rol: 'jefe' })
    await createUser(db, { usuario: 'inactivo', rol: 'jefe', activo: false })
  })

  afterAll(async () => {
    await app.close()
    await ctx.close()
  })

  it('POST /auth/login devuelve accessToken de 15 min, refreshToken y usuario sin hash', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { usuario: 'socio', password: TEST_PASSWORD },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json<LoginBody>()
    expect(body.usuario).toMatchObject({ usuario: 'socio', rol: 'jefe', activo: true })
    expect(body).not.toHaveProperty('usuario.passwordHash')
    expect(body.accessToken.split('.')).toHaveLength(3)
    expect(typeof body.refreshToken).toBe('string')
    expect(body.refreshToken.length).toBeGreaterThan(20)

    const payload = decodeJwtPayload(body.accessToken)
    expect(payload.sub).toBe(body.usuario.id)
    expect(payload.rol).toBe('jefe')
    expect(Number(payload.exp) - Number(payload.iat)).toBe(15 * 60)
  })

  it('POST /auth/login rechaza credenciales inválidas o usuario inactivo con envelope', async () => {
    for (const payload of [
      { usuario: 'socio', password: 'incorrecta' },
      { usuario: 'no-existe', password: TEST_PASSWORD },
      { usuario: 'inactivo', password: TEST_PASSWORD },
    ]) {
      const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload })
      expect(res.statusCode).toBe(401)
      expect(res.json()).toEqual({
        code: 'CREDENCIALES_INVALIDAS',
        message: 'Usuario o contraseña incorrectos',
      })
    }
  })

  it('POST /auth/login valida el cuerpo con envelope en español', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { usuario: 'socio' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toMatchObject({
      code: 'DATOS_INVALIDOS',
      message: expect.any(String),
    })
  })

  it('GET /me exige access token y devuelve el usuario autenticado', async () => {
    const session = await loginAs(app, 'socio')

    const ok = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: authHeader(session.accessToken),
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({
      id: session.usuario.id,
      usuario: 'socio',
      rol: 'jefe',
      activo: true,
    })

    const missing = await app.inject({ method: 'GET', url: '/api/v1/me' })
    expect(missing.statusCode).toBe(401)
    expect(missing.json()).toEqual({
      code: 'NO_AUTENTICADO',
      message: 'Debe iniciar sesión para continuar',
    })

    const invalid = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: authHeader('token-invalido'),
    })
    expect(invalid.statusCode).toBe(401)
    expect(invalid.json()).toMatchObject({ code: 'NO_AUTENTICADO', message: expect.any(String) })
  })

  it('POST /auth/refresh rota el refresh token y revoca el anterior', async () => {
    const session = await loginAs(app, 'socio')

    const rotated = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    })
    expect(rotated.statusCode).toBe(200)
    const next = rotated.json<{ accessToken: string; refreshToken: string }>()
    expect(typeof next.accessToken).toBe('string')
    expect(typeof next.refreshToken).toBe('string')
    expect(next.refreshToken).not.toBe(session.refreshToken)

    const reuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    })
    expect(reuse.statusCode).toBe(401)
    expect(reuse.json()).toEqual({
      code: 'REFRESH_TOKEN_INVALIDO',
      message: 'La sesión venció; inicie sesión nuevamente',
    })

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: authHeader(next.accessToken),
    })
    expect(me.statusCode).toBe(200)
  })

  it('POST /auth/logout revoca el refresh token indicado', async () => {
    const session = await loginAs(app, 'socio')

    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: authHeader(session.accessToken),
      payload: { refreshToken: session.refreshToken },
    })
    expect(logout.statusCode).toBe(200)
    expect(logout.json()).toEqual({ ok: true })

    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    })
    expect(refresh.statusCode).toBe(401)
    expect(refresh.json()).toMatchObject({ code: 'REFRESH_TOKEN_INVALIDO' })

    const unauth = await app.inject({ method: 'POST', url: '/api/v1/auth/logout' })
    expect(unauth.statusCode).toBe(401)
    expect(unauth.json()).toMatchObject({ code: 'NO_AUTENTICADO' })
  })

  it('POST /auth/logout sin refreshToken revoca todas las sesiones del usuario', async () => {
    const first = await loginAs(app, 'socio')
    const second = await loginAs(app, 'socio')

    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: authHeader(first.accessToken),
    })
    expect(logout.statusCode).toBe(200)

    for (const token of [first.refreshToken, second.refreshToken]) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        payload: { refreshToken: token },
      })
      expect(res.statusCode).toBe(401)
    }
  })

  it('responde 404 con el envelope de error para rutas inexistentes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/no-existe' })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({
      code: 'NO_ENCONTRADO',
      message: 'Recurso no encontrado',
    })
  })
})
