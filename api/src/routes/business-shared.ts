import { asc, eq } from 'drizzle-orm'
import {
  codigoDocumento,
  netoDePesada,
  numeroDocumento,
  saldoAnticipo,
  type Comprobante,
  type MovimientoAjuste,
  type MovimientoAnticipo,
  type Unidad,
} from '@sistema/shared'
import type { Db } from '../db/db.js'
import {
  ajusteInventario,
  comprobante,
  comprobanteItem,
  comprobanteItemPesada,
  material,
  movimientoAnticipo,
  parametro,
  proveedor,
} from '../db/schema.js'
import { ApiError } from '../errors.js'
import { isRecord, isUuid } from '../validation.js'

export type DbClient = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>

export type MaterialRow = typeof material.$inferSelect
export type ProveedorRow = typeof proveedor.$inferSelect
export type ComprobanteRow = typeof comprobante.$inferSelect
export type ComprobanteItemRow = typeof comprobanteItem.$inferSelect
export type ComprobanteItemPesadaRow = typeof comprobanteItemPesada.$inferSelect
export type MovimientoAnticipoRow = typeof movimientoAnticipo.$inferSelect

export interface ComprobanteItemDetail {
  item: ComprobanteItemRow
  pesadas: ComprobanteItemPesadaRow[]
}

export interface ComprobanteDetail {
  row: ComprobanteRow
  items: ComprobanteItemDetail[]
}

export function parseFecha(value: string, field = 'fecha'): Date {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new ApiError(400, 'DATOS_INVALIDOS', `La ${field} no es válida`)
  }
  return date
}

export function requireUuidValue(value: string, message: string): string {
  if (!isUuid(value)) throw new ApiError(400, 'ID_INVALIDO', message)
  return value
}

export function zodErrorToApiError(error: unknown): ApiError {
  const rawIssues =
    isRecord(error) && Array.isArray(error.issues) ? (error.issues as unknown[]) : []
  const issues = rawIssues.filter(isRecord)

  for (const issue of issues) {
    const params = isRecord(issue.params) ? issue.params : null
    const code = params && typeof params.code === 'string' ? params.code : null
    if (code === 'TARA_INVALIDA' || code === 'SIN_PRECIO' || code === 'MOTIVO_REQUERIDO') {
      const message =
        typeof issue.message === 'string' && issue.message !== ''
          ? issue.message
          : code === 'TARA_INVALIDA'
            ? 'Revisar tara'
            : code === 'SIN_PRECIO'
              ? 'Falta el precio del material'
              : 'Debe indicar el motivo'
      return new ApiError(400, code, message)
    }
  }

  const taraIssue = issues.find((issue) => {
    const path = Array.isArray(issue.path) ? issue.path.map(String) : []
    return path.includes('tara') && typeof issue.message === 'string' && issue.message === 'Revisar tara'
  })
  if (taraIssue) return new ApiError(400, 'TARA_INVALIDA', 'Revisar tara')

  return new ApiError(400, 'DATOS_INVALIDOS', 'Los datos enviados no son válidos')
}

/** Maps a missing/zero price to the SIN_PRECIO domain error with the material name. */
export async function throwIfMissingPrice(
  body: unknown,
  exec: DbClient,
): Promise<void> {
  if (!isRecord(body) || !Array.isArray(body.items)) return
  for (const rawItem of body.items) {
    if (!isRecord(rawItem)) continue
    if (rawItem.precioCentavos !== 0) continue
    const materialId = rawItem.materialId
    if (typeof materialId !== 'string' || !isUuid(materialId)) continue
    const [row] = await exec
      .select({ nombre: material.nombre })
      .from(material)
      .where(eq(material.id, materialId))
      .limit(1)
    if (row) {
      throw new ApiError(400, 'SIN_PRECIO', `Falta el precio de ${row.nombre}`)
    }
  }
}

export async function loadComprobantes(exec: DbClient): Promise<ComprobanteDetail[]> {
  const rows = await exec.select().from(comprobante)
  const itemRows = await exec.select().from(comprobanteItem).orderBy(asc(comprobanteItem.orden))
  const pesadaRows = await exec.select().from(comprobanteItemPesada)

  const pesadasByItem = new Map<string, ComprobanteItemPesadaRow[]>()
  for (const pesada of pesadaRows) {
    const list = pesadasByItem.get(pesada.itemId) ?? []
    list.push(pesada)
    pesadasByItem.set(pesada.itemId, list)
  }

  const itemsByComprobante = new Map<string, ComprobanteItemDetail[]>()
  for (const item of itemRows) {
    const list = itemsByComprobante.get(item.comprobanteId) ?? []
    list.push({ item, pesadas: pesadasByItem.get(item.id) ?? [] })
    itemsByComprobante.set(item.comprobanteId, list)
  }

  return rows.map((row) => ({
    row,
    items: itemsByComprobante.get(row.id) ?? [],
  }))
}

export async function loadComprobanteById(
  exec: DbClient,
  id: string,
): Promise<ComprobanteDetail | null> {
  const all = await loadComprobantes(exec)
  return all.find((detail) => detail.row.id === id) ?? null
}

export async function loadAjustes(exec: DbClient): Promise<MovimientoAjuste[]> {
  const rows = await exec
    .select()
    .from(ajusteInventario)
    .orderBy(asc(ajusteInventario.fecha))
  return rows.map((row) => ({
    id: row.id,
    materialId: row.materialId,
    fecha: row.fecha.toISOString(),
    cantidadGramos: row.cantidadGramos,
    ...(row.nota ? { nota: row.nota } : {}),
  }))
}

export async function loadMovimientoAnticipoRows(
  exec: DbClient,
  proveedorId?: string,
): Promise<MovimientoAnticipoRow[]> {
  const rows = proveedorId
    ? await exec
        .select()
        .from(movimientoAnticipo)
        .where(eq(movimientoAnticipo.proveedorId, proveedorId))
        .orderBy(asc(movimientoAnticipo.fecha))
    : await exec
        .select()
        .from(movimientoAnticipo)
        .orderBy(asc(movimientoAnticipo.fecha))
  return rows
}

export function toSharedMovimientos(rows: MovimientoAnticipoRow[]): MovimientoAnticipo[] {
  return rows.map((row) => ({
    id: row.id,
    clienteId: row.proveedorId,
    fecha: row.fecha.toISOString(),
    tipo: row.tipo as MovimientoAnticipo['tipo'],
    montoCentavos: row.montoCentavos,
    ...(row.nota ? { nota: row.nota } : {}),
  }))
}

export async function getSaldoProveedor(
  exec: DbClient,
  proveedorId: string,
): Promise<number> {
  const rows = await loadMovimientoAnticipoRows(exec, proveedorId)
  return saldoAnticipo(toSharedMovimientos(rows), proveedorId)
}

export function toSharedComprobante(detail: ComprobanteDetail): Comprobante {
  const row = detail.row
  const fecha = row.fecha.toISOString()
  const estado = row.estado as 'vigente' | 'anulada'
  if (row.tipo === 'compra') {
    return {
      id: row.id,
      numero: row.numero,
      tipo: 'compra',
      fecha,
      proveedorId: row.proveedorId ?? '',
      proveedorNombre: row.proveedorNombre ?? '',
      estado,
      items: detail.items.map(({ item, pesadas }) => ({
        materialId: item.materialId,
        precioCentavos: item.precioCentavos,
        pesadas: pesadas.map((pesada) => ({
          id: pesada.id,
          peso: pesada.peso,
          tara: pesada.tara,
        })),
      })),
      totalCentavos: row.totalCentavos,
      anticipoAplicadoCentavos: row.anticipoAplicadoCentavos,
      ...(row.motivoAnulacion ? { motivoAnulacion: row.motivoAnulacion } : {}),
      ...(row.anuladoEn ? { anuladoEn: row.anuladoEn.toISOString() } : {}),
      ...(row.origen === 'sucursal' ? { origen: 'sucursal' as const } : {}),
    }
  }
  return {
    id: row.id,
    numero: row.numero,
    tipo: 'venta',
    fecha,
    estado,
    items: detail.items.map(({ item }) => ({
      materialId: item.materialId,
      cantidad: item.cantidad,
      precioCentavos: item.precioCentavos,
    })),
    totalCentavos: row.totalCentavos,
    ...(row.motivoAnulacion ? { motivoAnulacion: row.motivoAnulacion } : {}),
    ...(row.anuladoEn ? { anuladoEn: row.anuladoEn.toISOString() } : {}),
  }
}

export function serializeComprobante(detail: ComprobanteDetail) {
  const row = detail.row
  const isBranchCompra = row.tipo === 'compra' && row.origen === 'sucursal'
  const origenArg = isBranchCompra ? ('sucursal' as const) : undefined
  const tipo = row.tipo as 'compra' | 'venta'
  return {
    id: row.id,
    tipo: row.tipo,
    origen: row.origen,
    serie: row.serie,
    numero: row.numero,
    numeroDocumento: numeroDocumento(tipo, row.numero, origenArg),
    codigo: codigoDocumento({ tipo, numero: row.numero, origen: origenArg }),
    fecha: row.fecha.toISOString(),
    proveedorId: row.proveedorId,
    proveedorNombre: row.proveedorNombre,
    usuarioId: row.usuarioId,
    dispositivoId: row.dispositivoId,
    estado: row.estado,
    motivoAnulacion: row.motivoAnulacion,
    anuladoEn: row.anuladoEn ? row.anuladoEn.toISOString() : null,
    corrigeA: row.corrigeA,
    reemplazadaPor: row.reemplazadaPor,
    anticipoAplicadoCentavos: row.anticipoAplicadoCentavos,
    totalCentavos: row.totalCentavos,
    efectivoCentavos: row.totalCentavos - row.anticipoAplicadoCentavos,
    observaciones: row.observaciones,
    creadoEn: row.creadoEn.toISOString(),
    items: detail.items.map(({ item, pesadas }) => ({
      id: item.id,
      comprobanteId: item.comprobanteId,
      materialId: item.materialId,
      nombreMaterial: item.nombreMaterial,
      unidad: item.unidad,
      precioCentavos: item.precioCentavos,
      cantidad: item.cantidad,
      subtotalCentavos: item.subtotalCentavos,
      orden: item.orden,
      ...(row.tipo === 'compra'
        ? {
            pesadas: pesadas.map((pesada) => ({
              id: pesada.id,
              itemId: pesada.itemId,
              peso: pesada.peso,
              tara: pesada.tara,
              neto: netoDePesada({ id: pesada.id, peso: pesada.peso, tara: pesada.tara }),
            })),
          }
        : {}),
    })),
  }
}

type NumeracionKey = 'compraEmpresa' | 'compraSucursal' | 'venta'

const DEFAULT_NUMERACION: Record<NumeracionKey, number> = {
  compraEmpresa: 1,
  compraSucursal: 1,
  venta: 1,
}

/** Locks the numbering parameter row, returns the next number and advances the counter. */
export async function consumeNumero(exec: DbClient, key: NumeracionKey): Promise<number> {
  const [row] = await exec
    .select()
    .from(parametro)
    .where(eq(parametro.clave, 'numeracion'))
    .for('update')
  const raw = row && isRecord(row.valor) ? row.valor : {}
  const read = (name: NumeracionKey): number => {
    const value = raw[name]
    return typeof value === 'number' && Number.isInteger(value)
      ? value
      : DEFAULT_NUMERACION[name]
  }
  const next: Record<NumeracionKey, number> = {
    compraEmpresa: read('compraEmpresa'),
    compraSucursal: read('compraSucursal'),
    venta: read('venta'),
  }
  const assigned = next[key]
  next[key] = assigned + 1
  if (row) {
    await exec
      .update(parametro)
      .set({ valor: next })
      .where(eq(parametro.clave, 'numeracion'))
  } else {
    await exec.insert(parametro).values({ clave: 'numeracion', valor: next })
  }
  return assigned
}

export function unidadDe(valor: string): Unidad {
  return valor === 'kg' ? 'kg' : 'lb'
}
