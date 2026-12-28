import type { FastifyInstance } from 'fastify'
import { asc, eq } from 'drizzle-orm'
import type { Db } from '../db/db.js'
import { material } from '../db/schema.js'
import { ApiError, isUniqueViolation } from '../errors.js'
import { ALL_ROLES, DESKTOP_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import { writeMaterial } from '../services/writes.js'
import {
  optionalNonNegativeInteger,
  optionalString,
  requireBody,
  requireString,
} from '../validation.js'

export interface MaterialRoutesDeps {
  db: Db
}

export function registerMaterialRoutes(app: FastifyInstance, deps: MaterialRoutesDeps): void {
  const { db } = deps

  app.get(
    '/api/v1/materiales',
    { preHandler: requireRole(...ALL_ROLES) },
    async (_request, reply) => {
      const rows = await db
        .select()
        .from(material)
        .where(eq(material.activo, true))
        .orderBy(asc(material.nombre))
      return reply.code(200).send(rows)
    },
  )

  app.post(
    '/api/v1/materiales',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const body = requireBody(request.body)
      const nombre = requireString(body, 'nombre', 'Debe indicar el nombre del material')
      const unidad = requireString(body, 'unidad', 'Debe indicar la unidad del material')
      if (unidad !== 'lb' && unidad !== 'kg') {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'La unidad debe ser "lb" o "kg"')
      }
      const explicitCode = optionalString(body, 'codigo', 'El código del material no es válido')
      const precioGeneral =
        optionalNonNegativeInteger(
          body,
          'precioGeneralCentavos',
          'El precio general debe ser un entero no negativo en centavos',
        ) ??
        optionalNonNegativeInteger(
          body,
          'precioGeneral',
          'El precio general debe ser un entero no negativo en centavos',
        )

      try {
        const { row } = await db.transaction((tx) =>
          writeMaterial(
            tx,
            {
              nombre,
              unidad,
              ...(explicitCode && explicitCode !== '' ? { codigo: explicitCode } : {}),
              ...(precioGeneral !== undefined ? { precioGeneralCentavos: precioGeneral } : {}),
            },
            { usuarioId: request.user.sub, dispositivoId: request.user.dispositivoId ?? null },
          ),
        )

        return reply.code(201).send(row)
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ApiError(
            409,
            'MATERIAL_DUPLICADO',
            'Ya existe un material con ese nombre o código',
          )
        }
        throw error
      }
    },
  )
}
