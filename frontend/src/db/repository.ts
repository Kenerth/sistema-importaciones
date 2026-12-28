import {
  cantidadDeCompraItem,
  totalCentavos,
  type Comprobante,
  type ComprobanteCompra,
  type ComprobanteVenta,
  type CompraItem,
  type Material,
  type MovimientoAjuste,
  type MovimientoAnticipo,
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

export interface SaveCompraOptions {
  movimientos?: MovimientoAnticipo[]
  numbering?: NumberingCounters
  outbox?: boolean
}

export interface SaveVentaOptions {
  numbering?: NumberingCounters
  outbox?: boolean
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

  async getSyncCursor(nombre: string): Promise<number | null> {
    const rows = await this.driver.query<Row>('SELECT * FROM sync_cursor WHERE nombre = ?', [nombre])
    return rows.length > 0 ? Number(rows[0].valor) : null
  }

  async setSyncCursor(nombre: string, valor: number): Promise<void> {
    const changed = await this.driver.execute(
      'UPDATE sync_cursor SET valor = ? WHERE nombre = ?',
      [valor, nombre],
    )
    if (changed === 0) {
      await this.driver.execute('INSERT INTO sync_cursor (nombre, valor) VALUES (?, ?)', [
        nombre,
        valor,
      ])
    }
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
        const subtotal = totalCentavos(cantidad, item.precioCentavos)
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
        const subtotal = totalCentavos(item.cantidad, item.precioCentavos)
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
      ajustes,
      nextCompraNumero: numbering.compraEmpresa,
      nextCompraSucursalNumero: numbering.compraSucursal,
      nextVentaNumero: numbering.venta,
    }
  }
}
