import {
  cantidadDeCompraItem,
  totalCentavos as calcularTotalCentavos,
  type Comprobante,
  type ComprobanteCompra,
  type ComprobanteVenta,
  type CompraItem,
  type Material,
  type MovimientoAjuste,
  type MovimientoAnticipo,
  type MovimientoPrestamo,
  type Pesada,
  type Precio,
  type Proveedor,
  type Unidad,
} from '@sistema/shared'
import type { AppState } from '../data/mock'
import { NUMERACION_INICIAL } from '../data/mock'
import type { SqlDriver, SqlValue } from './driver'
import { uuidv7 } from './ids'
import { DDL_STATEMENTS } from './schema'
import { migrarComprobanteItemDecimal } from './migrations'
import { seedDatabaseIfEmpty } from './seed'

type Row = Record<string, SqlValue>

export type CounterKey = 'compraEmpresa' | 'compraSucursal' | 'venta'

export interface NumberingCounters {
  compraEmpresa: number
  compraSucursal: number
  venta: number
}

export interface OutboxRow {
  op_id: string
  entidad: string
  entidad_id: string
  operacion: string
  payload: Record<string, unknown>
  creado_en: string
  intentos: number
  ultimo_error: string | null
}

export interface PrecioRow {
  id: string
  clienteId: string
  materialId: string
  precioCentavos: number
  vigenteDesde: string
  motivo: string | null
  creadoEn: string
}

export interface AppendPrecioInput {
  id?: string
  clienteId: string
  materialId: string
  precioCentavos: number
  vigenteDesde: string
  motivo?: string | null
}

export type NumberingSerie = 'C' | 'T' | 'V'

export const SIN_NUMEROS_DISPONIBLES = 'Sin números disponibles hasta reconectar'

export class NumberRangeExhaustedError extends Error {
  constructor() {
    super(SIN_NUMEROS_DISPONIBLES)
    this.name = 'NumberRangeExhaustedError'
  }
}

export interface NumberingRangeRow {
  id: string
  serie: NumberingSerie
  dispositivoId: string
  desde: number
  hasta: number
  siguiente: number
  reservadoEn: string
}

export interface DispositivoRow {
  id: string
  nombre: string
  tipo: string
  usuarioId: string | null
  ultimaSync: string | null
}

export interface PullChange {
  seq?: number
  entidad: string
  entidadId?: string
  entidad_id?: string
  operacion: string
  payload?: unknown
  serverTs?: string
}

export interface OutboxResultEntry {
  opId: string
  ok: boolean
  error?: string | null
}

export interface SaveCompraOptions {
  movimientos?: MovimientoAnticipo[]
  numbering?: NumberingCounters
  outbox?: boolean
  numberingRange?: { id: string; siguiente: number }
}

export interface SaveVentaOptions {
  numbering?: NumberingCounters
  outbox?: boolean
  numberingRange?: { id: string; siguiente: number }
}

async function enqueueOperation(
  driver: SqlDriver,
  entrada: {
    entidad: string
    entidad_id: string
    operacion: string
    payload: Record<string, unknown>
    creado_en?: string
  },
): Promise<string> {
  const opId = uuidv7()
  await driver.execute(
    `INSERT INTO outbox (op_id, entidad, entidad_id, operacion, payload, creado_en, intentos, ultimo_error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      opId,
      entrada.entidad,
      entrada.entidad_id,
      entrada.operacion,
      JSON.stringify(entrada.payload),
      entrada.creado_en ?? new Date().toISOString(),
      0,
      null,
    ],
  )
  return opId
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function pick(source: Record<string, unknown>, camel: string, snake?: string): unknown {
  if (camel in source && source[camel] !== undefined) return source[camel]
  if (snake && snake in source && source[snake] !== undefined) return source[snake]
  return undefined
}

function asString(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') return value
  return String(value)
}

function asInt(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback
}

function asNumero(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function asBoolInt(value: unknown, fallback = 0): number {
  if (typeof value === 'boolean') return value ? 1 : 0
  if (value === 1 || value === '1' || value === 'true') return 1
  if (value === 0 || value === '0' || value === 'false') return 0
  return fallback
}

function nonEmptyString(value: unknown): string | null {
  const text = asString(value)
  return text !== null && text.trim() !== '' ? text : null
}

async function readParametro(driver: SqlDriver, clave: string): Promise<string | null> {
  const rows = await driver.query<Row>('SELECT * FROM parametro WHERE clave = ?', [clave])
  return rows.length > 0 ? String(rows[0].valor) : null
}

async function writeParametro(driver: SqlDriver, clave: string, valor: string): Promise<void> {
  const changed = await driver.execute('UPDATE parametro SET valor = ? WHERE clave = ?', [
    valor,
    clave,
  ])
  if (changed === 0) {
    await driver.execute('INSERT INTO parametro (clave, valor) VALUES (?, ?)', [clave, valor])
  }
}

async function writeSyncCursor(driver: SqlDriver, nombre: string, valor: number): Promise<void> {
  const changed = await driver.execute('UPDATE sync_cursor SET valor = ? WHERE nombre = ?', [
    valor,
    nombre,
  ])
  if (changed === 0) {
    await driver.execute('INSERT INTO sync_cursor (nombre, valor) VALUES (?, ?)', [nombre, valor])
  }
}

function mapNumberingRange(row: Row): NumberingRangeRow {
  const serie = String(row.serie)
  return {
    id: String(row.id),
    serie: serie === 'T' || serie === 'V' ? serie : 'C',
    dispositivoId: String(row.dispositivo_id),
    desde: Number(row.desde),
    hasta: Number(row.hasta),
    siguiente: Number(row.siguiente),
    reservadoEn: String(row.reservado_en ?? ''),
  }
}

async function readNumberingRanges(
  driver: SqlDriver,
  serie?: NumberingSerie,
): Promise<NumberingRangeRow[]> {
  const rows = serie
    ? await driver.query<Row>('SELECT * FROM rango_numeracion WHERE serie = ? ORDER BY rowid', [
        serie,
      ])
    : await driver.query<Row>('SELECT * FROM rango_numeracion ORDER BY rowid')
  return rows.map(mapNumberingRange).sort((a, b) => {
    const bySerie = a.serie.localeCompare(b.serie)
    if (bySerie !== 0) return bySerie
    const byNext = a.siguiente - b.siguiente
    return byNext !== 0 ? byNext : a.desde - b.desde
  })
}

function activeNumberingRange(
  ranges: NumberingRangeRow[],
  serie: NumberingSerie,
): NumberingRangeRow | null {
  const active = ranges
    .filter((range) => range.serie === serie && range.siguiente <= range.hasta)
    .sort((a, b) => (a.siguiente !== b.siguiente ? a.siguiente - b.siguiente : a.desde - b.desde))
  return active[0] ?? null
}

async function rowExists(driver: SqlDriver, table: string, id: string): Promise<boolean> {
  const rows = await driver.query<Row>(`SELECT id FROM ${table} WHERE id = ?`, [id])
  return rows.length > 0
}

async function ensureProveedorRef(
  driver: SqlDriver,
  id: string,
  nombre?: string | null,
): Promise<void> {
  if (await rowExists(driver, 'proveedor', id)) return
  const now = new Date().toISOString()
  await driver.execute(
    `INSERT INTO proveedor
      (id, nombre, es_general, es_sucursal, telefono, notas, activo, creado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, nombre && nombre.trim() !== '' ? nombre : `Proveedor ${id.slice(0, 8)}`, 0, 0, null, null, 1, now],
  )
}

async function ensureMaterialRef(
  driver: SqlDriver,
  id: string,
  nombre?: string | null,
  unidad?: string | null,
): Promise<void> {
  if (await rowExists(driver, 'material', id)) return
  const now = new Date().toISOString()
  const codigo = `S${id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 9).toUpperCase() || 'INC'}`
  await driver.execute(
    `INSERT INTO material (id, codigo, nombre, unidad, activo, creado_en)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      codigo,
      nombre && nombre.trim() !== '' ? nombre : `Material ${id.slice(0, 8)}`,
      unidad === 'kg' ? 'kg' : 'lb',
      1,
      now,
    ],
  )
}

async function ensureComprobanteRef(driver: SqlDriver, id: string): Promise<void> {
  if (await rowExists(driver, 'comprobante', id)) return
  const digits = Number.parseInt(id.replace(/[^0-9a-f]/gi, '').slice(0, 8) || '1', 16)
  const placeholder = -(Math.abs(digits) % 2_000_000_000 + 1)
  const now = new Date().toISOString()
  await driver.execute(
    `INSERT INTO comprobante
      (id, tipo, origen, serie, numero, fecha, estado, anticipo_aplicado_centavos, total_centavos, creado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, 'compra', 'empresa', 'C', placeholder, now, 'vigente', 0, 0, now],
  )
}

async function optionalUsuarioId(driver: SqlDriver, raw: unknown): Promise<string | null> {
  const id = nonEmptyString(raw)
  if (!id) return null
  return (await rowExists(driver, 'usuario', id)) ? id : null
}

async function optionalDispositivoId(driver: SqlDriver, raw: unknown): Promise<string | null> {
  const id = nonEmptyString(raw)
  if (!id) return null
  return (await rowExists(driver, 'dispositivo', id)) ? id : null
}

async function ensureComprobanteReferences(
  driver: SqlDriver,
  payload: Record<string, unknown>,
  id: string,
): Promise<{ proveedorId: string | null; proveedorNombre: string | null; corrigeA: string | null; reemplazadaPor: string | null }> {
  const proveedorNombre = nonEmptyString(pick(payload, 'proveedorNombre', 'proveedor_nombre'))
  const rawProveedorId = nonEmptyString(pick(payload, 'proveedorId', 'proveedor_id'))
  if (rawProveedorId) await ensureProveedorRef(driver, rawProveedorId, proveedorNombre)
  const rawCorrige = nonEmptyString(pick(payload, 'corrigeA', 'corrige_a'))
  const corrigeA = rawCorrige && rawCorrige !== id && (await rowExists(driver, 'comprobante', rawCorrige)) ? rawCorrige : null
  const rawReemplazada = nonEmptyString(pick(payload, 'reemplazadaPor', 'reemplazada_por'))
  const reemplazadaPor = rawReemplazada && rawReemplazada !== id && (await rowExists(driver, 'comprobante', rawReemplazada)) ? rawReemplazada : null
  return { proveedorId: rawProveedorId, proveedorNombre, corrigeA, reemplazadaPor }
}

async function upsertComprobante(
  driver: SqlDriver,
  payload: Record<string, unknown>,
  fallbackId: string | null,
): Promise<void> {
  const id = nonEmptyString(pick(payload, 'id')) ?? fallbackId
  if (!id) throw new Error('Cambio de comprobante sin id')
  const refs = await ensureComprobanteReferences(driver, payload, id)
  const tipo = asString(pick(payload, 'tipo')) === 'venta' ? 'venta' : 'compra'
  const origen = asString(pick(payload, 'origen')) === 'sucursal' ? 'sucursal' : 'empresa'
  const serieRaw = asString(pick(payload, 'serie'))
  const serie = serieRaw === 'C' || serieRaw === 'T' || serieRaw === 'V'
    ? serieRaw
    : tipo === 'venta'
      ? 'V'
      : origen === 'sucursal'
        ? 'T'
        : 'C'
  const numero = asInt(pick(payload, 'numero'), 1)
  const fecha = asString(pick(payload, 'fecha')) ?? new Date().toISOString()
  const estado = asString(pick(payload, 'estado')) === 'anulada' ? 'anulada' : 'vigente'
  const motivoAnulacion = nonEmptyString(pick(payload, 'motivoAnulacion', 'motivo_anulacion'))
  const anuladoEn = nonEmptyString(pick(payload, 'anuladoEn', 'anulado_en'))
  const safeEstado = estado === 'anulada' && motivoAnulacion && anuladoEn ? 'anulada' : 'vigente'
  const usuarioId = await optionalUsuarioId(driver, pick(payload, 'usuarioId', 'usuario_id'))
  const dispositivoId = await optionalDispositivoId(driver, pick(payload, 'dispositivoId', 'dispositivo_id'))
  const totalCentavos = asInt(pick(payload, 'totalCentavos', 'total_centavos'), 0)
  const anticipoAplicado = asInt(
    pick(payload, 'anticipoAplicadoCentavos', 'anticipo_aplicado_centavos'),
    0,
  )
  const observaciones = nonEmptyString(pick(payload, 'observaciones'))
  const creadoEn = asString(pick(payload, 'creadoEn', 'creado_en')) ?? new Date().toISOString()

  const existing = await rowExists(driver, 'comprobante', id)
  if (existing) {
    await driver.execute(
      `UPDATE comprobante SET
        tipo = ?, origen = ?, serie = ?, numero = ?, fecha = ?, proveedor_id = ?,
        proveedor_nombre = ?, usuario_id = ?, dispositivo_id = ?, estado = ?,
        motivo_anulacion = ?, anulado_en = ?, corrige_a = ?, reemplazada_por = ?,
        anticipo_aplicado_centavos = ?, total_centavos = ?, observaciones = ?, creado_en = ?
       WHERE id = ?`,
      [
        tipo,
        origen,
        serie,
        numero,
        fecha,
        refs.proveedorId,
        refs.proveedorNombre,
        usuarioId,
        dispositivoId,
        safeEstado,
        safeEstado === 'anulada' ? motivoAnulacion : null,
        safeEstado === 'anulada' ? anuladoEn : null,
        refs.corrigeA,
        refs.reemplazadaPor,
        anticipoAplicado,
        totalCentavos,
        observaciones,
        creadoEn,
        id,
      ],
    )
    const oldItems = await driver.query<Row>(
      'SELECT id FROM comprobante_item WHERE comprobante_id = ?',
      [id],
    )
    for (const item of oldItems) {
      await driver.execute('DELETE FROM comprobante_item_pesada WHERE item_id = ?', [
        String(item.id),
      ])
    }
    await driver.execute('DELETE FROM comprobante_item WHERE comprobante_id = ?', [id])
  } else {
    await driver.execute(
      `INSERT INTO comprobante
        (id, tipo, origen, serie, numero, fecha, proveedor_id, proveedor_nombre,
         usuario_id, dispositivo_id, estado, motivo_anulacion, anulado_en, corrige_a,
         reemplazada_por, anticipo_aplicado_centavos, total_centavos, observaciones, creado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tipo,
        origen,
        serie,
        numero,
        fecha,
        refs.proveedorId,
        refs.proveedorNombre,
        usuarioId,
        dispositivoId,
        safeEstado,
        safeEstado === 'anulada' ? motivoAnulacion : null,
        safeEstado === 'anulada' ? anuladoEn : null,
        refs.corrigeA,
        refs.reemplazadaPor,
        anticipoAplicado,
        totalCentavos,
        observaciones,
        creadoEn,
      ],
    )
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : []
  for (let orden = 0; orden < rawItems.length; orden += 1) {
    const item = asRecord(rawItems[orden])
    const itemId = nonEmptyString(pick(item, 'id')) ?? uuidv7()
    const materialId = nonEmptyString(pick(item, 'materialId', 'material_id')) ?? ''
    if (!materialId) continue
    const nombreMaterial = nonEmptyString(pick(item, 'nombreMaterial', 'nombre_material'))
    const unidad = asString(pick(item, 'unidad'))
    await ensureMaterialRef(driver, materialId, nombreMaterial, unidad)
    const precioCentavos = asInt(pick(item, 'precioCentavos', 'precio_centavos'), 0)
    const cantidad = asNumero(pick(item, 'cantidad'), 0)
    const subtotalCentavos = asInt(
      pick(item, 'subtotalCentavos', 'subtotal_centavos'),
      calcularTotalCentavos(cantidad, precioCentavos),
    )
    const ordenItem = asInt(pick(item, 'orden'), orden)
    await driver.execute(
      `INSERT INTO comprobante_item
        (id, comprobante_id, material_id, nombre_material, unidad, precio_centavos,
         cantidad, subtotal_centavos, orden)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        itemId,
        id,
        materialId,
        nombreMaterial ?? `Material ${materialId.slice(0, 8)}`,
        unidad === 'kg' ? 'kg' : 'lb',
        precioCentavos,
        cantidad,
        subtotalCentavos,
        ordenItem,
      ],
    )
    const rawPesadas = Array.isArray(item.pesadas) ? item.pesadas : []
    for (const rawPesada of rawPesadas) {
      const pesada = asRecord(rawPesada)
      await driver.execute(
        `INSERT INTO comprobante_item_pesada (id, item_id, peso, tara)
         VALUES (?, ?, ?, ?)`,
        [
          nonEmptyString(pick(pesada, 'id')) ?? uuidv7(),
          itemId,
          asNumero(pick(pesada, 'peso'), 0),
          asNumero(pick(pesada, 'tara'), 0),
        ],
      )
    }
  }
}

async function applyPullChange(driver: SqlDriver, cambio: PullChange): Promise<void> {
  const entidad = cambio.entidad.trim().toLowerCase()
  const operacion = cambio.operacion.trim().toLowerCase()
  const rawPayload = typeof cambio.payload === 'string'
    ? (() => { try { return JSON.parse(cambio.payload) as unknown } catch { return {} } })()
    : cambio.payload
  const payload = asRecord(rawPayload)
  const fallbackId = nonEmptyString(cambio.entidadId ?? cambio.entidad_id ?? pick(payload, 'id'))

  const deleteTable = (table: string, id: string) => driver.execute(`DELETE FROM ${table} WHERE id = ?`, [id])

  if (operacion === 'delete') {
    if (!fallbackId) return
    if (entidad === 'comprobante' || entidad === 'compra' || entidad === 'venta') {
      const items = await driver.query<Row>(
        'SELECT id FROM comprobante_item WHERE comprobante_id = ?',
        [fallbackId],
      )
      for (const item of items) {
        await driver.execute('DELETE FROM comprobante_item_pesada WHERE item_id = ?', [String(item.id)])
      }
      await driver.execute('DELETE FROM comprobante_item WHERE comprobante_id = ?', [fallbackId])
      await deleteTable('comprobante', fallbackId)
      return
    }
    const tableByEntity: Record<string, string> = {
      material: 'material',
      materiales: 'material',
      proveedor: 'proveedor',
      proveedores: 'proveedor',
      precio: 'precio',
      precios: 'precio',
      ajuste_inventario: 'ajuste_inventario',
      ajuste: 'ajuste_inventario',
      ajustes_inventario: 'ajuste_inventario',
      movimiento_anticipo: 'movimiento_anticipo',
      anticipo: 'movimiento_anticipo',
      anticipos: 'movimiento_anticipo',
      dispositivo: 'dispositivo',
    }
    const table = tableByEntity[entidad]
    if (table) await deleteTable(table, fallbackId)
    return
  }

  if (entidad === 'material' || entidad === 'materiales') {
    const id = fallbackId
    if (!id) throw new Error('Cambio de material sin id')
    const codigo = nonEmptyString(pick(payload, 'codigo')) ?? `S${id.slice(0, 6).toUpperCase()}`
    const nombre = nonEmptyString(pick(payload, 'nombre')) ?? `Material ${id.slice(0, 8)}`
    const unidad = asString(pick(payload, 'unidad')) === 'kg' ? 'kg' : 'lb'
    const activo = asBoolInt(pick(payload, 'activo'), 1)
    const creadoEn = asString(pick(payload, 'creadoEn', 'creado_en')) ?? new Date().toISOString()
    if (await rowExists(driver, 'material', id)) {
      await driver.execute(
        'UPDATE material SET codigo = ?, nombre = ?, unidad = ?, activo = ?, creado_en = ? WHERE id = ?',
        [codigo, nombre, unidad, activo, creadoEn, id],
      )
    } else {
      await driver.execute(
        'INSERT INTO material (id, codigo, nombre, unidad, activo, creado_en) VALUES (?, ?, ?, ?, ?, ?)',
        [id, codigo, nombre, unidad, activo, creadoEn],
      )
    }
    return
  }

  if (entidad === 'proveedor' || entidad === 'proveedores') {
    const id = fallbackId
    if (!id) throw new Error('Cambio de proveedor sin id')
    const nombre = nonEmptyString(pick(payload, 'nombre')) ?? `Proveedor ${id.slice(0, 8)}`
    const esGeneral = asBoolInt(pick(payload, 'esGeneral', 'es_general'), 0)
    const esSucursal = asBoolInt(pick(payload, 'esSucursal', 'es_sucursal'), 0)
    const telefono = nonEmptyString(pick(payload, 'telefono'))
    const notas = nonEmptyString(pick(payload, 'notas'))
    const activo = asBoolInt(pick(payload, 'activo'), 1)
    const creadoEn = asString(pick(payload, 'creadoEn', 'creado_en')) ?? new Date().toISOString()
    if (await rowExists(driver, 'proveedor', id)) {
      await driver.execute(
        `UPDATE proveedor SET nombre = ?, es_general = ?, es_sucursal = ?, telefono = ?, notas = ?,
         activo = ?, creado_en = ? WHERE id = ?`,
        [nombre, esGeneral, esSucursal, telefono, notas, activo, creadoEn, id],
      )
    } else {
      await driver.execute(
        `INSERT INTO proveedor
          (id, nombre, es_general, es_sucursal, telefono, notas, activo, creado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, nombre, esGeneral, esSucursal, telefono, notas, activo, creadoEn],
      )
    }
    return
  }

  if (entidad === 'precio' || entidad === 'precios') {
    const id = fallbackId
    if (!id) throw new Error('Cambio de precio sin id')
    const clienteId = nonEmptyString(pick(payload, 'clienteId', 'cliente_id'))
    const materialId = nonEmptyString(pick(payload, 'materialId', 'material_id'))
    if (!clienteId || !materialId) throw new Error(`Cambio de precio incompleto: ${id}`)
    await ensureProveedorRef(driver, clienteId)
    await ensureMaterialRef(driver, materialId)
    const precioCentavos = asInt(pick(payload, 'precioCentavos', 'precio_centavos'), 0)
    const vigenteDesde = asString(pick(payload, 'vigenteDesde', 'vigente_desde')) ?? new Date().toISOString()
    const creadoPor = await optionalUsuarioId(driver, pick(payload, 'creadoPor', 'creado_por'))
    const creadoEn = asString(pick(payload, 'creadoEn', 'creado_en')) ?? new Date().toISOString()
    const motivo = nonEmptyString(pick(payload, 'motivo'))
    if (await rowExists(driver, 'precio', id)) {
      await driver.execute(
        `UPDATE precio SET cliente_id = ?, material_id = ?, precio_centavos = ?, vigente_desde = ?,
         creado_por = ?, creado_en = ?, motivo = ? WHERE id = ?`,
        [clienteId, materialId, precioCentavos, vigenteDesde, creadoPor, creadoEn, motivo, id],
      )
    } else {
      await driver.execute(
        `INSERT INTO precio
          (id, cliente_id, material_id, precio_centavos, vigente_desde, creado_por, creado_en, motivo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, clienteId, materialId, precioCentavos, vigenteDesde, creadoPor, creadoEn, motivo],
      )
    }
    return
  }

  if (entidad === 'comprobante' || entidad === 'compra' || entidad === 'venta') {
    await upsertComprobante(driver, payload, fallbackId)
    return
  }

  if (entidad === 'ajuste_inventario' || entidad === 'ajuste' || entidad === 'ajustes_inventario') {
    const id = fallbackId
    if (!id) throw new Error('Cambio de ajuste sin id')
    const materialId = nonEmptyString(pick(payload, 'materialId', 'material_id'))
    if (!materialId) throw new Error(`Cambio de ajuste sin material: ${id}`)
    await ensureMaterialRef(driver, materialId)
    const fecha = asString(pick(payload, 'fecha')) ?? new Date().toISOString()
    const cantidadGramos = asInt(pick(payload, 'cantidadGramos', 'cantidad_gramos'), 0)
    const tipo = nonEmptyString(pick(payload, 'tipo')) ?? 'inicial'
    const nota = nonEmptyString(pick(payload, 'nota'))
    const usuarioId = await optionalUsuarioId(driver, pick(payload, 'usuarioId', 'usuario_id'))
    const dispositivoId = await optionalDispositivoId(driver, pick(payload, 'dispositivoId', 'dispositivo_id'))
    if (await rowExists(driver, 'ajuste_inventario', id)) {
      await driver.execute(
        `UPDATE ajuste_inventario SET material_id = ?, fecha = ?, cantidad_gramos = ?, tipo = ?,
         nota = ?, usuario_id = ?, dispositivo_id = ? WHERE id = ?`,
        [materialId, fecha, cantidadGramos, tipo, nota, usuarioId, dispositivoId, id],
      )
    } else {
      await driver.execute(
        `INSERT INTO ajuste_inventario
          (id, material_id, fecha, cantidad_gramos, tipo, nota, usuario_id, dispositivo_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, materialId, fecha, cantidadGramos, tipo, nota, usuarioId, dispositivoId],
      )
    }
    return
  }

  if (entidad === 'movimiento_anticipo' || entidad === 'anticipo' || entidad === 'anticipos') {
    const id = fallbackId
    if (!id) throw new Error('Cambio de anticipo sin id')
    const proveedorId = nonEmptyString(pick(payload, 'proveedorId', 'proveedor_id'))
    if (!proveedorId) throw new Error(`Cambio de anticipo sin proveedor: ${id}`)
    await ensureProveedorRef(driver, proveedorId)
    const fecha = asString(pick(payload, 'fecha')) ?? new Date().toISOString()
    const tipoRaw = asString(pick(payload, 'tipo'))
    const tipo = tipoRaw === 'aplicacion' || tipoRaw === 'reverso' ? tipoRaw : 'entrega'
    const montoCentavos = asInt(pick(payload, 'montoCentavos', 'monto_centavos'), 0)
    const rawComprobanteId = nonEmptyString(pick(payload, 'comprobanteId', 'comprobante_id'))
    let comprobanteId: string | null = rawComprobanteId
    if (comprobanteId) await ensureComprobanteRef(driver, comprobanteId)
    if (tipo === 'entrega') comprobanteId = null
    const nota = nonEmptyString(pick(payload, 'nota'))
    const usuarioId = await optionalUsuarioId(driver, pick(payload, 'usuarioId', 'usuario_id'))
    const dispositivoId = await optionalDispositivoId(driver, pick(payload, 'dispositivoId', 'dispositivo_id'))
    if (await rowExists(driver, 'movimiento_anticipo', id)) {
      await driver.execute(
        `UPDATE movimiento_anticipo SET proveedor_id = ?, fecha = ?, tipo = ?, monto_centavos = ?,
         comprobante_id = ?, nota = ?, usuario_id = ?, dispositivo_id = ? WHERE id = ?`,
        [proveedorId, fecha, tipo, montoCentavos, comprobanteId, nota, usuarioId, dispositivoId, id],
      )
    } else {
      await driver.execute(
        `INSERT INTO movimiento_anticipo
          (id, proveedor_id, fecha, tipo, monto_centavos, comprobante_id, nota, usuario_id, dispositivo_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, proveedorId, fecha, tipo, montoCentavos, comprobanteId, nota, usuarioId, dispositivoId],
      )
    }
    return
  }

  if (entidad === 'dispositivo') {
    const id = fallbackId
    if (!id) return
    const nombre = nonEmptyString(pick(payload, 'nombre')) ?? `Dispositivo ${id.slice(0, 8)}`
    const tipo = asString(pick(payload, 'tipo')) === 'movil' ? 'movil' : 'escritorio'
    const usuarioId = await optionalUsuarioId(driver, pick(payload, 'usuarioId', 'usuario_id'))
    const ultimaSync = nonEmptyString(pick(payload, 'ultimaSync', 'ultima_sync'))
    if (await rowExists(driver, 'dispositivo', id)) {
      await driver.execute(
        'UPDATE dispositivo SET nombre = ?, tipo = ?, usuario_id = ?, ultima_sync = ? WHERE id = ?',
        [nombre, tipo, usuarioId, ultimaSync, id],
      )
    } else {
      await driver.execute(
        'INSERT INTO dispositivo (id, nombre, tipo, usuario_id, ultima_sync) VALUES (?, ?, ?, ?, ?)',
        [id, nombre, tipo, usuarioId, ultimaSync],
      )
    }
  }
}

async function readNumbering(driver: SqlDriver): Promise<NumberingCounters> {
  const rows = await driver.query<Row>('SELECT * FROM parametro WHERE clave = ?', ['numeracion'])
  if (rows.length === 0) return { ...NUMERACION_INICIAL }
  try {
    const parsed = JSON.parse(String(rows[0].valor)) as Partial<NumberingCounters>
    return {
      compraEmpresa: Math.trunc(Number(parsed.compraEmpresa ?? NUMERACION_INICIAL.compraEmpresa)),
      compraSucursal: Math.trunc(
        Number(parsed.compraSucursal ?? NUMERACION_INICIAL.compraSucursal),
      ),
      venta: Math.trunc(Number(parsed.venta ?? NUMERACION_INICIAL.venta)),
    }
  } catch {
    return { ...NUMERACION_INICIAL }
  }
}

async function writeNumbering(driver: SqlDriver, counters: NumberingCounters): Promise<void> {
  const value = JSON.stringify(counters)
  const changed = await driver.execute('UPDATE parametro SET valor = ? WHERE clave = ?', [
    value,
    'numeracion',
  ])
  if (changed === 0) {
    await driver.execute('INSERT INTO parametro (clave, valor) VALUES (?, ?)', [
      'numeracion',
      value,
    ])
  }
}

async function materialMeta(
  driver: SqlDriver,
  materialId: string,
): Promise<{ nombre: string; unidad: Unidad }> {
  const rows = await driver.query<Row>(
    'SELECT nombre, unidad FROM material WHERE id = ?',
    [materialId],
  )
  if (rows.length === 0) throw new Error(`Material no encontrado: ${materialId}`)
  return {
    nombre: String(rows[0].nombre),
    unidad: String(rows[0].unidad) === 'kg' ? 'kg' : 'lb',
  }
}

async function findComprobanteId(
  driver: SqlDriver,
  criteria: { numero: number; serie?: string; tipo?: string },
): Promise<string | null> {
  const conditions = ['numero = ?']
  const params: SqlValue[] = [criteria.numero]
  if (criteria.serie) {
    conditions.push('serie = ?')
    params.push(criteria.serie)
  }
  if (criteria.tipo) {
    conditions.push('tipo = ?')
    params.push(criteria.tipo)
  }
  const rows = await driver.query<Row>(
    `SELECT id FROM comprobante WHERE ${conditions.join(' AND ')} ORDER BY rowid LIMIT 1`,
    params,
  )
  return rows.length > 0 ? String(rows[0].id) : null
}

async function insertMovimiento(
  driver: SqlDriver,
  movimiento: MovimientoAnticipo,
  comprobanteIdOverride?: string | null,
): Promise<void> {
  let comprobanteId: string | null = null
  if (movimiento.tipo !== 'entrega') {
    comprobanteId = comprobanteIdOverride ?? null
    if (!comprobanteId && movimiento.facturaNumero !== undefined) {
      comprobanteId = await findComprobanteId(driver, { numero: movimiento.facturaNumero })
    }
    if (!comprobanteId) {
      throw new Error('Un movimiento de anticipo aplicado o reverso requiere un comprobante')
    }
  }
  await driver.execute(
    `INSERT INTO movimiento_anticipo
      (id, proveedor_id, fecha, tipo, monto_centavos, comprobante_id, nota, usuario_id, dispositivo_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      movimiento.id,
      movimiento.clienteId,
      movimiento.fecha,
      movimiento.tipo,
      movimiento.montoCentavos,
      comprobanteId,
      movimiento.nota ?? null,
      null,
      null,
    ],
  )
}

async function insertMovimientoPrestamo(
  driver: SqlDriver,
  movimiento: MovimientoPrestamo,
  comprobanteIdOverride?: string | null,
): Promise<void> {
  let comprobanteId: string | null = null
  if (movimiento.tipo !== 'prestamo') {
    comprobanteId =
      comprobanteIdOverride ?? movimiento.comprobanteId ?? null
    if (!comprobanteId && movimiento.facturaNumero !== undefined) {
      comprobanteId = await findComprobanteId(driver, { numero: movimiento.facturaNumero })
    }
    if (!comprobanteId) {
      throw new Error('Un abono o reverso de préstamo requiere una factura')
    }
  }
  await driver.execute(
    `INSERT INTO movimiento_prestamo
      (id, proveedor_id, fecha, tipo, monto_centavos, comprobante_id, nota, usuario_id, dispositivo_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      movimiento.id,
      movimiento.clienteId,
      movimiento.fecha,
      movimiento.tipo,
      movimiento.montoCentavos,
      comprobanteId,
      movimiento.nota ?? null,
      null,
      null,
    ],
  )
}

function compraPayload(doc: ComprobanteCompra): Record<string, unknown> {
  return {
    id: doc.id,
    fecha: doc.fecha,
    proveedorId: doc.proveedorId,
    items: doc.items.map((item) => ({
      materialId: item.materialId,
      precioCentavos: item.precioCentavos,
      pesadas: item.pesadas.map((pesada) => ({ peso: pesada.peso, tara: pesada.tara })),
    })),
    ...(doc.corrigeA !== undefined ? { corrigeA: doc.corrigeA } : {}),
    ...(doc.origen === 'sucursal' ? { origen: 'sucursal' } : {}),
    ...(doc.anticipoAplicadoCentavos !== undefined && doc.anticipoAplicadoCentavos > 0
      ? { anticipoAplicadoCentavos: doc.anticipoAplicadoCentavos }
      : {}),
  }
}

function ventaPayload(doc: ComprobanteVenta): Record<string, unknown> {
  return {
    id: doc.id,
    fecha: doc.fecha,
    items: doc.items.map((item) => ({
      materialId: item.materialId,
      cantidad: item.cantidad,
      precioCentavos: item.precioCentavos,
    })),
  }
}

export class LocalRepository {
  constructor(private readonly driver: SqlDriver) {}

  async migrate(): Promise<void> {
    await this.driver.execute('PRAGMA foreign_keys = ON')
    for (const statement of DDL_STATEMENTS) {
      await this.driver.execute(statement)
    }
    await migrarComprobanteItemDecimal(this.driver)
  }

  async isEmpty(): Promise<boolean> {
    const tables = [
      'sucursal',
      'material',
      'proveedor',
      'precio',
      'comprobante',
      'comprobante_item',
      'comprobante_item_pesada',
      'movimiento_anticipo',
      'movimiento_prestamo',
      'ajuste_inventario',
      'parametro',
      'outbox',
    ]
    for (const table of tables) {
      const rows = await this.driver.query<Row>(`SELECT COUNT(*) AS n FROM ${table}`)
      if (Number(rows[0]?.n ?? 0) > 0) return false
    }
    return true
  }

  async seedIfEmpty(nowIso: string = new Date().toISOString()): Promise<boolean> {
    return seedDatabaseIfEmpty(this.driver, nowIso)
  }

  async getNumbering(): Promise<NumberingCounters> {
    return readNumbering(this.driver)
  }

  async saveNumbering(counters: NumberingCounters): Promise<void> {
    await this.driver.transaction(() => writeNumbering(this.driver, counters))
  }

  async getParametro(clave: string): Promise<string | null> {
    return readParametro(this.driver, clave)
  }

  /** Writes a consistent copy of the whole database using SQLite `VACUUM INTO`. */
  async vacuumInto(destinationPath: string): Promise<void> {
    const escaped = destinationPath.replace(/'/g, "''")
    await this.driver.execute(`VACUUM INTO '${escaped}'`)
  }

  async setParametro(clave: string, valor: string): Promise<void> {
    await writeParametro(this.driver, clave, valor)
  }

  async getSyncCursor(nombre: string): Promise<number | null> {
    const rows = await this.driver.query<Row>('SELECT * FROM sync_cursor WHERE nombre = ?', [nombre])
    return rows.length > 0 ? Number(rows[0].valor) : null
  }

  async setSyncCursor(nombre: string, valor: number): Promise<void> {
    await writeSyncCursor(this.driver, nombre, valor)
  }

  async ensureDispositivo(input: {
    id: string
    nombre?: string
    tipo?: string
    usuarioId?: string | null
    ultimaSync?: string | null
  }): Promise<void> {
    const nombre = input.nombre && input.nombre.trim() !== '' ? input.nombre : `Dispositivo ${input.id.slice(0, 8)}`
    const tipo = input.tipo === 'movil' ? 'movil' : 'escritorio'
    const usuarioId = input.usuarioId ?? null
    const ultimaSync = input.ultimaSync ?? null
    if (await rowExists(this.driver, 'dispositivo', input.id)) {
      await this.driver.execute(
        'UPDATE dispositivo SET nombre = ?, tipo = ?, usuario_id = ?, ultima_sync = ? WHERE id = ?',
        [nombre, tipo, usuarioId, ultimaSync, input.id],
      )
    } else {
      await this.driver.execute(
        'INSERT INTO dispositivo (id, nombre, tipo, usuario_id, ultima_sync) VALUES (?, ?, ?, ?, ?)',
        [input.id, nombre, tipo, usuarioId, ultimaSync],
      )
    }
  }

  async listDispositivos(): Promise<DispositivoRow[]> {
    const rows = await this.driver.query<Row>('SELECT * FROM dispositivo ORDER BY rowid')
    return rows.map((row) => ({
      id: String(row.id),
      nombre: String(row.nombre),
      tipo: String(row.tipo),
      usuarioId:
        row.usuario_id === null || row.usuario_id === undefined ? null : String(row.usuario_id),
      ultimaSync:
        row.ultima_sync === null || row.ultima_sync === undefined ? null : String(row.ultima_sync),
    }))
  }

  async listNumberingRanges(serie?: NumberingSerie): Promise<NumberingRangeRow[]> {
    return readNumberingRanges(this.driver, serie)
  }

  async findActiveNumberingRange(serie: NumberingSerie): Promise<NumberingRangeRow | null> {
    return activeNumberingRange(await readNumberingRanges(this.driver, serie), serie)
  }

  async saveNumberingRange(input: {
    id?: string
    serie: NumberingSerie
    dispositivoId: string
    desde: number
    hasta: number
    siguiente?: number
    reservadoEn?: string
  }): Promise<NumberingRangeRow> {
    const id = input.id ?? uuidv7()
    const siguiente = input.siguiente ?? input.desde
    const reservadoEn = input.reservadoEn ?? new Date().toISOString()
    await this.driver.execute(
      `INSERT INTO rango_numeracion
        (id, serie, dispositivo_id, desde, hasta, siguiente, reservado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, input.serie, input.dispositivoId, input.desde, input.hasta, siguiente, reservadoEn],
    )
    return {
      id,
      serie: input.serie,
      dispositivoId: input.dispositivoId,
      desde: input.desde,
      hasta: input.hasta,
      siguiente,
      reservadoEn,
    }
  }

  async consumeNumberFromRange(serie: NumberingSerie): Promise<number> {
    return this.driver.transaction(async () => {
      const active = activeNumberingRange(await readNumberingRanges(this.driver, serie), serie)
      if (!active) throw new NumberRangeExhaustedError()
      const numero = active.siguiente
      await this.driver.execute('UPDATE rango_numeracion SET siguiente = ? WHERE id = ?', [
        numero + 1,
        active.id,
      ])
      return numero
    })
  }

  async applyOutboxResults(entries: OutboxResultEntry[]): Promise<void> {
    if (entries.length === 0) return
    await this.driver.transaction(async () => {
      for (const entry of entries) {
        const rows = await this.driver.query<Row>('SELECT intentos FROM outbox WHERE op_id = ?', [
          entry.opId,
        ])
        if (rows.length === 0) continue
        if (entry.ok) {
          await this.driver.execute('DELETE FROM outbox WHERE op_id = ?', [entry.opId])
          continue
        }
        const intentos = Number(rows[0].intentos ?? 0) + 1
        await this.driver.execute(
          'UPDATE outbox SET intentos = ?, ultimo_error = ? WHERE op_id = ?',
          [intentos, entry.error && entry.error.trim() !== '' ? entry.error : 'ERROR', entry.opId],
        )
      }
    })
  }

  async applyPullPage(cambios: PullChange[], cursor: number, cursorName = 'cambio'): Promise<void> {
    await this.driver.transaction(async () => {
      for (const cambio of cambios) {
        await applyPullChange(this.driver, cambio)
      }
      await writeSyncCursor(this.driver, cursorName, cursor)
    })
  }

  async listOutbox(): Promise<OutboxRow[]> {
    const rows = await this.driver.query<Row>('SELECT * FROM outbox ORDER BY rowid')
    return rows.map((row) => ({
      op_id: String(row.op_id),
      entidad: String(row.entidad),
      entidad_id: String(row.entidad_id),
      operacion: String(row.operacion),
      payload: JSON.parse(String(row.payload)) as Record<string, unknown>,
      creado_en: String(row.creado_en),
      intentos: Number(row.intentos ?? 0),
      ultimo_error: row.ultimo_error === null || row.ultimo_error === undefined
        ? null
        : String(row.ultimo_error),
    }))
  }

  async appendPrecio(input: AppendPrecioInput): Promise<{ id: string }> {
    const id = input.id ?? uuidv7()
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute(
        `INSERT INTO precio
          (id, cliente_id, material_id, precio_centavos, vigente_desde, creado_por, creado_en, motivo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.clienteId,
          input.materialId,
          input.precioCentavos,
          input.vigenteDesde,
          null,
          now,
          input.motivo ?? null,
        ],
      )
      await enqueueOperation(this.driver, {
        entidad: 'precio',
        entidad_id: id,
        operacion: 'upsert',
        payload: {
          id,
          clienteId: input.clienteId,
          materialId: input.materialId,
          precioCentavos: input.precioCentavos,
          ...(input.motivo ? { motivo: input.motivo } : {}),
        },
        creado_en: now,
      })
    })
    return { id }
  }

  async listPrecios(): Promise<PrecioRow[]> {
    const rows = await this.driver.query<Row>('SELECT * FROM precio ORDER BY rowid')
    return rows.map((row) => ({
      id: String(row.id),
      clienteId: String(row.cliente_id),
      materialId: String(row.material_id),
      precioCentavos: Number(row.precio_centavos),
      vigenteDesde: String(row.vigente_desde),
      motivo: row.motivo === null || row.motivo === undefined ? null : String(row.motivo),
      creadoEn: String(row.creado_en),
    }))
  }

  async createProveedor(proveedor: Proveedor): Promise<void> {
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute(
        `INSERT INTO proveedor
          (id, nombre, es_general, es_sucursal, telefono, notas, activo, creado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          proveedor.id,
          proveedor.nombre,
          proveedor.esGeneral ? 1 : 0,
          proveedor.esSucursal ? 1 : 0,
          proveedor.telefono ?? null,
          proveedor.notas ?? null,
          1,
          now,
        ],
      )
      await enqueueOperation(this.driver, {
        entidad: 'proveedor',
        entidad_id: proveedor.id,
        operacion: 'upsert',
        payload: {
          id: proveedor.id,
          nombre: proveedor.nombre,
          ...(proveedor.telefono ? { telefono: proveedor.telefono } : {}),
          ...(proveedor.notas ? { notas: proveedor.notas } : {}),
        },
        creado_en: now,
      })
    })
  }

  /** Corrige el nombre, teléfono y notas de un cliente (no cambia precios ni facturas). */
  async updateProveedor(proveedor: Proveedor): Promise<void> {
    const nombre = proveedor.nombre.trim()
    if (nombre === '') throw new Error('El nombre del cliente no puede estar vacío')
    const telefono = proveedor.telefono?.trim() ?? ''
    const notas = proveedor.notas?.trim() ?? ''
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      const changed = await this.driver.execute(
        'UPDATE proveedor SET nombre = ?, telefono = ?, notas = ? WHERE id = ?',
        [nombre, telefono === '' ? null : telefono, notas === '' ? null : notas, proveedor.id],
      )
      if (changed === 0) throw new Error(`Proveedor no encontrado: ${proveedor.id}`)
      await enqueueOperation(this.driver, {
        entidad: 'proveedor',
        entidad_id: proveedor.id,
        operacion: 'upsert',
        payload: {
          id: proveedor.id,
          nombre,
          ...(telefono !== '' ? { telefono } : {}),
          ...(notas !== '' ? { notas } : {}),
        },
        creado_en: now,
      })
    })
  }

  async createMaterial(
    material: Material,
    precioGeneralCentavos?: number,
  ): Promise<void> {
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute(
        `INSERT INTO material (id, codigo, nombre, unidad, activo, creado_en)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [material.id, material.codigo, material.nombre, material.unidad, 1, now],
      )
      const precioGeneral = precioGeneralCentavos ?? 0
      const hasPrice = precioGeneral > 0
      if (hasPrice) {
        await this.driver.execute(
          `INSERT INTO precio
            (id, cliente_id, material_id, precio_centavos, vigente_desde, creado_por, creado_en, motivo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv7(),
            'general',
            material.id,
            precioGeneral,
            now,
            null,
            now,
            'Precio inicial',
          ],
        )
      }
      await enqueueOperation(this.driver, {
        entidad: 'material',
        entidad_id: material.id,
        operacion: 'upsert',
        payload: {
          id: material.id,
          codigo: material.codigo,
          nombre: material.nombre,
          unidad: material.unidad,
          ...(hasPrice ? { precioGeneralCentavos: precioGeneral } : {}),
        },
        creado_en: now,
      })
    })
  }

  async saveCompra(doc: ComprobanteCompra, options: SaveCompraOptions = {}): Promise<void> {
    const esSucursal = doc.origen === 'sucursal'
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      const targetId =
        doc.corrigeA !== undefined
          ? await findComprobanteId(this.driver, {
              numero: doc.corrigeA,
              serie: esSucursal ? 'T' : 'C',
              tipo: 'compra',
            })
          : null

      await this.driver.execute(
        `INSERT INTO comprobante
          (id, tipo, origen, serie, numero, fecha, proveedor_id, proveedor_nombre,
           usuario_id, dispositivo_id, estado, motivo_anulacion, anulado_en,
           corrige_a, reemplazada_por, anticipo_aplicado_centavos, total_centavos,
           observaciones, creado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          doc.id,
          'compra',
          esSucursal ? 'sucursal' : 'empresa',
          esSucursal ? 'T' : 'C',
          doc.numero,
          doc.fecha,
          doc.proveedorId,
          doc.proveedorNombre,
          null,
          null,
          doc.estado,
          doc.motivoAnulacion ?? null,
          doc.anuladoEn ?? null,
          targetId,
          null,
          doc.anticipoAplicadoCentavos ?? 0,
          doc.totalCentavos,
          null,
          now,
        ],
      )

      for (let orden = 0; orden < doc.items.length; orden += 1) {
        const item: CompraItem = doc.items[orden]
        const meta = await materialMeta(this.driver, item.materialId)
        const itemId = uuidv7()
        const cantidad = cantidadDeCompraItem(item)
        const subtotal = calcularTotalCentavos(cantidad, item.precioCentavos)
        await this.driver.execute(
          `INSERT INTO comprobante_item
            (id, comprobante_id, material_id, nombre_material, unidad, precio_centavos,
             cantidad, subtotal_centavos, orden)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            itemId,
            doc.id,
            item.materialId,
            meta.nombre,
            meta.unidad,
            item.precioCentavos,
            cantidad,
            subtotal,
            orden,
          ],
        )
        for (const pesada of item.pesadas) {
          await this.driver.execute(
            `INSERT INTO comprobante_item_pesada (id, item_id, peso, tara)
             VALUES (?, ?, ?, ?)`,
            [pesada.id || uuidv7(), itemId, pesada.peso, pesada.tara],
          )
        }
      }

      if (targetId) {
        await this.driver.execute(
          'UPDATE comprobante SET reemplazada_por = ? WHERE id = ?',
          [doc.id, targetId],
        )
      }

      for (const movimiento of options.movimientos ?? []) {
        await insertMovimiento(
          this.driver,
          movimiento,
          movimiento.tipo === 'aplicacion' && movimiento.facturaNumero === doc.numero
            ? doc.id
            : undefined,
        )
      }

      if (options.numbering) {
        await writeNumbering(this.driver, options.numbering)
      }

      if (options.numberingRange) {
        await this.driver.execute('UPDATE rango_numeracion SET siguiente = ? WHERE id = ?', [
          options.numberingRange.siguiente,
          options.numberingRange.id,
        ])
      }

      if (options.outbox !== false) {
        await enqueueOperation(this.driver, {
          entidad: 'comprobante',
          entidad_id: doc.id,
          operacion: 'upsert',
          payload: compraPayload(doc),
          creado_en: now,
        })
      }
    })
  }

  async saveVenta(doc: ComprobanteVenta, options: SaveVentaOptions = {}): Promise<void> {
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute(
        `INSERT INTO comprobante
          (id, tipo, origen, serie, numero, fecha, proveedor_id, proveedor_nombre,
           usuario_id, dispositivo_id, estado, motivo_anulacion, anulado_en,
           corrige_a, reemplazada_por, anticipo_aplicado_centavos, total_centavos,
           observaciones, creado_en)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          doc.id,
          'venta',
          'empresa',
          'V',
          doc.numero,
          doc.fecha,
          null,
          null,
          null,
          null,
          doc.estado,
          doc.motivoAnulacion ?? null,
          doc.anuladoEn ?? null,
          null,
          null,
          0,
          doc.totalCentavos,
          null,
          now,
        ],
      )

      for (let orden = 0; orden < doc.items.length; orden += 1) {
        const item = doc.items[orden]
        const meta = await materialMeta(this.driver, item.materialId)
        const subtotal = calcularTotalCentavos(item.cantidad, item.precioCentavos)
        await this.driver.execute(
          `INSERT INTO comprobante_item
            (id, comprobante_id, material_id, nombre_material, unidad, precio_centavos,
             cantidad, subtotal_centavos, orden)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv7(),
            doc.id,
            item.materialId,
            meta.nombre,
            meta.unidad,
            item.precioCentavos,
            item.cantidad,
            subtotal,
            orden,
          ],
        )
      }

      if (options.numbering) {
        await writeNumbering(this.driver, options.numbering)
      }

      if (options.numberingRange) {
        await this.driver.execute('UPDATE rango_numeracion SET siguiente = ? WHERE id = ?', [
          options.numberingRange.siguiente,
          options.numberingRange.id,
        ])
      }

      if (options.outbox !== false) {
        await enqueueOperation(this.driver, {
          entidad: 'comprobante',
          entidad_id: doc.id,
          operacion: 'upsert',
          payload: ventaPayload(doc),
          creado_en: now,
        })
      }
    })
  }

  async anularComprobante(
    id: string,
    motivo: string,
    anuladoEn: string,
    movimientoReverso?: MovimientoAnticipo,
    movimientosPrestamoReverso?: MovimientoPrestamo[],
  ): Promise<void> {
    await this.driver.transaction(async () => {
      const changed = await this.driver.execute(
        'UPDATE comprobante SET estado = ?, motivo_anulacion = ?, anulado_en = ? WHERE id = ?',
        ['anulada', motivo, anuladoEn, id],
      )
      if (changed === 0) throw new Error(`Comprobante no encontrado: ${id}`)
      if (movimientoReverso) {
        await insertMovimiento(this.driver, movimientoReverso, id)
      }
      for (const reverso of movimientosPrestamoReverso ?? []) {
        await insertMovimientoPrestamo(this.driver, reverso, id)
      }
      await enqueueOperation(this.driver, {
        entidad: 'comprobante',
        entidad_id: id,
        operacion: 'anular',
        payload: { id, motivo },
        creado_en: anuladoEn,
      })
    })
  }

  async saveMovimientoAnticipo(movimiento: MovimientoAnticipo): Promise<void> {
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await insertMovimiento(this.driver, movimiento)
      await enqueueOperation(this.driver, {
        entidad: 'movimiento_anticipo',
        entidad_id: movimiento.id,
        operacion: 'upsert',
        payload: {
          id: movimiento.id,
          proveedorId: movimiento.clienteId,
          montoCentavos: movimiento.montoCentavos,
          fecha: movimiento.fecha,
          ...(movimiento.nota ? { nota: movimiento.nota } : {}),
        },
        creado_en: now,
      })
    })
  }

  private async tipoMovimientoAnticipo(id: string): Promise<string> {
    const rows = await this.driver.query<Row>(
      'SELECT tipo FROM movimiento_anticipo WHERE id = ?',
      [id],
    )
    if (rows.length === 0) {
      throw new Error(`Movimiento de anticipo no encontrado: ${id}`)
    }
    return String(rows[0].tipo)
  }

  /** Edita una entrega de anticipo cargada a mano (las aplicaciones de factura no se tocan). */
  async actualizarMovimientoAnticipo(movimiento: MovimientoAnticipo): Promise<void> {
    const tipo = await this.tipoMovimientoAnticipo(movimiento.id)
    if (tipo !== 'entrega') {
      throw new Error('Solo se puede editar un anticipo cargado a mano')
    }
    if (movimiento.montoCentavos <= 0) {
      throw new Error('El monto del anticipo debe ser mayor que cero')
    }
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute(
        'UPDATE movimiento_anticipo SET fecha = ?, monto_centavos = ?, nota = ? WHERE id = ?',
        [movimiento.fecha, movimiento.montoCentavos, movimiento.nota ?? null, movimiento.id],
      )
      await enqueueOperation(this.driver, {
        entidad: 'movimiento_anticipo',
        entidad_id: movimiento.id,
        operacion: 'upsert',
        payload: {
          id: movimiento.id,
          proveedorId: movimiento.clienteId,
          tipo: 'entrega',
          montoCentavos: movimiento.montoCentavos,
          fecha: movimiento.fecha,
          ...(movimiento.nota ? { nota: movimiento.nota } : {}),
        },
        creado_en: now,
      })
    })
  }

  /** Borra una entrega de anticipo cargada a mano; el saldo se recalcula sin ella. */
  async borrarMovimientoAnticipo(id: string): Promise<void> {
    const tipo = await this.tipoMovimientoAnticipo(id)
    if (tipo !== 'entrega') {
      throw new Error('Solo se puede borrar un anticipo cargado a mano')
    }
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute('DELETE FROM movimiento_anticipo WHERE id = ?', [id])
      await enqueueOperation(this.driver, {
        entidad: 'movimiento_anticipo',
        entidad_id: id,
        operacion: 'delete',
        payload: { id },
        creado_en: now,
      })
    })
  }

  async saveMovimientoPrestamo(movimiento: MovimientoPrestamo): Promise<void> {
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await insertMovimientoPrestamo(this.driver, movimiento)
      await enqueueOperation(this.driver, {
        entidad: 'movimiento_prestamo',
        entidad_id: movimiento.id,
        operacion: 'upsert',
        payload: {
          id: movimiento.id,
          proveedorId: movimiento.clienteId,
          tipo: movimiento.tipo,
          montoCentavos: movimiento.montoCentavos,
          fecha: movimiento.fecha,
          ...(movimiento.comprobanteId ? { comprobanteId: movimiento.comprobanteId } : {}),
          ...(movimiento.nota ? { nota: movimiento.nota } : {}),
        },
        creado_en: now,
      })
    })
  }

  private async tipoMovimientoPrestamo(id: string): Promise<string> {
    const rows = await this.driver.query<Row>(
      'SELECT tipo FROM movimiento_prestamo WHERE id = ?',
      [id],
    )
    if (rows.length === 0) {
      throw new Error(`Movimiento de préstamo no encontrado: ${id}`)
    }
    return String(rows[0].tipo)
  }

  /** Edita un préstamo cargado a mano (los abonos de una factura no se tocan). */
  async actualizarMovimientoPrestamo(movimiento: MovimientoPrestamo): Promise<void> {
    const tipo = await this.tipoMovimientoPrestamo(movimiento.id)
    if (tipo !== 'prestamo') {
      throw new Error('Solo se puede editar un préstamo cargado a mano')
    }
    if (movimiento.montoCentavos <= 0) {
      throw new Error('El monto del préstamo debe ser mayor que cero')
    }
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute(
        'UPDATE movimiento_prestamo SET fecha = ?, monto_centavos = ?, nota = ? WHERE id = ?',
        [movimiento.fecha, movimiento.montoCentavos, movimiento.nota ?? null, movimiento.id],
      )
      await enqueueOperation(this.driver, {
        entidad: 'movimiento_prestamo',
        entidad_id: movimiento.id,
        operacion: 'upsert',
        payload: {
          id: movimiento.id,
          proveedorId: movimiento.clienteId,
          tipo: 'prestamo',
          montoCentavos: movimiento.montoCentavos,
          fecha: movimiento.fecha,
          ...(movimiento.nota ? { nota: movimiento.nota } : {}),
        },
        creado_en: now,
      })
    })
  }

  /** Borra un préstamo cargado a mano; la deuda se recalcula sin él. */
  async borrarMovimientoPrestamo(id: string): Promise<void> {
    const tipo = await this.tipoMovimientoPrestamo(id)
    if (tipo !== 'prestamo') {
      throw new Error('Solo se puede borrar un préstamo cargado a mano')
    }
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute('DELETE FROM movimiento_prestamo WHERE id = ?', [id])
      await enqueueOperation(this.driver, {
        entidad: 'movimiento_prestamo',
        entidad_id: id,
        operacion: 'delete',
        payload: { id },
        creado_en: now,
      })
    })
  }

  async saveAjuste(ajuste: MovimientoAjuste): Promise<void> {
    const now = new Date().toISOString()
    await this.driver.transaction(async () => {
      await this.driver.execute(
        `INSERT INTO ajuste_inventario
          (id, material_id, fecha, cantidad_gramos, tipo, nota, usuario_id, dispositivo_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ajuste.id,
          ajuste.materialId,
          ajuste.fecha,
          ajuste.cantidadGramos,
          'inicial',
          ajuste.nota ?? null,
          null,
          null,
        ],
      )
      await enqueueOperation(this.driver, {
        entidad: 'ajuste_inventario',
        entidad_id: ajuste.id,
        operacion: 'upsert',
        payload: {
          id: ajuste.id,
          materialId: ajuste.materialId,
          cantidadGramos: ajuste.cantidadGramos,
          tipo: 'inicial',
          fecha: ajuste.fecha,
          ...(ajuste.nota ? { nota: ajuste.nota } : {}),
        },
        creado_en: now,
      })
    })
  }

  async loadState(): Promise<AppState> {
    const materialRows = await this.driver.query<Row>(
      'SELECT * FROM material WHERE activo = ? ORDER BY rowid',
      [1],
    )
    const materiales: Material[] = materialRows.map((row) => ({
      id: String(row.id),
      codigo: String(row.codigo),
      nombre: String(row.nombre),
      unidad: String(row.unidad) === 'kg' ? 'kg' : 'lb',
    }))

    const proveedorRows = await this.driver.query<Row>(
      'SELECT * FROM proveedor WHERE activo = ? ORDER BY rowid',
      [1],
    )
    const proveedores: Proveedor[] = proveedorRows.map((row) => {
      const proveedor: Proveedor = {
        id: String(row.id),
        nombre: String(row.nombre),
      }
      if (Number(row.es_general) === 1) proveedor.esGeneral = true
      if (Number(row.es_sucursal) === 1) proveedor.esSucursal = true
      if (row.telefono !== null && row.telefono !== undefined) {
        proveedor.telefono = String(row.telefono)
      }
      if (row.notas !== null && row.notas !== undefined) {
        proveedor.notas = String(row.notas)
      }
      return proveedor
    })

    const precioRows = await this.driver.query<Row>('SELECT * FROM precio ORDER BY rowid')
    const preciosVigentes = new Map<string, Precio>()
    const ordenados = precioRows
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        const byDate = String(a.row.vigente_desde).localeCompare(String(b.row.vigente_desde))
        return byDate !== 0 ? byDate : a.index - b.index
      })
    for (const { row } of ordenados) {
      const clave = `${String(row.cliente_id)}::${String(row.material_id)}`
      preciosVigentes.set(clave, {
        clienteId: String(row.cliente_id),
        materialId: String(row.material_id),
        precioCentavos: Number(row.precio_centavos),
      })
    }
    const precios = Array.from(preciosVigentes.values())

    const comprobanteRows = await this.driver.query<Row>('SELECT * FROM comprobante ORDER BY rowid')
    const idToNumero = new Map<string, number>()
    for (const row of comprobanteRows) {
      idToNumero.set(String(row.id), Number(row.numero))
    }

    const itemRows = await this.driver.query<Row>('SELECT * FROM comprobante_item ORDER BY rowid')
    const itemsByComprobante = new Map<string, Row[]>()
    for (const row of itemRows) {
      const key = String(row.comprobante_id)
      const list = itemsByComprobante.get(key) ?? []
      list.push(row)
      itemsByComprobante.set(key, list)
    }
    for (const list of itemsByComprobante.values()) {
      list.sort((a, b) => {
        const byOrder = Number(a.orden) - Number(b.orden)
        return byOrder
      })
    }

    const pesadaRows = await this.driver.query<Row>(
      'SELECT * FROM comprobante_item_pesada ORDER BY rowid',
    )
    const pesadasByItem = new Map<string, Pesada[]>()
    for (const row of pesadaRows) {
      const key = String(row.item_id)
      const list = pesadasByItem.get(key) ?? []
      list.push({
        id: String(row.id),
        peso: Number(row.peso),
        tara: Number(row.tara),
      })
      pesadasByItem.set(key, list)
    }

    const comprobantes: Comprobante[] = comprobanteRows.map((row) => {
      const id = String(row.id)
      const numero = Number(row.numero)
      const tipo = String(row.tipo)
      const estado = String(row.estado) === 'anulada' ? 'anulada' : 'vigente'
      const fecha = String(row.fecha)
      const totalCentavosValue = Number(row.total_centavos)
      const motivoAnulacion =
        row.motivo_anulacion !== null && row.motivo_anulacion !== undefined
          ? String(row.motivo_anulacion)
          : undefined
      const anuladoEn =
        row.anulado_en !== null && row.anulado_en !== undefined ? String(row.anulado_en) : undefined
      const items = itemsByComprobante.get(id) ?? []

      if (tipo === 'venta') {
        const venta: ComprobanteVenta = {
          id,
          numero,
          tipo: 'venta',
          fecha,
          estado,
          items: items.map((item) => ({
            materialId: String(item.material_id),
            cantidad: Number(item.cantidad),
            precioCentavos: Number(item.precio_centavos),
          })),
          totalCentavos: totalCentavosValue,
          ...(motivoAnulacion !== undefined ? { motivoAnulacion } : {}),
          ...(anuladoEn !== undefined ? { anuladoEn } : {}),
        }
        return venta
      }

      const corrigeA = row.corrige_a === null || row.corrige_a === undefined
        ? undefined
        : idToNumero.get(String(row.corrige_a))
      const reemplazadaPor = row.reemplazada_por === null || row.reemplazada_por === undefined
        ? undefined
        : idToNumero.get(String(row.reemplazada_por))
      const anticipoAplicado = Number(row.anticipo_aplicado_centavos ?? 0)
      const compra: ComprobanteCompra = {
        id,
        numero,
        tipo: 'compra',
        fecha,
        proveedorId: String(row.proveedor_id ?? ''),
        proveedorNombre: String(row.proveedor_nombre ?? ''),
        estado,
        items: items.map((item) => ({
          materialId: String(item.material_id),
          precioCentavos: Number(item.precio_centavos),
          pesadas: pesadasByItem.get(String(item.id)) ?? [],
        })),
        totalCentavos: totalCentavosValue,
        ...(motivoAnulacion !== undefined ? { motivoAnulacion } : {}),
        ...(anuladoEn !== undefined ? { anuladoEn } : {}),
        ...(corrigeA !== undefined ? { corrigeA } : {}),
        ...(reemplazadaPor !== undefined ? { reemplazadaPor } : {}),
        ...(anticipoAplicado > 0 ? { anticipoAplicadoCentavos: anticipoAplicado } : {}),
        ...(String(row.origen) === 'sucursal' ? { origen: 'sucursal' as const } : {}),
      }
      return compra
    })

    const anticipoRows = await this.driver.query<Row>(
      'SELECT * FROM movimiento_anticipo ORDER BY rowid',
    )
    const anticipos: MovimientoAnticipo[] = anticipoRows.map((row) => {
      const tipo = String(row.tipo) as MovimientoAnticipo['tipo']
      const comprobanteId = row.comprobante_id
      const facturaNumero =
        comprobanteId !== null && comprobanteId !== undefined
          ? idToNumero.get(String(comprobanteId))
          : undefined
      return {
        id: String(row.id),
        clienteId: String(row.proveedor_id),
        fecha: String(row.fecha),
        tipo,
        montoCentavos: Number(row.monto_centavos),
        ...(facturaNumero !== undefined ? { facturaNumero } : {}),
        ...(row.nota !== null && row.nota !== undefined ? { nota: String(row.nota) } : {}),
      }
    })

    const prestamoRows = await this.driver.query<Row>(
      'SELECT * FROM movimiento_prestamo ORDER BY rowid',
    )
    const prestamos: MovimientoPrestamo[] = prestamoRows.map((row) => {
      const tipo = String(row.tipo) as MovimientoPrestamo['tipo']
      const comprobanteId = row.comprobante_id
      const facturaNumero =
        comprobanteId !== null && comprobanteId !== undefined
          ? idToNumero.get(String(comprobanteId))
          : undefined
      return {
        id: String(row.id),
        clienteId: String(row.proveedor_id),
        fecha: String(row.fecha),
        tipo,
        montoCentavos: Number(row.monto_centavos),
        ...(comprobanteId !== null && comprobanteId !== undefined
          ? { comprobanteId: String(comprobanteId) }
          : {}),
        ...(facturaNumero !== undefined ? { facturaNumero } : {}),
        ...(row.nota !== null && row.nota !== undefined ? { nota: String(row.nota) } : {}),
      }
    })

    const ajusteRows = await this.driver.query<Row>(
      'SELECT * FROM ajuste_inventario ORDER BY rowid',
    )
    const ajustes: MovimientoAjuste[] = ajusteRows.map((row) => ({
      id: String(row.id),
      materialId: String(row.material_id),
      fecha: String(row.fecha),
      cantidadGramos: Number(row.cantidad_gramos),
      ...(row.nota !== null && row.nota !== undefined ? { nota: String(row.nota) } : {}),
    }))

    const numbering = await readNumbering(this.driver)
    return {
      materiales,
      proveedores,
      precios,
      comprobantes,
      anticipos,
      prestamos,
      ajustes,
      nextCompraNumero: numbering.compraEmpresa,
      nextCompraSucursalNumero: numbering.compraSucursal,
      nextVentaNumero: numbering.venta,
    }
  }
}
