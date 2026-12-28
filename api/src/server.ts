import { loadConfig } from './config.js'
import { createPool } from './db/pool.js'
import { buildApp } from './app.js'

async function main(): Promise<void> {
  try {
    process.loadEnvFile()
  } catch {
    // No hay .env: se usa el entorno tal cual.
  }

  const config = loadConfig()
  const pool = createPool(config.databaseUrl)
  const app = buildApp(
    {
      pool,
      auth: {
        jwtSecret: config.jwtSecret,
        accessTokenTtlSeconds: config.accessTokenTtlSeconds,
        refreshTokenTtlSeconds: config.refreshTokenTtlSeconds,
      },
    },
    { logger: { level: config.logLevel } },
  )

  app.addHook('onClose', async () => {
    await pool.end()
  })

  try {
    await app.listen({ host: config.host, port: config.port })
  } catch (error) {
    app.log.error(error)
    process.exit(1)
  }
}

await main()
