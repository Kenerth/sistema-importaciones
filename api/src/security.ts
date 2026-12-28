import type { FastifyInstance } from 'fastify'
import type { SecurityConfig } from './config.js'

interface RateBucket {
  count: number
  resetAt: number
}

/**
 * Applies a small bounded CORS allowlist and an in-memory per-IP rate limit on `/auth`.
 * Both are configured from the environment (see config.ts).
 */
export function registerSecurity(app: FastifyInstance, config: SecurityConfig): void {
  const allowedOrigins = new Set(config.corsOrigins)
  const buckets = new Map<string, RateBucket>()

  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin
    if (typeof origin === 'string' && origin !== '') {
      reply.header('vary', 'Origin')
      if (allowedOrigins.has(origin)) {
        reply.header('access-control-allow-origin', origin)
        reply.header('access-control-allow-headers', 'Authorization, Content-Type')
        reply.header('access-control-allow-methods', 'GET, POST, PATCH, DELETE, OPTIONS')
      }
      if (request.method === 'OPTIONS') {
        return reply.code(204).send()
      }
    }

    const path = request.url.split('?')[0] ?? ''
    if (!path.startsWith('/api/v1/auth/') || request.method === 'OPTIONS') return
    const now = Date.now()
    if (buckets.size > 1000) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key)
      }
    }
    const ip = request.ip || request.socket.remoteAddress || 'unknown'
    let bucket = buckets.get(ip)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + config.authRateLimitWindowMs }
      buckets.set(ip, bucket)
    }
    bucket.count += 1
    if (bucket.count > config.authRateLimitMax) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      return reply
        .code(429)
        .header('retry-after', String(retryAfter))
        .send({
          code: 'DEMASIADAS_SOLICITUDES',
          message: 'Demasiadas solicitudes; intente de nuevo más tarde',
        })
    }
  })
}
