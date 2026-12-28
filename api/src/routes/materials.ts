import type { FastifyInstance } from 'fastify'
import { asc, eq } from 'drizzle-orm'
import type { Db } from '../db/db.js'
import { material, precio, proveedor } from '../db/schema.js'
import { ApiError, isUniqueViolation } from '../errors.js'
import { ALL_ROLES, DESKTOP_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import {
  optionalNonNegativeInteger,
  optionalString,
  requireBody,
  requireString,
} from '../validation.js'

export interface MaterialRoutesDeps {
  db: Db
}

function materialCodeBase(nombre: string): string {
  const normalized = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  return normalized.slice(0, 4) || 'MAT'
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
        const created = await db.transaction(async (tx) => {
          let codigo = explicitCode && explicitCode !== '' ? explicitCode : materialCodeBase(nombre)
          if (!explicitCode) {
            let suffix = 1
            let candidate = codigo
            for (;;) {
              const [taken] = await tx
                .select({ id: material.id })
                .from(material)
                .where(eq(material.codigo, candidate))
                .limit(1)
              if (!taken) {
                codigo = candidate
                break
              }
              suffix += 1
              candidate = `${materialCodeBase(nombre)}${suffix}`
            }
          }

          const [row] = await tx
            .insert(material)
            .values({ codigo, nombre, unidad })
            .returning()

          if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')

          if (precioGeneral !== undefined) {
            const [general] = await tx
              .select({ id: proveedor.id })
              .from(proveedor)
              .where(eq(proveedor.esGeneral, true))
              .limit(1)
            if (!general) {
              throw new ApiError(500, 'ERROR_INTERNO', 'No existe el proveedor general')
            }
            await tx.insert(precio).values({
              clienteId: general.id,
              materialId: row.id,
              precioCentavos: precioGeneral,
              vigenteDesde: new Date(),
              creadoPor: request.user.sub,
              motivo: 'Precio inicial',
            })
          }

          return row
        })

        return reply.code(201).send(created)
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
