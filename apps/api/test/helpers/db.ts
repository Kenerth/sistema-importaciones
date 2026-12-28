import { Pool } from 'pg'
import { createDb, type Db } from '../../src/db/db.js'

export interface TestDatabase {
  pool: Pool
  db: Db
  close: () => Promise<void>
}

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL
  if (!url) {
    throw new Error('TEST_DATABASE_URL no está definido (lo prepara test/global-setup.ts)')
  }
  return url
}

/** Base de prueba vacía: borra el esquema `public` para correr migraciones desde cero. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const pool = new Pool({ connectionString: testDatabaseUrl() })
  // También el historial de migraciones de Drizzle (`drizzle.__drizzle_migrations`): si queda,
  // el migrador cree que ya aplicó todo y no crea las tablas en el `public` vacío.
  await pool.query('drop schema public cascade')
  await pool.query('drop schema if exists drizzle cascade')
  await pool.query('create schema public')
  return { pool, db: createDb(pool), close: () => pool.end() }
}
