import type { FastifyInstance } from 'fastify'
import { eq } from 'drizzle-orm'
import type { AuthConfig } from '../config.js'
import type { Db } from '../db/db.js'
import { dispositivo, refreshToken, usuario } from '../db/schema.js'
import { ApiError } from '../errors.js'
import { toPublicUser } from './auth.js'
import { createRefreshTokenValue, hashRefreshToken } from '../auth/tokens.js'
import { requireBody } from '../validation.js'

export interface DeviceRoutesDeps {
  db: Db
  auth: AuthConfig
}

function readLinkingCode(body: Record<string, unknown>): string {
  for (const key of ['codigo', 'codigoVinculacion', 'codigo_vinculacion']) {
    const value = body[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar el código de vinculación')
}

export function registerDeviceRoutes(app: FastifyInstance, deps: DeviceRoutesDeps): void {
  const { db, auth } = deps

  app.post('/api/v1/dispositivos/vincular', async (request, reply) => {
    const body = requireBody(request.body)
    const codigo = readLinkingCode(body)

    let nombre: string | undefined
    if ('nombre' in body && body.nombre !== undefined && body.nombre !== null) {
      if (typeof body.nombre !== 'string' || body.nombre.trim() === '') {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'El nombre del dispositivo no es válido')
      }
      nombre = body.nombre.trim()
    }

    let tipo: 'escritorio' | 'movil' | undefined
    if ('tipo' in body && body.tipo !== undefined && body.tipo !== null) {
      if (body.tipo !== 'escritorio' && body.tipo !== 'movil') {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'El tipo de dispositivo no es válido')
      }
      tipo = body.tipo
    }

    const linked = await db.transaction(async (tx) => {
      const [device] = await tx
        .select()
        .from(dispositivo)
        .where(eq(dispositivo.codigoVinculacion, codigo))
        .limit(1)
        .for('update')
      if (!device) {
        throw new ApiError(
          401,
          'CODIGO_INVALIDO',
          'El código de vinculación no es válido o ya fue utilizado',
        )
      }

      let userRow
      if (device.usuarioId) {
        const [existingUser] = await tx
          .select()
          .from(usuario)
          .where(eq(usuario.id, device.usuarioId))
          .limit(1)
        if (existingUser && existingUser.activo && existingUser.rol === 'operadora') {
          userRow = existingUser
        }
      }
      if (!userRow) {
        const base = `mostrador-${device.id.slice(0, 8)}`
        let username = base
        let suffix = 1
        for (;;) {
          const [taken] = await tx
            .select({ id: usuario.id })
            .from(usuario)
            .where(eq(usuario.usuario, username))
            .limit(1)
          if (!taken) break
          suffix += 1
          username = `${base}-${suffix}`
        }
        const [createdUser] = await tx
          .insert(usuario)
          .values({
            nombre: nombre ?? device.nombre,
            usuario: username,
            email: null,
            passwordHash: null,
            rol: 'operadora',
            activo: true,
          })
          .returning()
        if (!createdUser) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
        userRow = createdUser
      }

      const [updated] = await tx
        .update(dispositivo)
        .set({
          codigoVinculacion: null,
          usuarioId: userRow.id,
          ...(nombre ? { nombre } : {}),
          ...(tipo ? { tipo } : {}),
        })
        .where(eq(dispositivo.id, device.id))
        .returning()
      if (!updated) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')

      const refreshValue = createRefreshTokenValue()
      await tx.insert(refreshToken).values({
        usuarioId: userRow.id,
        tokenHash: hashRefreshToken(refreshValue),
        expiraEn: new Date(Date.now() + auth.refreshTokenTtlSeconds * 1000),
      })

      return { userRow, deviceRow: updated, refreshValue }
    })

    const accessToken = app.jwt.sign(
      {
        sub: linked.userRow.id,
        rol: 'operadora' as const,
        usuario: linked.userRow.usuario,
        dispositivoId: linked.deviceRow.id,
      },
      { expiresIn: auth.accessTokenTtlSeconds },
    )
    const publicUser = toPublicUser(linked.userRow)

    return reply.code(200).send({
      accessToken,
      refreshToken: linked.refreshValue,
      usuario: publicUser,
      dispositivo: {
        id: linked.deviceRow.id,
        nombre: linked.deviceRow.nombre,
        tipo: linked.deviceRow.tipo,
        usuarioId: linked.deviceRow.usuarioId,
        ultimaSync: linked.deviceRow.ultimaSync
          ? linked.deviceRow.ultimaSync.toISOString()
          : null,
      },
    })
  })
}
