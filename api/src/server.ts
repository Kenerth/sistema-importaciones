import { pathToFileURL } from 'node:url'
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
      security: {
        corsOrigins: config.corsOrigins,
        authRateLimitMax: config.authRateLimitMax,
        authRateLimitWindowMs: config.authRateLimitWindowMs,
      },
      attachments: { directory: config.attachmentsDir },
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

const entryUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null
if (entryUrl === import.meta.url) {
  await main()
}
