import type { FastifyInstance } from 'fastify'
import { and, desc, eq, lte, type SQL } from 'drizzle-orm'
import type { Db } from '../db/db.js'
import { material, precio, proveedor } from '../db/schema.js'
import { ApiError } from '../errors.js'
import { ALL_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import {
  isRecord,
  optionalString,
  optionalUuid,
  requireBody,
  requireNonNegativeInteger,
  requireUuid,
} from '../validation.js'

export interface PriceRoutesDeps {
  db: Db
}

export function registerPriceRoutes(app: FastifyInstance, deps: PriceRoutesDeps): void {
  const { db } = deps

  app.get(
    '/api/v1/precios',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const query = isRecord(request.query) ? request.query : {}
      const clienteId = optionalUuid(query.cliente, 'El identificador del cliente no es válido')
      const materialId = optionalUuid(query.material, 'El identificador del material no es válido')
      const now = new Date()

      if (clienteId && materialId) {
        const [current] = await db
          .select()
          .from(precio)
          .where(
            and(
              eq(precio.clienteId, clienteId),
              eq(precio.materialId, materialId),
              lte(precio.vigenteDesde, now),
            ),
          )
          .orderBy(desc(precio.vigenteDesde), desc(precio.creadoEn))
          .limit(1)

        if (!current) {
          const [mat] = await db
            .select({ nombre: material.nombre })
            .from(material)
            .where(eq(material.id, materialId))
            .limit(1)
          const message = mat
            ? `Falta el precio de ${mat.nombre}`
            : 'No hay precio vigente para ese cliente y material'
          throw new ApiError(404, 'SIN_PRECIO', message)
        }
        return reply.code(200).send(current)
      }

      const conditions: SQL[] = [lte(precio.vigenteDesde, now)]
      if (clienteId) conditions.push(eq(precio.clienteId, clienteId))
      if (materialId) conditions.push(eq(precio.materialId, materialId))

      const rows = await db
        .select()
        .from(precio)
        .where(and(...conditions))
        .orderBy(desc(precio.vigenteDesde), desc(precio.creadoEn))

      const seen = new Set<string>()
      const currentPrices = rows.filter((row) => {
        const key = `${row.clienteId}:${row.materialId}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      return reply.code(200).send(currentPrices)
    },
  )

  app.post(
    '/api/v1/precios',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const body = requireBody(request.body)
      const clienteId = requireUuid(body, 'clienteId', 'Debe indicar el cliente del precio')
      const materialId = requireUuid(body, 'materialId', 'Debe indicar el material del precio')
      const precioCentavos = requireNonNegativeInteger(
        body,
        'precioCentavos',
        'El precio debe ser un entero no negativo en centavos',
      )
      const rawMotivo = optionalString(body, 'motivo', 'El motivo del precio no es válido')
      const motivo = rawMotivo && rawMotivo !== '' ? rawMotivo : null

      const [cliente] = await db
        .select({ id: proveedor.id })
        .from(proveedor)
        .where(eq(proveedor.id, clienteId))
        .limit(1)
      if (!cliente) {
        throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')
      }

      const [mat] = await db
        .select({ id: material.id })
        .from(material)
        .where(eq(material.id, materialId))
        .limit(1)
      if (!mat) {
        throw new ApiError(404, 'MATERIAL_NO_ENCONTRADO', 'No se encontró el material')
      }

      // Append-only: always insert a new version; never update an existing price row.
      const [row] = await db
        .insert(precio)
        .values({
          clienteId,
          materialId,
          precioCentavos,
          vigenteDesde: new Date(),
          creadoPor: request.user.sub,
          motivo,
        })
        .returning()
      if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      return reply.code(201).send(row)
    },
  )
}
