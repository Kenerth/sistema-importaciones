import { pathToFileURL } from 'node:url'
import { loadConfig } from '../config.js'
import { createPool } from './pool.js'
import { createDb } from './db.js'
import { seedDatabase } from './seed.js'

async function main(): Promise<void> {
  try {
    process.loadEnvFile()
  } catch {
    // Sin .env: se usa el entorno tal cual.
  }

  const config = loadConfig()
  const pool = createPool(config.databaseUrl)
  try {
    const summary = await seedDatabase(createDb(pool))
    console.log(
      `Datos iniciales cargados: ${summary.materiales} materiales, ${summary.proveedores} proveedores, ` +
        `${summary.precios} precios, ${summary.sucursales} sucursal(es), ${summary.parametros} parámetros.`,
    )
  } finally {
    await pool.end()
  }
}

const entryUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null
if (entryUrl === import.meta.url) {
  await main()
}
