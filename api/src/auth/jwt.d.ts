import '@fastify/jwt'
import type { Rol } from './roles.js'

export interface AccessTokenPayload {
  sub: string
  rol: Rol
  usuario: string
  dispositivoId?: string
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AccessTokenPayload
    user: AccessTokenPayload
  }
}
