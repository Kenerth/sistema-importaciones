import { randomUUID } from 'node:crypto'
import { and, eq, gte, lte } from 'drizzle-orm'
import {
  ERROR_CODES,
  cantidadDePesadas,
  stockDeMaterial,
  totalCentavos,
  type AjusteInventarioInput,
  type CompraInput,
  type VentaInput,
} from '@sistema/shared'
import {
  ajusteInventario,
  cambio,
  comprobante,
  comprobanteItem,
  comprobanteItemPesada,
  comprobantePago,
  material,
  movimientoAnticipo,
  parametro,
  precio,
  proveedor,
  rangoNumeracion,
} from '../db/schema.js'
import { ApiError } from '../errors.js'
import {
  consumeNumero,
  getSaldoProveedor,
  loadAjustes,
  loadComprobanteById,
  loadComprobantes,
  parseFecha,
  serializeComprobante,
  toSharedComprobante,
  unidadDe,
  type DbClient,
  type MaterialRow,
  type MovimientoAnticipoRow,
  type ProveedorRow,
} from '../routes/business-shared.js'
import { isRecord } from '../validation.js'

export interface WriteContext {
  usuarioId: string | null
  dispositivoId?: string | null
}

export type PrecioRow = typeof precio.$inferSelect
export type AjusteInventarioRow = typeof ajusteInventario.$inferSelect

function jsonPayload(value: unknown): Record<string, unknown> {
  const raw = value === undefined || value === null ? {} : value
  return JSON.parse(JSON.stringify(raw)) as Record<string, unknown>
}

/** Appends a row to the sync change log inside the same transaction as the write. */
export async function recordCambio(
  exec: DbClient,
  input: {
    entidad: string
    entidadId: string
    operacion?: 'upsert' | 'delete'
    payload: unknown
  },
): Promise<void> {
  await exec.insert(cambio).values({
    entidad: input.entidad,
    entidadId: input.entidadId,
    operacion: input.operacion ?? 'upsert',
    payload: jsonPayload(input.payload),
  })
}

export function materialCodeBase(nombre: string): string {
  const normalized = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  return normalized.slice(0, 4) || 'MAT'
}

export interface MaterialWriteInput {
  id?: string
  codigo?: string
  nombre: string
  unidad: 'lb' | 'kg'
  precioGeneralCentavos?: number
}

export async function writeMaterial(
  exec: DbClient,
  input: MaterialWriteInput,
  ctx: WriteContext,
): Promise<{ row: MaterialRow; created: boolean }> {
  if (input.id) {
    const [existing] = await exec
      .select()
      .from(material)
      .where(eq(material.id, input.id))
      .limit(1)
    if (existing) return { row: existing, created: false }
  }

  let codigo = input.codigo && input.codigo !== '' ? input.codigo : materialCodeBase(input.nombre)
  if (!input.codigo) {
    let suffix = 1
    let candidate = codigo
    for (;;) {
      const [taken] = await exec
        .select({ id: material.id })
        .from(material)
        .where(eq(material.codigo, candidate))
        .limit(1)
      if (!taken) {
        codigo = candidate
        break
      }
      suffix += 1
      candidate = `${materialCodeBase(input.nombre)}${suffix}`
    }
  }

  const [row] = await exec
    .insert(material)
    .values({
      ...(input.id ? { id: input.id } : {}),
      codigo,
      nombre: input.nombre,
      unidad: input.unidad,
    })
    .returning()
  if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')

  await recordCambio(exec, {
    entidad: 'material',
    entidadId: row.id,
    payload: row,
  })

  if (input.precioGeneralCentavos !== undefined) {
    const [general] = await exec
      .select({ id: proveedor.id })
      .from(proveedor)
      .where(eq(proveedor.esGeneral, true))
      .limit(1)
    if (!general) {
      throw new ApiError(500, 'ERROR_INTERNO', 'No existe el proveedor general')
    }
    const [price] = await exec
      .insert(precio)
      .values({
        clienteId: general.id,
        materialId: row.id,
        precioCentavos: input.precioGeneralCentavos,
        vigenteDesde: new Date(),
        creadoPor: ctx.usuarioId,
        motivo: 'Precio inicial',
      })
      .returning()
    if (price) {
      await recordCambio(exec, {
        entidad: 'precio',
        entidadId: price.id,
        payload: price,
      })
    }
  }

  return { row, created: true }
}

export interface ProveedorWriteInput {
  id?: string
  nombre?: string
  telefono?: string | null
  notas?: string | null
  activo?: boolean
}

export async function writeProveedorCreate(
  exec: DbClient,
  input: { id?: string; nombre: string; telefono?: string | null; notas?: string | null },
  _ctx: WriteContext,
): Promise<{ row: ProveedorRow; created: boolean }> {
  const [row] = await exec
    .insert(proveedor)
    .values({
      ...(input.id ? { id: input.id } : {}),
      nombre: input.nombre,
      telefono: input.telefono ?? null,
      notas: input.notas ?? null,
    })
    .returning()
  if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  await recordCambio(exec, {
    entidad: 'proveedor',
    entidadId: row.id,
    payload: row,
  })
  return { row, created: true }
}

export async function writeProveedorUpdate(
  exec: DbClient,
  id: string,
  changes: Partial<typeof proveedor.$inferInsert>,
  _ctx: WriteContext,
): Promise<{ row: ProveedorRow; changed: boolean }> {
  const [existing] = await exec
    .select()
    .from(proveedor)
    .where(eq(proveedor.id, id))
    .limit(1)
  if (!existing) {
    throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')
  }
  const effective: Partial<typeof proveedor.$inferInsert> = {}
  if (changes.nombre !== undefined) effective.nombre = changes.nombre
  if (changes.telefono !== undefined) effective.telefono = changes.telefono
  if (changes.notas !== undefined) effective.notas = changes.notas
  if (changes.activo !== undefined) effective.activo = changes.activo
  if (Object.keys(effective).length === 0) {
    return { row: existing, changed: false }
  }
  const [row] = await exec
    .update(proveedor)
    .set(effective)
    .where(eq(proveedor.id, id))
    .returning()
  if (!row) throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')

  const same =
    existing.nombre === row.nombre &&
    existing.telefono === row.telefono &&
    existing.notas === row.notas &&
    existing.activo === row.activo
  if (!same) {
    await recordCambio(exec, {
      entidad: 'proveedor',
      entidadId: row.id,
      payload: row,
    })
  }
  return { row, changed: !same }
}

export async function writeProveedorUpsert(
  exec: DbClient,
  input: ProveedorWriteInput,
  ctx: WriteContext,
): Promise<{ row: ProveedorRow; created: boolean }> {
  if (!input.id) {
    if (!input.nombre) {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar el nombre del proveedor')
    }
    return writeProveedorCreate(exec, { ...input, nombre: input.nombre }, ctx)
  }
  const [existing] = await exec
    .select()
    .from(proveedor)
    .where(eq(proveedor.id, input.id))
    .limit(1)
  if (!existing) {
    if (!input.nombre) {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar el nombre del proveedor')
    }
    return writeProveedorCreate(exec, { ...input, nombre: input.nombre }, ctx)
  }
  const changes: Partial<typeof proveedor.$inferInsert> = {}
  if (input.nombre !== undefined) changes.nombre = input.nombre
  if (input.telefono !== undefined) changes.telefono = input.telefono
  if (input.notas !== undefined) changes.notas = input.notas
  if (input.activo !== undefined) changes.activo = input.activo
  const result = await writeProveedorUpdate(exec, existing.id, changes, ctx)
  return { row: result.row, created: false }
}

export interface PrecioWriteInput {
  id?: string
  clienteId: string
  materialId: string
  precioCentavos: number
  motivo?: string | null
  vigenteDesde?: Date
}

export async function writePrecio(
  exec: DbClient,
  input: PrecioWriteInput,
  ctx: WriteContext,
): Promise<{ row: PrecioRow; created: boolean }> {
  if (input.id) {
    const [existing] = await exec
      .select()
      .from(precio)
      .where(eq(precio.id, input.id))
      .limit(1)
    if (existing) return { row: existing, created: false }
  }

  const [cliente] = await exec
    .select({ id: proveedor.id })
    .from(proveedor)
    .where(eq(proveedor.id, input.clienteId))
    .limit(1)
  if (!cliente) {
    throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')
  }

  const [mat] = await exec
    .select({ id: material.id })
    .from(material)
    .where(eq(material.id, input.materialId))
    .limit(1)
  if (!mat) {
    throw new ApiError(404, 'MATERIAL_NO_ENCONTRADO', 'No se encontró el material')
  }

  const motivo = input.motivo && input.motivo !== '' ? input.motivo : null
  const [row] = await exec
    .insert(precio)
    .values({
      ...(input.id ? { id: input.id } : {}),
      clienteId: input.clienteId,
      materialId: input.materialId,
      precioCentavos: input.precioCentavos,
      vigenteDesde: input.vigenteDesde ?? new Date(),
      creadoPor: ctx.usuarioId,
      motivo,
    })
    .returning()
  if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  await recordCambio(exec, {
    entidad: 'precio',
    entidadId: row.id,
    payload: row,
  })
  return { row, created: true }
}

export type CompraWriteInput = CompraInput & {
  numero?: number
  serie?: 'C' | 'T' | 'V'
}

async function advanceNumeroAtLeast(
  exec: DbClient,
  key: 'compraEmpresa' | 'compraSucursal' | 'venta',
  minimum: number,
): Promise<void> {
  const [row] = await exec
    .select()
    .from(parametro)
    .where(eq(parametro.clave, 'numeracion'))
    .for('update')
  const raw = row && isRecord(row.valor) ? row.valor : {}
  const current =
    typeof raw[key] === 'number' && Number.isInteger(raw[key])
      ? (raw[key] as number)
      : 1
  if (current >= minimum) return
  const next: Record<string, unknown> = { ...raw, [key]: minimum }
  if (row) {
    await exec
      .update(parametro)
      .set({ valor: next })
      .where(eq(parametro.clave, 'numeracion'))
  } else {
    await exec.insert(parametro).values({ clave: 'numeracion', valor: next })
  }
}

async function markRangeUsed(
  exec: DbClient,
  serie: string,
  numero: number,
  dispositivoId: string | null,
): Promise<void> {
  if (!dispositivoId) return
  const [range] = await exec
    .select()
    .from(rangoNumeracion)
    .where(
      and(
        eq(rangoNumeracion.serie, serie),
        eq(rangoNumeracion.dispositivoId, dispositivoId),
        lte(rangoNumeracion.desde, numero),
        gte(rangoNumeracion.hasta, numero),
      ),
    )
    .limit(1)
  if (!range) return
  if (range.siguiente < numero + 1) {
    await exec
      .update(rangoNumeracion)
      .set({ siguiente: numero + 1 })
      .where(eq(rangoNumeracion.id, range.id))
  }
}

export async function writeCompra(
  exec: DbClient,
  input: CompraWriteInput,
  ctx: WriteContext,
): Promise<{ created: boolean }> {
  const id = input.id
  const [existing] = await exec
    .select()
    .from(comprobante)
    .where(eq(comprobante.id, id))
    .limit(1)
  if (existing) {
    if (existing.tipo !== 'compra') {
      throw new ApiError(409, 'CONFLICTO', 'Ya existe un documento con ese identificador')
    }
    return { created: false }
  }

  const [prov] = await exec
    .select()
    .from(proveedor)
    .where(eq(proveedor.id, input.proveedorId))
    .limit(1)
  if (!prov) {
    throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')
  }

  const origen = input.origen ?? (prov.esSucursal ? 'sucursal' : 'empresa')
  if (prov.esSucursal && origen !== 'sucursal') {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'La compra de sucursal debe ser a Tipitapa')
  }
  if (!prov.esSucursal && origen === 'sucursal') {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'La compra de sucursal debe ser a Tipitapa')
  }

  const fecha = parseFecha(input.fecha)
  const materials = await exec.select().from(material)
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
    throw new ApiError(400, 'DATOS_INVALIDOS', 'Todavía no hay ninguna pesada cargada')
  }

  const total = prepared.reduce((acc, item) => acc + item.subtotalCentavos, 0)
  let anticipoAplicado = 0
  if (origen === 'sucursal') {
    anticipoAplicado = total
  } else {
    const requested = input.anticipoAplicadoCentavos ?? 0
    if (requested > 0) {
      const saldo = await getSaldoProveedor(exec, input.proveedorId)
      anticipoAplicado = Math.max(0, Math.min(requested, total, saldo))
    }
  }

  const serie = origen === 'sucursal' ? 'T' : 'C'
  const numberingKey = origen === 'sucursal' ? 'compraSucursal' : 'compraEmpresa'
  if (input.serie !== undefined && input.serie !== serie) {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'La serie del comprobante no coincide')
  }
  let numero: number
  if (input.numero !== undefined) {
    if (!Number.isInteger(input.numero) || input.numero <= 0) {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'El número del comprobante no es válido')
    }
    numero = input.numero
    await advanceNumeroAtLeast(exec, numberingKey, numero + 1)
    await markRangeUsed(exec, serie, numero, ctx.dispositivoId ?? null)
  } else {
    numero = await consumeNumero(exec, numberingKey)
  }

  let corrigeA: string | null = null
  let previousId: string | null = null
  if (input.corrigeA !== undefined) {
    const [previous] = await exec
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
      throw new ApiError(404, 'COMPROBANTE_NO_ENCONTRADO', 'No se encontró la factura a corregir')
    }
    corrigeA = previous.id
    previousId = previous.id
  }

  await exec.insert(comprobante).values({
    id,
    tipo: 'compra',
    origen,
    serie,
    numero,
    fecha,
    proveedorId: input.proveedorId,
    proveedorNombre: prov.nombre,
    usuarioId: ctx.usuarioId,
    dispositivoId: ctx.dispositivoId ?? null,
    estado: 'vigente',
    corrigeA,
    anticipoAplicadoCentavos: anticipoAplicado,
    totalCentavos: total,
    observaciones: null,
  })

  await exec.insert(comprobanteItem).values(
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
    await exec.insert(comprobanteItemPesada).values(pesadas)
  }

  if (anticipoAplicado > 0) {
    const [mov] = await exec
      .insert(movimientoAnticipo)
      .values({
        id: randomUUID(),
        proveedorId: input.proveedorId,
        fecha,
        tipo: 'aplicacion',
        montoCentavos: anticipoAplicado,
        comprobanteId: id,
        nota: null,
        usuarioId: ctx.usuarioId,
        dispositivoId: ctx.dispositivoId ?? null,
      })
      .returning()
    if (mov) {
      await recordCambio(exec, {
        entidad: 'movimiento_anticipo',
        entidadId: mov.id,
        payload: mov,
      })
    }
  }

  if (corrigeA) {
    await exec
      .update(comprobante)
      .set({ reemplazadaPor: id })
      .where(eq(comprobante.id, corrigeA))
    const previousDetail = await loadComprobanteById(exec, corrigeA)
    if (previousDetail) {
      await recordCambio(exec, {
        entidad: 'comprobante',
        entidadId: previousId ?? corrigeA,
        payload: serializeComprobante(previousDetail),
      })
    }
  }

  const efectivo = total - anticipoAplicado
  if (efectivo > 0) {
    await exec.insert(comprobantePago).values({
      comprobanteId: id,
      medio: 'efectivo',
      montoCentavos: efectivo,
    })
  }

  const detail = await loadComprobanteById(exec, id)
  if (!detail) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  await recordCambio(exec, {
    entidad: 'comprobante',
    entidadId: id,
    payload: serializeComprobante(detail),
  })

  return { created: true }
}

export async function writeAnularCompra(
  exec: DbClient,
  id: string,
  motivo: string,
  ctx: WriteContext,
  options: { idempotentReplay?: boolean } = {},
): Promise<{ proveedorId: string | null; reversoCentavos: number }> {
  const [row] = await exec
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
    if (options.idempotentReplay && row.motivoAnulacion === motivo) {
      return { proveedorId: row.proveedorId, reversoCentavos: 0 }
    }
    throw new ApiError(409, 'COMPROBANTE_ANULADO', 'El comprobante ya está anulado')
  }

  const anuladoEn = new Date()
  await exec
    .update(comprobante)
    .set({ estado: 'anulada', motivoAnulacion: motivo, anuladoEn })
    .where(eq(comprobante.id, id))

  let proveedorId = row.proveedorId
  let reversoCentavos = 0
  if (row.anticipoAplicadoCentavos > 0 && row.proveedorId) {
    reversoCentavos = row.anticipoAplicadoCentavos
    proveedorId = row.proveedorId
    const [mov] = await exec
      .insert(movimientoAnticipo)
      .values({
        id: randomUUID(),
        proveedorId: row.proveedorId,
        fecha: anuladoEn,
        tipo: 'reverso',
        montoCentavos: reversoCentavos,
        comprobanteId: id,
        nota: `Anulación de la compra ${row.numero}`,
        usuarioId: ctx.usuarioId,
        dispositivoId: ctx.dispositivoId ?? null,
      })
      .returning()
    if (mov) {
      await recordCambio(exec, {
        entidad: 'movimiento_anticipo',
        entidadId: mov.id,
        payload: mov,
      })
    }
  }

  const detail = await loadComprobanteById(exec, id)
  if (!detail) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  await recordCambio(exec, {
    entidad: 'comprobante',
    entidadId: id,
    payload: serializeComprobante(detail),
  })

  return { proveedorId, reversoCentavos }
}

export type VentaWriteInput = VentaInput & {
  numero?: number
  serie?: 'C' | 'T' | 'V'
}

export async function writeVenta(
  exec: DbClient,
  input: VentaWriteInput,
  ctx: WriteContext,
): Promise<{ created: boolean }> {
  const id = input.id
  const [existing] = await exec
    .select()
    .from(comprobante)
    .where(eq(comprobante.id, id))
    .limit(1)
  if (existing) {
    if (existing.tipo !== 'venta') {
      throw new ApiError(409, 'CONFLICTO', 'Ya existe un documento con ese identificador')
    }
    return { created: false }
  }

  const fecha = parseFecha(input.fecha)
  const materials = await exec.select().from(material)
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

  const details = await loadComprobantes(exec)
  const sharedComprobantes = details.map(toSharedComprobante)
  const ajustes = await loadAjustes(exec)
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
  if (input.serie !== undefined && input.serie !== 'V') {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'La serie del comprobante no coincide')
  }
  let numero: number
  if (input.numero !== undefined) {
    if (!Number.isInteger(input.numero) || input.numero <= 0) {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'El número del comprobante no es válido')
    }
    numero = input.numero
    await advanceNumeroAtLeast(exec, 'venta', numero + 1)
    await markRangeUsed(exec, 'V', numero, ctx.dispositivoId ?? null)
  } else {
    numero = await consumeNumero(exec, 'venta')
  }

  await exec.insert(comprobante).values({
    id,
    tipo: 'venta',
    origen: 'empresa',
    serie: 'V',
    numero,
    fecha,
    proveedorId: null,
    proveedorNombre: null,
    usuarioId: ctx.usuarioId,
    dispositivoId: ctx.dispositivoId ?? null,
    estado: 'vigente',
    anticipoAplicadoCentavos: 0,
    totalCentavos: total,
    observaciones: null,
  })

  await exec.insert(comprobanteItem).values(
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
    await exec.insert(comprobantePago).values({
      comprobanteId: id,
      medio: 'efectivo',
      montoCentavos: total,
    })
  }

  const detail = await loadComprobanteById(exec, id)
  if (!detail) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  await recordCambio(exec, {
    entidad: 'comprobante',
    entidadId: id,
    payload: serializeComprobante(detail),
  })
  return { created: true }
}

export async function writeAjuste(
  exec: DbClient,
  input: AjusteInventarioInput,
  ctx: WriteContext,
): Promise<{ row: AjusteInventarioRow; created: boolean }> {
  const [existing] = await exec
    .select()
    .from(ajusteInventario)
    .where(eq(ajusteInventario.id, input.id))
    .limit(1)
  if (existing) return { row: existing, created: false }

  const fecha = parseFecha(input.fecha)
  const nota = input.nota !== undefined && input.nota.trim() !== '' ? input.nota.trim() : null
  const [mat] = await exec
    .select({ id: material.id })
    .from(material)
    .where(eq(material.id, input.materialId))
    .limit(1)
  if (!mat) {
    throw new ApiError(404, 'MATERIAL_NO_ENCONTRADO', 'No se encontró el material')
  }
  const [row] = await exec
    .insert(ajusteInventario)
    .values({
      id: input.id,
      materialId: input.materialId,
      fecha,
      cantidadGramos: input.cantidadGramos,
      tipo: input.tipo,
      nota,
      usuarioId: ctx.usuarioId,
      dispositivoId: ctx.dispositivoId ?? null,
    })
    .returning()
  if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  await recordCambio(exec, {
    entidad: 'ajuste_inventario',
    entidadId: row.id,
    payload: row,
  })
  return { row, created: true }
}

export async function writeAnticipo(
  exec: DbClient,
  input: {
    id: string
    proveedorId: string
    fecha: string
    montoCentavos: number
    nota: string | null
  },
  ctx: WriteContext,
): Promise<{ row: MovimientoAnticipoRow; created: boolean }> {
  const [existing] = await exec
    .select()
    .from(movimientoAnticipo)
    .where(eq(movimientoAnticipo.id, input.id))
    .limit(1)
  if (existing) return { row: existing, created: false }

  const fecha = parseFecha(input.fecha)
  const [prov] = await exec
    .select({ id: proveedor.id })
    .from(proveedor)
    .where(eq(proveedor.id, input.proveedorId))
    .limit(1)
  if (!prov) {
    throw new ApiError(404, 'PROVEEDOR_NO_ENCONTRADO', 'No se encontró el proveedor')
  }
  const [row] = await exec
    .insert(movimientoAnticipo)
    .values({
      id: input.id,
      proveedorId: input.proveedorId,
      fecha,
      tipo: 'entrega',
      montoCentavos: input.montoCentavos,
      comprobanteId: null,
      nota: input.nota,
      usuarioId: ctx.usuarioId,
      dispositivoId: ctx.dispositivoId ?? null,
    })
    .returning()
  if (!row) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  await recordCambio(exec, {
    entidad: 'movimiento_anticipo',
    entidadId: row.id,
    payload: row,
  })
  return { row, created: true }
}

