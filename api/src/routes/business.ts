import type { FastifyInstance } from 'fastify'
import { eq } from 'drizzle-orm'
import {
  ERROR_CODES,
  ajusteInventarioSchema,
  compraSchema,
  ventaSchema,
} from '@sistema/shared'
import type { Db } from '../db/db.js'
import { ajusteInventario, comprobante as comprobanteTable, movimientoAnticipo } from '../db/schema.js'
import { ApiError, isUniqueViolation } from '../errors.js'
import { DESKTOP_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import {
  writeAnularCompra,
  writeAnticipo,
  writeAjuste,
  writeCompra,
  writeVenta,
  type WriteContext,
} from '../services/writes.js'
import {
  isRecord,
  optionalString,
  requireBody,
  requireNonNegativeInteger,
  requirePathUuid,
  requireString,
  requireUuid,
} from '../validation.js'
import {
  getSaldoProveedor,
  loadComprobanteById,
  requireUuidValue,
  serializeComprobante,
  throwIfMissingPrice,
  zodErrorToApiError,
} from './business-shared.js'

export interface BusinessRoutesDeps {
  db: Db
}

function writeContext(request: {
  user: { sub: string; dispositivoId?: string }
}): WriteContext {
  return {
    usuarioId: request.user.sub,
    dispositivoId: request.user.dispositivoId ?? null,
  }
}

export function registerBusinessRoutes(app: FastifyInstance, deps: BusinessRoutesDeps): void {
  const { db } = deps

  app.post(
    '/api/v1/compras',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const parsed = compraSchema.safeParse(request.body)
      if (!parsed.success) {
        const apiError = zodErrorToApiError(parsed.error)
        if (apiError.code === ERROR_CODES.TARA_INVALIDA) throw apiError
        await throwIfMissingPrice(request.body, db)
        throw apiError
      }
      const input = parsed.data
      const id = requireUuidValue(input.id, 'El identificador de la compra no es válido')
      const proveedorId = requireUuidValue(
        input.proveedorId,
        'El identificador del proveedor no es válido',
      )

      let created = true
      try {
        const result = await db.transaction((tx) =>
          writeCompra(tx, { ...input, id, proveedorId }, writeContext(request)),
        )
        created = result.created
      } catch (error) {
        if (isUniqueViolation(error)) {
          const [existing] = await db
            .select()
            .from(comprobanteTable)
            .where(eq(comprobanteTable.id, id))
            .limit(1)
          if (existing && existing.tipo === 'compra') {
            created = false
          } else {
            throw error
          }
        } else {
          throw error
        }
      }

      const detail = await loadComprobanteById(db, id)
      if (!detail) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      const saldo = detail.row.proveedorId
        ? await getSaldoProveedor(db, detail.row.proveedorId)
        : 0
      return reply.code(created ? 201 : 200).send({
        ...serializeComprobante(detail),
        saldoProveedorCentavos: saldo,
      })
    },
  )

  app.post(
    '/api/v1/compras/:id/anular',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const params = isRecord(request.params) ? request.params : {}
      const id = requirePathUuid(params.id, 'El identificador de la compra no es válido')
      const body = isRecord(request.body) ? request.body : {}
      const motivo = typeof body.motivo === 'string' ? body.motivo.trim() : ''
      if (motivo === '') {
        throw new ApiError(
          400,
          ERROR_CODES.MOTIVO_REQUERIDO,
          'Debe indicar el motivo de la anulación',
        )
      }

      const { proveedorId, reversoCentavos } = await db.transaction((tx) =>
        writeAnularCompra(tx, id, motivo, writeContext(request)),
      )

      const detail = await loadComprobanteById(db, id)
      if (!detail) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      const saldo = proveedorId ? await getSaldoProveedor(db, proveedorId) : 0
      return reply.code(200).send({
        ...serializeComprobante(detail),
        saldoProveedorCentavos: saldo,
        reversoCentavos,
      })
    },
  )

  app.post(
    '/api/v1/ventas',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const parsed = ventaSchema.safeParse(request.body)
      if (!parsed.success) {
        const apiError = zodErrorToApiError(parsed.error)
        await throwIfMissingPrice(request.body, db)
        throw apiError
      }
      const input = parsed.data
      const id = requireUuidValue(input.id, 'El identificador de la venta no es válido')

      let created = true
      try {
        const result = await db.transaction((tx) =>
          writeVenta(tx, { ...input, id }, writeContext(request)),
        )
        created = result.created
      } catch (error) {
        if (isUniqueViolation(error)) {
          const [existing] = await db
            .select()
            .from(comprobanteTable)
            .where(eq(comprobanteTable.id, id))
            .limit(1)
          if (existing && existing.tipo === 'venta') {
            created = false
          } else {
            throw error
          }
        } else {
          throw error
        }
      }

      const detail = await loadComprobanteById(db, id)
      if (!detail) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      return reply.code(created ? 201 : 200).send(serializeComprobante(detail))
    },
  )

  app.post(
    '/api/v1/ajustes-inventario',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const parsed = ajusteInventarioSchema.safeParse(request.body)
      if (!parsed.success) throw zodErrorToApiError(parsed.error)
      const input = parsed.data
      const id = requireUuidValue(input.id, 'El identificador del ajuste no es válido')
      const materialId = requireUuidValue(
        input.materialId,
        'El identificador del material no es válido',
      )

      let created = true
      let row
      try {
        const result = await db.transaction((tx) =>
          writeAjuste(
            tx,
            { ...input, id, materialId },
            writeContext(request),
          ),
        )
        created = result.created
        row = result.row
      } catch (error) {
        if (isUniqueViolation(error)) {
          const [existing] = await db
            .select()
            .from(ajusteInventario)
            .where(eq(ajusteInventario.id, id))
            .limit(1)
          if (!existing) throw error
          row = existing
          created = false
        } else {
          throw error
        }
      }

      if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      return reply.code(created ? 201 : 200).send(row)
    },
  )

  app.post(
    '/api/v1/anticipos',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const body = requireBody(request.body)
      const id = requireUuid(body, 'id', 'El identificador del anticipo no es válido')
      const proveedorId = requireUuid(
        body,
        'proveedorId',
        'El identificador del proveedor no es válido',
      )
      const fecha = requireString(body, 'fecha', 'La fecha es obligatoria')
      requireNonNegativeInteger(
        body,
        'montoCentavos',
        'El monto del anticipo debe ser un entero positivo en centavos',
      )
      const montoCentavos = body.montoCentavos as number
      if (montoCentavos <= 0) {
        throw new ApiError(
          400,
          'DATOS_INVALIDOS',
          'El monto del anticipo debe ser un entero positivo en centavos',
        )
      }
      const rawNota = optionalString(body, 'nota', 'La nota del anticipo no es válida')
      const nota = rawNota && rawNota !== '' ? rawNota : null

      let created = true
      let row
      try {
        const result = await db.transaction((tx) =>
          writeAnticipo(
            tx,
            { id, proveedorId, fecha, montoCentavos, nota },
            writeContext(request),
          ),
        )
        created = result.created
        row = result.row
      } catch (error) {
        if (isUniqueViolation(error)) {
          const [existing] = await db
            .select()
            .from(movimientoAnticipo)
            .where(eq(movimientoAnticipo.id, id))
            .limit(1)
          if (!existing) throw error
          row = existing
          created = false
        } else {
          throw error
        }
      }

      if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      const saldo = await getSaldoProveedor(db, row.proveedorId)
      return reply.code(created ? 201 : 200).send({
        ...row,
        saldoProveedorCentavos: saldo,
      })
    },
  )
}

