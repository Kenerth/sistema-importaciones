import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import { createTestDatabase, type TestDatabase } from './helpers/db.js'

describe('GET /api/v1/health', () => {
  let ctx: TestDatabase

  beforeAll(async () => {
    ctx = await createTestDatabase()
  })

  afterAll(async () => {
    await ctx.close()
  })

  it('responde 200 con {status, db} cuando la base responde', async () => {
    const app = buildApp({ pool: ctx.pool }, { logger: false })
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/health' })
      expect(res.statusCode).toBe(200)
      expect(res.headers['content-type']).toContain('application/json')
      expect(res.json()).toEqual({ status: 'ok', db: 'ok' })
    } finally {
      await app.close()
    }
  })

  it('responde 503 DB_UNAVAILABLE cuando la base no responde', async () => {
    const deadPool = new Pool({
      connectionString: 'postgres://postgres:postgres@127.0.0.1:1/test',
      connectionTimeoutMillis: 1000,
    })
    const app = buildApp({ pool: deadPool }, { logger: false })
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/health' })
      expect(res.statusCode).toBe(503)
      expect(res.json()).toEqual({
        code: 'DB_UNAVAILABLE',
        message: 'La base de datos no responde',
      })
    } finally {
      await app.close()
      await deadPool.end()
    }
  })
})
