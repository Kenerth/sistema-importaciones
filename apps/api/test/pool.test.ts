import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPool } from '../src/db/pool.js'
import { createTestDatabase, testDatabaseUrl, type TestDatabase } from './helpers/db.js'

describe('createPool', () => {
  let ctx: TestDatabase

  beforeAll(async () => {
    ctx = await createTestDatabase()
  })

  afterAll(async () => {
    await ctx.close()
  })

  it('sobrevive cuando PostgreSQL corta una conexión ociosa del pool', async () => {
    const logged: string[] = []
    const originalError = console.error
    console.error = (...args: unknown[]) => {
      logged.push(args.map(String).join(' '))
    }

    const pool = createPool(testDatabaseUrl())
    const killer = new Pool({ connectionString: testDatabaseUrl() })
    try {
      const client = await pool.connect()
      const { rows } = await client.query<{ pid: number }>('select pg_backend_pid() as pid')
      client.release()

      await killer.query('select pg_terminate_backend($1)', [rows[0]?.pid])

      // El evento `error` del pool llega de forma asíncrona: sin listener el proceso moriría.
      await new Promise((resolve) => setTimeout(resolve, 500))

      expect(logged.some((line) => line.includes('PostgreSQL'))).toBe(true)
      await expect(pool.query('select 1')).resolves.toBeDefined()
    } finally {
      console.error = originalError
      await pool.end()
      await killer.end()
    }
  })
})
