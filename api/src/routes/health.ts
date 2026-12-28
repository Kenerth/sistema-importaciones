import type { FastifyInstance } from 'fastify'

export interface HealthDeps {
  pool: { query: (text: string) => Promise<unknown> }
}

export function registerHealthRoutes(app: FastifyInstance, deps: HealthDeps): void {
  app.get('/api/v1/health', async (_request, reply) => {
    try {
      await deps.pool.query('select 1')
    } catch (error) {
      app.log.error(error)
      return reply.code(503).send({
        code: 'DB_UNAVAILABLE',
        message: 'La base de datos no responde',
      })
    }
    return reply.code(200).send({ status: 'ok', db: 'ok' })
  })
}
