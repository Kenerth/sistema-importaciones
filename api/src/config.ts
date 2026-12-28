/** Configuración de la API leída del entorno (`.env` opcional vía `process.loadEnvFile`). */
export interface Config {
  host: string
  port: number
  databaseUrl: string
  logLevel: string
  jwtSecret: string
  accessTokenTtlSeconds: number
  refreshTokenTtlSeconds: number
}

export interface AuthConfig {
  jwtSecret: string
  accessTokenTtlSeconds: number
  refreshTokenTtlSeconds: number
}

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60
// Local development fallback; deployments must provide JWT_SECRET from their secret config.
const DEV_JWT_SECRET = 'sistema-api-development-secret'

export function resolveAuthConfig(
  overrides: Partial<AuthConfig> = {},
  env: NodeJS.ProcessEnv = process.env,
): AuthConfig {
  return {
    jwtSecret: overrides.jwtSecret ?? env.JWT_SECRET ?? DEV_JWT_SECRET,
    accessTokenTtlSeconds: overrides.accessTokenTtlSeconds ?? ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlSeconds: overrides.refreshTokenTtlSeconds ?? REFRESH_TOKEN_TTL_SECONDS,
  }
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
  const auth = resolveAuthConfig({}, env)

  return {
    host: env.HOST ?? '127.0.0.1',
    port,
    databaseUrl,
    logLevel: env.LOG_LEVEL ?? 'info',
    jwtSecret: auth.jwtSecret,
    accessTokenTtlSeconds: auth.accessTokenTtlSeconds,
    refreshTokenTtlSeconds: auth.refreshTokenTtlSeconds,
  }
}
