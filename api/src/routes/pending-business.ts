import type { FastifyInstance } from 'fastify'
import { DESKTOP_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'

const PENDING_ROUTES = [
  ['POST', '/api/v1/compras'],
  ['POST', '/api/v1/compras/:id/anular'],
  ['POST', '/api/v1/ventas'],
  ['POST', '/api/v1/anticipos'],
  ['POST', '/api/v1/ajustes-inventario'],
] as const

/**
 * Business routes owned by later slices still enforce the permission matrix now, so a
 * `jefe` token receives 403 even before their handlers exist.
 */
export function registerPendingBusinessRoutes(app: FastifyInstance): void {
  for (const [method, url] of PENDING_ROUTES) {
    app.route({
      method,
      url,
      preHandler: requireRole(...DESKTOP_ROLES),
      handler: async (_request, reply) =>
        reply.code(501).send({
          code: 'NO_IMPLEMENTADO',
          message: 'Este endpoint se implementa en una rebanada posterior',
        }),
    })
  }
}
