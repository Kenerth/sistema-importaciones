import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify'
import { registerHealthRoutes, type HealthDeps } from './routes/health.js'

export interface AppDeps extends HealthDeps {}

export function buildApp(deps: AppDeps, options: FastifyServerOptions = {}): FastifyInstance {
  const app = Fastify(options)
  registerHealthRoutes(app, deps)
  return app
}
