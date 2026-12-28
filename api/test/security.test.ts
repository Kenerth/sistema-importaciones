import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import type { Db } from '../src/db/db.js'
import { createTestDatabase, type TestDatabase } from './helpers/db.js'
import { createUser, prepareDatabase } from './helpers/fixtures.js'

describe('CORS acotado y rate limit de /auth', () => {
  let ctx: TestDatabase
  let db: Db
  let app: FastifyInstance

  beforeAll(async () => {
    ctx = await createTestDatabase()
    db = await prepareDatabase(ctx)
    await createUser(db, { usuario: 'socio', rol: 'jefe' })
    app = buildApp(
      {
        pool: ctx.pool,
        security: {
          corsOrigins: ['https://app.ejemplo.test'],
          authRateLimitMax: 2,
          authRateLimitWindowMs: 60_000,
        },
      },
      { logger: false },
    )
  })

  afterAll(async () => {
    await app.close()
    await ctx.close()
  })

  it('sólo permite los orígenes configurados y responde el preflight', async () => {
    const allowed = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'https://app.ejemplo.test' },
    })
    expect(allowed.statusCode).toBe(200)
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.ejemplo.test')

    const denied = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'https://otro.origen.test' },
    })
    expect(denied.statusCode).toBe(200)
    expect(denied.headers['access-control-allow-origin']).toBeUndefined()

    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/sync/push',
      headers: {
        origin: 'https://app.ejemplo.test',
        'access-control-request-method': 'POST',
      },
    })
    expect(preflight.statusCode).toBe(204)
    expect(preflight.headers['access-control-allow-origin']).toBe('https://app.ejemplo.test')
  })

  it('limita por IP las peticiones a /auth con 429 y envelope', async () => {
    for (let i = 0; i < 2; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { usuario: 'socio', password: 'incorrecta' },
      })
      expect(res.statusCode).toBe(401)
    }

    const limited = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { usuario: 'socio', password: 'incorrecta' },
    })
    expect(limited.statusCode).toBe(429)
    expect(limited.json()).toMatchObject({
      code: 'DEMASIADAS_SOLICITUDES',
      message: expect.any(String),
    })

    // Other routes are not affected by the /auth bucket.
    const health = await app.inject({ method: 'GET', url: '/api/v1/health' })
    expect(health.statusCode).toBe(200)
  })
})
