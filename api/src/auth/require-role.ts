import type { FastifyReply, FastifyRequest } from 'fastify'
import { ApiError } from '../errors.js'
import type { Rol } from './roles.js'

export async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await request.jwtVerify()
  } catch {
    throw new ApiError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar')
  }
}

/** Route guard: verifies the access JWT and that the token role is allowed. */
export function requireRole(...roles: Rol[]) {
  return async function requireRoleHandler(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    await authenticate(request, reply)
    if (!roles.includes(request.user.rol)) {
      throw new ApiError(403, 'NO_AUTORIZADO', 'No tiene permiso para realizar esta acción')
    }
  }
}
