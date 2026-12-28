/** Configuración de la API leída del entorno (`.env` opcional vía `process.loadEnvFile`). */
export interface Config {
  host: string
  port: number
  databaseUrl: string
  logLevel: string
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('Falta DATABASE_URL: cadena de conexión a PostgreSQL')
  }

  const rawPort = env.PORT ?? '3000'
  const port = Number(rawPort)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`PORT inválido: ${rawPort}`)
  }

  return {
    host: env.HOST ?? '127.0.0.1',
    port,
    databaseUrl,
    logLevel: env.LOG_LEVEL ?? 'info',
  }
}
