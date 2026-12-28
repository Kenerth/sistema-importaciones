/** Configuración de la API leída del entorno (`.env` opcional vía `process.loadEnvFile`). */
export interface SecurityConfig {
  corsOrigins: string[]
  authRateLimitMax: number
  authRateLimitWindowMs: number
}

export interface Config {
  host: string
  port: number
  databaseUrl: string
  logLevel: string
  jwtSecret: string
  accessTokenTtlSeconds: number
  refreshTokenTtlSeconds: number
  corsOrigins: string[]
  authRateLimitMax: number
  authRateLimitWindowMs: number
}

export interface AuthConfig {
  jwtSecret: string
  accessTokenTtlSeconds: number
  refreshTokenTtlSeconds: number
}

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60
export const DEFAULT_AUTH_RATE_LIMIT_MAX = 60
export const DEFAULT_AUTH_RATE_LIMIT_WINDOW_MS = 60_000
export const DEFAULT_CORS_ORIGINS = [
  'http://127.0.0.1:1420',
  'http://localhost:1420',
  'tauri://localhost',
  'https://tauri.localhost',
]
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

function parsePositiveInteger(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value <= 0) return fallback
  return value
}

function resolveCorsOrigins(
  overrides: Partial<SecurityConfig>,
  env: NodeJS.ProcessEnv,
): string[] {
  if (overrides.corsOrigins !== undefined) return overrides.corsOrigins
  const raw = env.CORS_ORIGINS ?? env.CORS_ALLOWED_ORIGINS ?? env.CORS_ORIGIN
  if (raw === undefined) return [...DEFAULT_CORS_ORIGINS]
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '')
}

export function resolveSecurityConfig(
  overrides: Partial<SecurityConfig> = {},
  env: NodeJS.ProcessEnv = process.env,
): SecurityConfig {
  return {
    corsOrigins: resolveCorsOrigins(overrides, env),
    authRateLimitMax:
      overrides.authRateLimitMax ??
      parsePositiveInteger(
        env.AUTH_RATE_LIMIT_MAX ?? env.RATE_LIMIT_MAX,
        DEFAULT_AUTH_RATE_LIMIT_MAX,
      ),
    authRateLimitWindowMs:
      overrides.authRateLimitWindowMs ??
      parsePositiveInteger(
        env.AUTH_RATE_LIMIT_WINDOW_MS ?? env.RATE_LIMIT_WINDOW_MS,
        DEFAULT_AUTH_RATE_LIMIT_WINDOW_MS,
      ),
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
  const security = resolveSecurityConfig({}, env)

  return {
    host: env.HOST ?? '127.0.0.1',
    port,
    databaseUrl,
    logLevel: env.LOG_LEVEL ?? 'info',
    jwtSecret: auth.jwtSecret,
    accessTokenTtlSeconds: auth.accessTokenTtlSeconds,
    refreshTokenTtlSeconds: auth.refreshTokenTtlSeconds,
    corsOrigins: security.corsOrigins,
    authRateLimitMax: security.authRateLimitMax,
    authRateLimitWindowMs: security.authRateLimitWindowMs,
  }
}
