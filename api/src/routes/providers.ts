import type { FastifyInstance } from 'fastify'
import { and, asc, desc, eq, ilike, type SQL } from 'drizzle-orm'
import type { Db } from '../db/db.js'
import { proveedor } from '../db/schema.js'
import { ApiError } from '../errors.js'
import { ALL_ROLES, DESKTOP_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import { writeProveedorCreate, writeProveedorUpdate } from '../services/writes.js'
import {
  isRecord,
  optionalString,
  requireBody,
  requirePathUuid,
  requireString,
} from '../validation.js'

export interface ProviderRoutesDeps {
  db: Db
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

export function registerProviderRoutes(app: FastifyInstance, deps: ProviderRoutesDeps): void {
  const { db } = deps

  app.get(
    '/api/v1/proveedores',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const query = isRecord(request.query) ? request.query : {}
      const rawSearch = query.q
      const search = typeof rawSearch === 'string' ? rawSearch.trim() : ''
      const includeBranch = query.incluirSucursal === 'true' || query.incluirSucursal === '1'

      const conditions: SQL[] = [eq(proveedor.activo, true)]
      if (!includeBranch) conditions.push(eq(proveedor.esSucursal, false))
      if (search !== '') conditions.push(ilike(proveedor.nombre, `%${escapeLike(search)}%`))

      const rows = await db
        .select()
        .from(proveedor)
        .where(and(...conditions))
        .orderBy(desc(proveedor.esGeneral), asc(proveedor.nombre))
      return reply.code(200).send(rows)
    },
  )

  app.post(
    '/api/v1/proveedores',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const body = requireBody(request.body)
      const nombre = requireString(body, 'nombre', 'Debe indicar el nombre del proveedor')
      const telefono = optionalString(
        body,
        'telefono',
        'El teléfono del proveedor no es válido',
      )
      const notas = optionalString(body, 'notas', 'Las notas del proveedor no son válidas')

      const { row } = await db.transaction((tx) =>
        writeProveedorCreate(
          tx,
          { nombre, telefono, notas },
          { usuarioId: request.user.sub, dispositivoId: request.user.dispositivoId ?? null },
        ),
      )
      if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      return reply.code(201).send(row)
    },
  )

  app.patch(
    '/api/v1/proveedores/:id',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const params = isRecord(request.params) ? request.params : {}
      const id = requirePathUuid(params.id, 'El identificador del proveedor no es válido')
      const body = requireBody(request.body)

      const changes: Partial<typeof proveedor.$inferInsert> = {}
      if ('nombre' in body) {
        changes.nombre = requireString(body, 'nombre', 'Debe indicar el nombre del proveedor')
      }
      if ('telefono' in body) {
        changes.telefono = optionalString(
          body,
          'telefono',
          'El teléfono del proveedor no es válido',
        ) ?? null
      }
      if ('notas' in body) {
        changes.notas = optionalString(body, 'notas', 'Las notas del proveedor no son válidas') ?? null
      }
      if ('activo' in body) {
        if (typeof body.activo !== 'boolean') {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'El campo activo debe ser booleano')
        }
        changes.activo = body.activo
      }
      if (Object.keys(changes).length === 0) {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar al menos un campo para actualizar')
      }

      const { row } = await db.transaction((tx) =>
        writeProveedorUpdate(
          tx,
          id,
          changes,
          { usuarioId: request.user.sub, dispositivoId: request.user.dispositivoId ?? null },
        ),
      )
      return reply.code(200).send(row)
    },
  )
}
