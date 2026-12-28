import type { FastifyInstance } from 'fastify'
import { and, eq, isNull, or } from 'drizzle-orm'
import type { AuthConfig } from '../config.js'
import type { Db } from '../db/db.js'
import { refreshToken, usuario } from '../db/schema.js'
import { ApiError } from '../errors.js'
import { verifyPassword } from '../auth/password.js'
import { createRefreshTokenValue, hashRefreshToken } from '../auth/tokens.js'
import { ALL_ROLES, isRol, type Rol } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import { isRecord, requireBody, requireString } from '../validation.js'

export interface AuthRoutesDeps {
  db: Db
  auth: AuthConfig
}

export interface PublicUser {
  id: string
  nombre: string
  usuario: string
  email: string | null
  rol: Rol
  activo: boolean
}

type UsuarioRow = typeof usuario.$inferSelect

export function toPublicUser(row: UsuarioRow): PublicUser {
  if (!isRol(row.rol)) {
    throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  }
  return {
    id: row.id,
    nombre: row.nombre,
    usuario: row.usuario,
    email: row.email,
    rol: row.rol,
    activo: row.activo,
  }
}

function invalidCredentials(): ApiError {
  return new ApiError(401, 'CREDENCIALES_INVALIDAS', 'Usuario o contraseña incorrectos')
}

function invalidRefreshToken(): ApiError {
  return new ApiError(
    401,
    'REFRESH_TOKEN_INVALIDO',
    'La sesión venció; inicie sesión nuevamente',
  )
}

function readLoginIdentifier(body: Record<string, unknown>): string {
  const candidates = [body.usuario, body.email]
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar usuario y contraseña')
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { db, auth } = deps

  const signAccessToken = (row: UsuarioRow, publicUser: PublicUser): string =>
    app.jwt.sign(
      { sub: row.id, rol: publicUser.rol, usuario: row.usuario },
      { expiresIn: auth.accessTokenTtlSeconds },
    )

  const expiryFromNow = (ttlSeconds: number): Date =>
    new Date(Date.now() + ttlSeconds * 1000)

  app.post('/api/v1/auth/login', async (request, reply) => {
    const body = requireBody(request.body)
    const identifier = readLoginIdentifier(body)
    const password = requireString(body, 'password', 'Debe indicar usuario y contraseña', {
      trim: false,
    })

    const [row] = await db
      .select()
      .from(usuario)
      .where(or(eq(usuario.usuario, identifier), eq(usuario.email, identifier)))
      .limit(1)
    if (!row || !row.activo || !row.passwordHash) throw invalidCredentials()

    const valid = await verifyPassword(row.passwordHash, password)
    if (!valid) throw invalidCredentials()

    const publicUser = toPublicUser(row)
    const accessToken = signAccessToken(row, publicUser)
    const refreshValue = createRefreshTokenValue()
    await db.insert(refreshToken).values({
      usuarioId: row.id,
      tokenHash: hashRefreshToken(refreshValue),
      expiraEn: expiryFromNow(auth.refreshTokenTtlSeconds),
    })

    return reply.code(200).send({ accessToken, refreshToken: refreshValue, usuario: publicUser })
  })

  app.post('/api/v1/auth/refresh', async (request, reply) => {
    const body = requireBody(request.body)
    const refreshValue = requireString(body, 'refreshToken', 'Debe enviar el refreshToken')
    const tokenHash = hashRefreshToken(refreshValue)
    const now = new Date()

    const [existing] = await db
      .select()
      .from(refreshToken)
      .where(eq(refreshToken.tokenHash, tokenHash))
      .limit(1)
    if (!existing || existing.revocadoEn !== null || existing.expiraEn.getTime() <= now.getTime()) {
      throw invalidRefreshToken()
    }

    const [row] = await db
      .select()
      .from(usuario)
      .where(eq(usuario.id, existing.usuarioId))
      .limit(1)
    if (!row || !row.activo) throw invalidRefreshToken()

    const publicUser = toPublicUser(row)
    const nextRefreshValue = createRefreshTokenValue()
    await db.transaction(async (tx) => {
      const revoked = await tx
        .update(refreshToken)
        .set({ revocadoEn: now })
        .where(and(eq(refreshToken.id, existing.id), isNull(refreshToken.revocadoEn)))
        .returning({ id: refreshToken.id })
      if (revoked.length === 0) throw invalidRefreshToken()
      await tx.insert(refreshToken).values({
        usuarioId: row.id,
        tokenHash: hashRefreshToken(nextRefreshValue),
        expiraEn: expiryFromNow(auth.refreshTokenTtlSeconds),
      })
    })

    const accessToken = signAccessToken(row, publicUser)
    return reply.code(200).send({ accessToken, refreshToken: nextRefreshValue })
  })

  app.post(
    '/api/v1/auth/logout',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const body = request.body
      let provided: string | undefined
      if (isRecord(body) && 'refreshToken' in body && body.refreshToken !== undefined) {
        if (typeof body.refreshToken !== 'string' || body.refreshToken.trim() === '') {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe enviar el refreshToken')
        }
        provided = body.refreshToken.trim()
      }

      const now = new Date()
      if (provided) {
        await db
          .update(refreshToken)
          .set({ revocadoEn: now })
          .where(
            and(
              eq(refreshToken.tokenHash, hashRefreshToken(provided)),
              eq(refreshToken.usuarioId, request.user.sub),
              isNull(refreshToken.revocadoEn),
            ),
          )
      } else {
        await db
          .update(refreshToken)
          .set({ revocadoEn: now })
          .where(
            and(
              eq(refreshToken.usuarioId, request.user.sub),
              isNull(refreshToken.revocadoEn),
            ),
          )
      }

      return reply.code(200).send({ ok: true })
    },
  )

  app.get(
    '/api/v1/me',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const [row] = await db
        .select()
        .from(usuario)
        .where(eq(usuario.id, request.user.sub))
        .limit(1)
      if (!row || !row.activo) {
        throw new ApiError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar')
      }
      return reply.code(200).send(toPublicUser(row))
    },
  )

}
