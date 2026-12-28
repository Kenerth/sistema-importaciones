import { z } from 'zod'
import {
  ERROR_CODES,
  ajusteInventarioSchema,
  compraSchema,
  ventaSchema,
} from '@sistema/shared'
import { ApiError } from '../errors.js'
import {
  isRecord,
  optionalNonNegativeInteger,
  optionalString,
  requireNonNegativeInteger,
  requireString,
  requireUuid,
  isUuid,
} from '../validation.js'
import {
  parseFecha,
  requireUuidValue,
  throwIfMissingPrice,
  zodErrorToApiError,
} from '../routes/business-shared.js'
import type { DbClient } from '../routes/business-shared.js'
import {
  writeAjuste,
  writeAnularCompra,
  writeAnticipo,
  writeCompra,
  writeMaterial,
  writePrecio,
  writeProveedorUpsert,
  writeVenta,
  type ProveedorWriteInput,
  type WriteContext,
} from './writes.js'

const compraPushSchema = compraSchema.extend({
  numero: z.number().int().positive().optional(),
  serie: z.enum(['C', 'T', 'V']).optional(),
})

const ventaPushSchema = ventaSchema.extend({
  numero: z.number().int().positive().optional(),
  serie: z.enum(['C', 'T', 'V']).optional(),
})

export interface SyncOperationInput {
  entidad: string
  entidadId?: string
  operacion: string
  payload?: unknown
  creadoEn?: string
}

function readOptionalId(payload: Record<string, unknown>, field = 'id'): string | undefined {
  const raw = optionalString(payload, field, 'El identificador no es válido')
  if (raw === undefined || raw === null || raw === '') return undefined
  if (!isUuid(raw)) throw new ApiError(400, 'ID_INVALIDO', 'El identificador no es válido')
  return raw
}

function requireOperationPayload(payload: unknown): Record<string, unknown> {
  if (!isRecord(payload)) {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'La operación de sincronización no tiene payload')
  }
  return payload
}

function assertUpsertOperation(operacion: string): void {
  if (operacion === 'upsert' || operacion === 'create' || operacion === 'insert') return
  throw new ApiError(400, 'OPERACION_INVALIDA', 'La operación de sincronización no es válida')
}

function parseOperationDate(value: unknown, field: string): Date | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiError(400, 'DATOS_INVALIDOS', `La ${field} no es válida`)
  }
  return parseFecha(value.trim(), field)
}

export async function applySyncOperation(
  exec: DbClient,
  op: SyncOperationInput,
  ctx: WriteContext,
): Promise<{ entidadId: string }> {
  const entidad = op.entidad.trim().toLowerCase()
  const operacion = op.operacion.trim().toLowerCase()

  if (entidad === 'material' || entidad === 'materiales') {
    assertUpsertOperation(operacion)
    const payload = requireOperationPayload(op.payload)
    const id = readOptionalId(payload)
    const nombre = requireString(payload, 'nombre', 'Debe indicar el nombre del material')
    const unidad = requireString(payload, 'unidad', 'Debe indicar la unidad del material')
    if (unidad !== 'lb' && unidad !== 'kg') {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'La unidad debe ser "lb" o "kg"')
    }
    const codigo = optionalString(payload, 'codigo', 'El código del material no es válido')
    const precioGeneral =
      optionalNonNegativeInteger(
        payload,
        'precioGeneralCentavos',
        'El precio general debe ser un entero no negativo en centavos',
      ) ??
      optionalNonNegativeInteger(
        payload,
        'precioGeneral',
        'El precio general debe ser un entero no negativo en centavos',
      )
    const { row } = await writeMaterial(
      exec,
      {
        ...(id ? { id } : {}),
        ...(codigo && codigo !== '' ? { codigo } : {}),
        nombre,
        unidad,
        ...(precioGeneral !== undefined ? { precioGeneralCentavos: precioGeneral } : {}),
      },
      ctx,
    )
    return { entidadId: row.id }
  }

  if (entidad === 'proveedor' || entidad === 'proveedores') {
    assertUpsertOperation(operacion)
    const payload = requireOperationPayload(op.payload)
    const input: ProveedorWriteInput = {}
    const id = readOptionalId(payload)
    if (id) input.id = id
    if ('nombre' in payload && payload.nombre !== undefined) {
      input.nombre = requireString(payload, 'nombre', 'Debe indicar el nombre del proveedor')
    }
    if ('telefono' in payload) {
      input.telefono = optionalString(payload, 'telefono', 'El teléfono del proveedor no es válido') ?? null
    }
    if ('notas' in payload) {
      input.notas = optionalString(payload, 'notas', 'Las notas del proveedor no son válidas') ?? null
    }
    if ('activo' in payload && payload.activo !== undefined) {
      if (typeof payload.activo !== 'boolean') {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'El campo activo debe ser booleano')
      }
      input.activo = payload.activo
    }
    const { row } = await writeProveedorUpsert(exec, input, ctx)
    return { entidadId: row.id }
  }

  if (entidad === 'precio' || entidad === 'precios') {
    assertUpsertOperation(operacion)
    const payload = requireOperationPayload(op.payload)
    const id = readOptionalId(payload)
    const clienteId = requireUuid(payload, 'clienteId', 'Debe indicar el cliente del precio')
    const materialId = requireUuid(payload, 'materialId', 'Debe indicar el material del precio')
    const precioCentavos = requireNonNegativeInteger(
      payload,
      'precioCentavos',
      'El precio debe ser un entero no negativo en centavos',
    )
    const rawMotivo = optionalString(payload, 'motivo', 'El motivo del precio no es válido')
    const motivo = rawMotivo && rawMotivo !== '' ? rawMotivo : null
    const vigenteDesde =
      parseOperationDate(payload.vigenteDesde, 'vigencia del precio') ??
      parseOperationDate(op.creadoEn, 'fecha de la operación')
    const { row } = await writePrecio(
      exec,
      {
        ...(id ? { id } : {}),
        clienteId,
        materialId,
        precioCentavos,
        motivo,
        ...(vigenteDesde ? { vigenteDesde } : {}),
      },
      ctx,
    )
    return { entidadId: row.id }
  }

  if (entidad === 'comprobante' || entidad === 'compra' || entidad === 'venta') {
    const payload = requireOperationPayload(op.payload)
    if (operacion === 'anular') {
      const rawId =
        typeof payload.id === 'string' && payload.id.trim() !== ''
          ? payload.id.trim()
          : op.entidadId
      if (!rawId || !isUuid(rawId)) {
        throw new ApiError(400, 'ID_INVALIDO', 'El identificador de la compra no es válido')
      }
      const motivo = typeof payload.motivo === 'string' ? payload.motivo.trim() : ''
      if (motivo === '') {
        throw new ApiError(
          400,
          ERROR_CODES.MOTIVO_REQUERIDO,
          'Debe indicar el motivo de la anulación',
        )
      }
      await writeAnularCompra(exec, rawId, motivo, ctx, { idempotentReplay: true })
      return { entidadId: rawId }
    }

    assertUpsertOperation(operacion)
    const rawTipo = typeof payload.tipo === 'string' ? payload.tipo : undefined
    const items = Array.isArray(payload.items) ? payload.items : []
    const esCompra =
      entidad === 'compra' ||
      rawTipo === 'compra' ||
      payload.proveedorId !== undefined ||
      items.some((item) => isRecord(item) && Array.isArray(item.pesadas))

    if (esCompra) {
      const parsed = compraPushSchema.safeParse(payload)
      if (!parsed.success) {
        const apiError = zodErrorToApiError(parsed.error)
        if (apiError.code === ERROR_CODES.TARA_INVALIDA) throw apiError
        await throwIfMissingPrice(payload, exec)
        throw apiError
      }
      const input = parsed.data
      const id = requireUuidValue(input.id, 'El identificador de la compra no es válido')
      const proveedorId = requireUuidValue(
        input.proveedorId,
        'El identificador del proveedor no es válido',
      )
      await writeCompra(
        exec,
        {
          ...input,
          id,
          proveedorId,
          ...(input.numero !== undefined ? { numero: input.numero } : {}),
          ...(input.serie !== undefined ? { serie: input.serie } : {}),
        },
        ctx,
      )
      return { entidadId: id }
    }

    const parsed = ventaPushSchema.safeParse(payload)
    if (!parsed.success) {
      const apiError = zodErrorToApiError(parsed.error)
      await throwIfMissingPrice(payload, exec)
      throw apiError
    }
    const input = parsed.data
    const id = requireUuidValue(input.id, 'El identificador de la venta no es válido')
    await writeVenta(
      exec,
      {
        ...input,
        id,
        ...(input.numero !== undefined ? { numero: input.numero } : {}),
        ...(input.serie !== undefined ? { serie: input.serie } : {}),
      },
      ctx,
    )
    return { entidadId: id }
  }

  if (entidad === 'ajuste_inventario' || entidad === 'ajuste' || entidad === 'ajustes_inventario') {
    assertUpsertOperation(operacion)
    const payload = requireOperationPayload(op.payload)
    const parsed = ajusteInventarioSchema.safeParse(payload)
    if (!parsed.success) throw zodErrorToApiError(parsed.error)
    const input = parsed.data
    const id = requireUuidValue(input.id, 'El identificador del ajuste no es válido')
    const materialId = requireUuidValue(
      input.materialId,
      'El identificador del material no es válido',
    )
    const { row } = await writeAjuste(exec, { ...input, id, materialId }, ctx)
    return { entidadId: row.id }
  }

  if (entidad === 'movimiento_anticipo' || entidad === 'anticipo' || entidad === 'anticipos') {
    assertUpsertOperation(operacion)
    const payload = requireOperationPayload(op.payload)
    if (payload.tipo !== undefined && payload.tipo !== 'entrega') {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'El tipo de movimiento no es válido')
    }
    const id = requireUuid(payload, 'id', 'El identificador del anticipo no es válido')
    const proveedorId = requireUuid(
      payload,
      'proveedorId',
      'El identificador del proveedor no es válido',
    )
    const fecha = requireString(payload, 'fecha', 'La fecha es obligatoria')
    requireNonNegativeInteger(
      payload,
      'montoCentavos',
      'El monto del anticipo debe ser un entero positivo en centavos',
    )
    const montoCentavos = payload.montoCentavos as number
    if (montoCentavos <= 0) {
      throw new ApiError(
        400,
        'DATOS_INVALIDOS',
        'El monto del anticipo debe ser un entero positivo en centavos',
      )
    }
    const rawNota = optionalString(payload, 'nota', 'La nota del anticipo no es válida')
    const nota = rawNota && rawNota !== '' ? rawNota : null
    const { row } = await writeAnticipo(
      exec,
      { id, proveedorId, fecha, montoCentavos, nota },
      ctx,
    )
    return { entidadId: row.id }
  }

  throw new ApiError(400, 'ENTIDAD_INVALIDA', 'La entidad de sincronización no es válida')
}
