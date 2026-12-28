import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { and, eq } from 'drizzle-orm'
import {
  ERROR_CODES,
  ajusteInventarioSchema,
  cantidadDePesadas,
  compraSchema,
  stockDeMaterial,
  totalCentavos,
  ventaSchema,
} from '@sistema/shared'
import type { Db } from '../db/db.js'
import {
  ajusteInventario,
  comprobante,
  comprobanteItem,
  comprobanteItemPesada,
  comprobantePago,
  material,
  movimientoAnticipo,
  proveedor,
} from '../db/schema.js'
import { ApiError, isUniqueViolation } from '../errors.js'
import { DESKTOP_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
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
  consumeNumero,
  getSaldoProveedor,
  loadAjustes,
  loadComprobanteById,
  loadComprobantes,
  parseFecha,
  requireUuidValue,
  serializeComprobante,
  throwIfMissingPrice,
  toSharedComprobante,
  unidadDe,
  zodErrorToApiError,
} from './business-shared.js'

export interface BusinessRoutesDeps {
  db: Db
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
      const fecha = parseFecha(input.fecha)

      let created = true
      try {
        await db.transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(comprobante)
            .where(eq(comprobante.id, id))
            .limit(1)
          if (existing) {
            if (existing.tipo !== 'compra') {
              throw new ApiError(
                409,
                'CONFLICTO',
                'Ya existe un documento con ese identificador',
              )
            }
            created = false
            return
          }

          const [prov] = await tx
            .select()
            .from(proveedor)
            .where(eq(proveedor.id, proveedorId))
            .limit(1)
          if (!prov) {
            throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')
          }

          const origen = input.origen ?? (prov.esSucursal ? 'sucursal' : 'empresa')
          if (prov.esSucursal && origen !== 'sucursal') {
            throw new ApiError(
              400,
              'DATOS_INVALIDOS',
              'La compra de sucursal debe ser a Tipitapa',
            )
          }
          if (!prov.esSucursal && origen === 'sucursal') {
            throw new ApiError(
              400,
              'DATOS_INVALIDOS',
              'La compra de sucursal debe ser a Tipitapa',
            )
          }

          const materials = await tx.select().from(material)
          const materialById = new Map(materials.map((row) => [row.id, row]))

          const prepared = input.items.map((item, index) => {
            const mat = materialById.get(item.materialId)
            if (!mat) {
              throw new ApiError(404, 'MATERIAL_NO_ENCONTRADO', 'No se encontró el material')
            }
            const cantidad = cantidadDePesadas(
              item.pesadas.map((pesada, pesadaIndex) => ({
                id: `${index}-${pesadaIndex}`,
                peso: pesada.peso,
                tara: pesada.tara,
              })),
            )
            return {
              input: item,
              mat,
              cantidad,
              subtotalCentavos: totalCentavos(cantidad, item.precioCentavos),
              orden: index,
              itemId: randomUUID(),
            }
          })

          if (prepared.every((item) => item.cantidad === 0)) {
            throw new ApiError(
              400,
              'DATOS_INVALIDOS',
              'Todavía no hay ninguna pesada cargada',
            )
          }

          const total = prepared.reduce((acc, item) => acc + item.subtotalCentavos, 0)
          let anticipoAplicado = 0
          if (origen === 'sucursal') {
            anticipoAplicado = total
          } else {
            const requested = input.anticipoAplicadoCentavos ?? 0
            if (requested > 0) {
              const saldo = await getSaldoProveedor(tx, proveedorId)
              anticipoAplicado = Math.max(0, Math.min(requested, total, saldo))
            }
          }

          const numero = await consumeNumero(
            tx,
            origen === 'sucursal' ? 'compraSucursal' : 'compraEmpresa',
          )
          const serie = origen === 'sucursal' ? 'T' : 'C'

          let corrigeA: string | null = null
          if (input.corrigeA !== undefined) {
            const [previous] = await tx
              .select()
              .from(comprobante)
              .where(
                and(
                  eq(comprobante.tipo, 'compra'),
                  eq(comprobante.serie, serie),
                  eq(comprobante.numero, input.corrigeA),
                ),
              )
              .limit(1)
            if (!previous) {
              throw new ApiError(
                404,
                'COMPROBANTE_NO_ENCONTRADO',
                'No se encontró la factura a corregir',
              )
            }
            corrigeA = previous.id
          }

          await tx.insert(comprobante).values({
            id,
            tipo: 'compra',
            origen,
            serie,
            numero,
            fecha,
            proveedorId,
            proveedorNombre: prov.nombre,
            usuarioId: request.user.sub,
            dispositivoId: null,
            estado: 'vigente',
            corrigeA,
            anticipoAplicadoCentavos: anticipoAplicado,
            totalCentavos: total,
            observaciones: null,
          })

          await tx.insert(comprobanteItem).values(
            prepared.map((item) => ({
              id: item.itemId,
              comprobanteId: id,
              materialId: item.mat.id,
              nombreMaterial: item.mat.nombre,
              unidad: item.mat.unidad,
              precioCentavos: item.input.precioCentavos,
              cantidad: item.cantidad,
              subtotalCentavos: item.subtotalCentavos,
              orden: item.orden,
            })),
          )

          const pesadas = prepared.flatMap((item) =>
            item.input.pesadas.map((pesada) => ({
              itemId: item.itemId,
              peso: pesada.peso,
              tara: pesada.tara,
            })),
          )
          if (pesadas.length > 0) {
            await tx.insert(comprobanteItemPesada).values(pesadas)
          }

          if (anticipoAplicado > 0) {
            await tx.insert(movimientoAnticipo).values({
              id: randomUUID(),
              proveedorId,
              fecha,
              tipo: 'aplicacion',
              montoCentavos: anticipoAplicado,
              comprobanteId: id,
              nota: null,
              usuarioId: request.user.sub,
              dispositivoId: null,
            })
          }

          if (corrigeA) {
            await tx
              .update(comprobante)
              .set({ reemplazadaPor: id })
              .where(eq(comprobante.id, corrigeA))
          }

          const efectivo = total - anticipoAplicado
          if (efectivo > 0) {
            await tx.insert(comprobantePago).values({
              comprobanteId: id,
              medio: 'efectivo',
              montoCentavos: efectivo,
            })
          }
        })
      } catch (error) {
        if (isUniqueViolation(error)) {
          const [existing] = await db
            .select()
            .from(comprobante)
            .where(eq(comprobante.id, id))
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

      let proveedorId: string | null = null
      let reversoCentavos = 0
      await db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(comprobante)
          .where(eq(comprobante.id, id))
          .limit(1)
          .for('update')
        if (!row) {
          throw new ApiError(404, 'COMPROBANTE_NO_ENCONTRADO', 'No se encontró el comprobante')
        }
        if (row.tipo !== 'compra') {
          throw new ApiError(400, 'TIPO_INVALIDO', 'Solo se pueden anular compras')
        }
        if (row.estado === 'anulada') {
          throw new ApiError(409, 'COMPROBANTE_ANULADO', 'El comprobante ya está anulado')
        }

        const anuladoEn = new Date()
        await tx
          .update(comprobante)
          .set({ estado: 'anulada', motivoAnulacion: motivo, anuladoEn })
          .where(eq(comprobante.id, id))

        if (row.anticipoAplicadoCentavos > 0 && row.proveedorId) {
          reversoCentavos = row.anticipoAplicadoCentavos
          proveedorId = row.proveedorId
          await tx.insert(movimientoAnticipo).values({
            id: randomUUID(),
            proveedorId: row.proveedorId,
            fecha: anuladoEn,
            tipo: 'reverso',
            montoCentavos: reversoCentavos,
            comprobanteId: id,
            nota: `Anulación de la compra ${row.numero}`,
            usuarioId: request.user.sub,
            dispositivoId: null,
          })
        } else {
          proveedorId = row.proveedorId
        }
      })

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
      const fecha = parseFecha(input.fecha)

      let created = true
      try {
        await db.transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(comprobante)
            .where(eq(comprobante.id, id))
            .limit(1)
          if (existing) {
            if (existing.tipo !== 'venta') {
              throw new ApiError(
                409,
                'CONFLICTO',
                'Ya existe un documento con ese identificador',
              )
            }
            created = false
            return
          }

          const materials = await tx.select().from(material)
          const materialById = new Map(materials.map((row) => [row.id, row]))

          const prepared = input.items.map((item, index) => {
            const mat = materialById.get(item.materialId)
            if (!mat) {
              throw new ApiError(404, 'MATERIAL_NO_ENCONTRADO', 'No se encontró el material')
            }
            return {
              input: item,
              mat,
              subtotalCentavos: totalCentavos(item.cantidad, item.precioCentavos),
              orden: index,
            }
          })

          const requestedByMaterial = new Map<string, number>()
          for (const item of prepared) {
            requestedByMaterial.set(
              item.mat.id,
              (requestedByMaterial.get(item.mat.id) ?? 0) + item.input.cantidad,
            )
          }

          const details = await loadComprobantes(tx)
          const sharedComprobantes = details.map(toSharedComprobante)
          const ajustes = await loadAjustes(tx)
          for (const [materialId, requested] of requestedByMaterial) {
            const mat = materialById.get(materialId)
            if (!mat) continue
            const unidad = unidadDe(mat.unidad)
            const stock = stockDeMaterial(sharedComprobantes, materialId, unidad, ajustes)
            if (requested > stock) {
              throw new ApiError(
                409,
                ERROR_CODES.STOCK_INSUFICIENTE,
                `No hay suficiente en bodega: hay ${stock} ${unidad} de ${mat.nombre}`,
              )
            }
          }

          const total = prepared.reduce((acc, item) => acc + item.subtotalCentavos, 0)
          const numero = await consumeNumero(tx, 'venta')

          await tx.insert(comprobante).values({
            id,
            tipo: 'venta',
            origen: 'empresa',
            serie: 'V',
            numero,
            fecha,
            proveedorId: null,
            proveedorNombre: null,
            usuarioId: request.user.sub,
            dispositivoId: null,
            estado: 'vigente',
            anticipoAplicadoCentavos: 0,
            totalCentavos: total,
            observaciones: null,
          })

          await tx.insert(comprobanteItem).values(
            prepared.map((item) => ({
              id: randomUUID(),
              comprobanteId: id,
              materialId: item.mat.id,
              nombreMaterial: item.mat.nombre,
              unidad: item.mat.unidad,
              precioCentavos: item.input.precioCentavos,
              cantidad: item.input.cantidad,
              subtotalCentavos: item.subtotalCentavos,
              orden: item.orden,
            })),
          )

          if (total > 0) {
            await tx.insert(comprobantePago).values({
              comprobanteId: id,
              medio: 'efectivo',
              montoCentavos: total,
            })
          }
        })
      } catch (error) {
        if (isUniqueViolation(error)) {
          const [existing] = await db
            .select()
            .from(comprobante)
            .where(eq(comprobante.id, id))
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
      const fecha = parseFecha(input.fecha)
      const nota =
        input.nota !== undefined && input.nota.trim() !== '' ? input.nota.trim() : null

      let created = true
      let row = await db
        .select()
        .from(ajusteInventario)
        .where(eq(ajusteInventario.id, id))
        .limit(1)
        .then((rows) => rows[0])

      if (!row) {
        try {
          row = await db.transaction(async (tx) => {
            const [existing] = await tx
              .select()
              .from(ajusteInventario)
              .where(eq(ajusteInventario.id, id))
              .limit(1)
            if (existing) {
              created = false
              return existing
            }
            const [mat] = await tx
              .select({ id: material.id })
              .from(material)
              .where(eq(material.id, materialId))
              .limit(1)
            if (!mat) {
              throw new ApiError(404, 'MATERIAL_NO_ENCONTRADO', 'No se encontró el material')
            }
            const [inserted] = await tx
              .insert(ajusteInventario)
              .values({
                id,
                materialId,
                fecha,
                cantidadGramos: input.cantidadGramos,
                tipo: input.tipo,
                nota,
                usuarioId: request.user.sub,
                dispositivoId: null,
              })
              .returning()
            if (!inserted) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
            return inserted
          })
        } catch (error) {
          if (isUniqueViolation(error)) {
            row = await db
              .select()
              .from(ajusteInventario)
              .where(eq(ajusteInventario.id, id))
              .limit(1)
              .then((rows) => rows[0])
            created = false
            if (!row) throw error
          } else {
            throw error
          }
        }
      } else {
        created = false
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
      const fecha = parseFecha(requireString(body, 'fecha', 'La fecha es obligatoria'))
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
      let row = await db
        .select()
        .from(movimientoAnticipo)
        .where(eq(movimientoAnticipo.id, id))
        .limit(1)
        .then((rows) => rows[0])

      if (!row) {
        try {
          row = await db.transaction(async (tx) => {
            const [existing] = await tx
              .select()
              .from(movimientoAnticipo)
              .where(eq(movimientoAnticipo.id, id))
              .limit(1)
            if (existing) {
              created = false
              return existing
            }
            const [prov] = await tx
              .select({ id: proveedor.id })
              .from(proveedor)
              .where(eq(proveedor.id, proveedorId))
              .limit(1)
            if (!prov) {
              throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')
            }
            const [inserted] = await tx
              .insert(movimientoAnticipo)
              .values({
                id,
                proveedorId,
                fecha,
                tipo: 'entrega',
                montoCentavos,
                comprobanteId: null,
                nota,
                usuarioId: request.user.sub,
                dispositivoId: null,
              })
              .returning()
            if (!inserted) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
            return inserted
          })
        } catch (error) {
          if (isUniqueViolation(error)) {
            row = await db
              .select()
              .from(movimientoAnticipo)
              .where(eq(movimientoAnticipo.id, id))
              .limit(1)
              .then((rows) => rows[0])
            created = false
            if (!row) throw error
          } else {
            throw error
          }
        }
      } else {
        created = false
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
