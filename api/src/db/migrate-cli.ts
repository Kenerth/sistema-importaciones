import { pathToFileURL } from 'node:url'
import { loadConfig } from '../config.js'
import { createPool } from './pool.js'
import { createDb } from './db.js'
import { runMigrations } from './migrate.js'

async function main(): Promise<void> {
  try {
    process.loadEnvFile()
  } catch {
    // Sin .env: se usa el entorno tal cual.
  }

  const config = loadConfig()
  const pool = createPool(config.databaseUrl)
  try {
    await runMigrations(createDb(pool))
    console.log('Migraciones aplicadas.')
  } finally {
    await pool.end()
  }
}

const entryUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null
if (entryUrl === import.meta.url) {
  await main()
}
