import { afterEach, describe, expect, it } from 'vitest'
import {
  SUCURSAL_ID,
  type ComprobanteCompra,
  type ComprobanteVenta,
  type MovimientoAnticipo,
  type MovimientoPrestamo,
} from '@sistema/shared'
import { LocalRepository } from './repository'
import { NodeSqliteDriver } from './node-driver'
import { MemorySqlDriver } from './memory-driver'
import { openLocalDatabase } from './index'
import { DDL_STATEMENTS } from './schema'
import { uuidv7 } from './ids'

const FIXED_NOW = '2026-11-15T12:00:00.000Z'
const UUIDV7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const drivers: Array<{ close: () => Promise<void> }> = []

afterEach(async () => {
  while (drivers.length > 0) {
    const driver = drivers.pop()
    await driver?.close()
  }
})

async function openSeeded() {
  const driver = new NodeSqliteDriver(':memory:')
  drivers.push(driver)
  const repo = new LocalRepository(driver)
  await repo.migrate()
  await repo.seedIfEmpty(FIXED_NOW)
  return { driver, repo }
}

function compra(doc: Partial<ComprobanteCompra> = {}): ComprobanteCompra {
  return {
    id: uuidv7(),
    numero: 1,
    tipo: 'compra',
    fecha: '2026-11-15T10:00:00.000Z',
    proveedorId: 'general',
    proveedorNombre: 'Cliente común',
    estado: 'vigente',
    items: [
      {
        materialId: 'm-cobre2',
        precioCentavos: 1100,
        pesadas: [
          { id: uuidv7(), peso: 120, tara: 0 },
          { id: uuidv7(), peso: 85, tara: 6 },
        ],
      },
      {
        materialId: 'm-lata',
        precioCentavos: 210,
        pesadas: [{ id: uuidv7(), peso: 60, tara: 2 }],
      },
    ],
    totalCentavos: 231080,
    ...doc,
  }
}

describe('local SQLite schema and migration', () => {
  it('creates the domain, outbox, cursor and numbering tables and is idempotent', async () => {
    const driver = new NodeSqliteDriver(':memory:')
    drivers.push(driver)
    const repo = new LocalRepository(driver)
    await repo.migrate()
    await repo.migrate()

    const tables = await driver.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    const names = tables.map((row) => row.name)
    for (const expected of [
      'material',
      'proveedor',
      'precio',
      'comprobante',
      'comprobante_item',
      'comprobante_item_pesada',
      'movimiento_anticipo',
      'ajuste_inventario',
      'parametro',
      'rango_numeracion',
      'outbox',
      'sync_cursor',
    ]) {
      expect(names).toContain(expected)
    }

    const columns = await driver.query<{ name: string }>('PRAGMA table_info(comprobante)')
    const columnNames = columns.map((row) => row.name)
    expect(columnNames).toEqual(
      expect.arrayContaining([
        'id',
        'tipo',
        'origen',
        'serie',
        'numero',
        'fecha',
        'proveedor_id',
        'proveedor_nombre',
        'estado',
        'motivo_anulacion',
        'anulado_en',
        'corrige_a',
        'reemplazada_por',
        'anticipo_aplicado_centavos',
        'total_centavos',
        'creado_en',
      ]),
    )
  })
})

describe('seed of spec 02', () => {
  it('seeds an empty database with the 13 materials, both price lists, providers and counters', async () => {
    const { driver, repo } = await openSeeded()
    const state = await repo.loadState()

    expect(state.materiales).toHaveLength(13)
    expect(state.materiales.map((m) => m.nombre)).toEqual([
      'Cobre No. 2',
      'Cobre No. 1',
      'Bronce',
      'Lata',
      'Radiador Latón',
      'Condensador',
      'Acero Inoxidable',
      'Aluminio Mixto',
      'Hierro',
      'Alambre',
      'Batería',
      'Hule',
      'Litografía',
    ])
    expect(state.proveedores).toHaveLength(2)
    expect(state.proveedores.find((p) => p.esGeneral)?.nombre).toBe('Cliente común')
    expect(state.proveedores.find((p) => p.esSucursal)?.nombre).toBe('Tipitapa')
    expect(state.precios).toHaveLength(26)
    expect(await repo.listPrecios()).toHaveLength(26)

    const generalCobre2 = state.precios.find(
      (p) => p.clienteId === 'general' && p.materialId === 'm-cobre2',
    )
    const sucursalCobre2 = state.precios.find(
      (p) => p.clienteId === SUCURSAL_ID && p.materialId === 'm-cobre2',
    )
    expect(generalCobre2?.precioCentavos).toBe(1000)
    expect(sucursalCobre2?.precioCentavos).toBe(850)
    expect(state.nextCompraNumero).toBe(1)
    expect(state.nextCompraSucursalNumero).toBe(1)
    expect(state.nextVentaNumero).toBe(1)

    const inicializado = await driver.query<{ valor: string }>(
      'SELECT valor FROM parametro WHERE clave = ?',
      ['inicializado'],
    )
    expect(JSON.parse(inicializado[0].valor)).toBe(true)
    expect(await repo.listOutbox()).toHaveLength(0)
  })

  it('never touches a database that already has data', async () => {
    const { repo } = await openSeeded()
    await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-cobre2',
      precioCentavos: 1150,
      vigenteDesde: '2026-11-20T00:00:00.000Z',
      motivo: 'Ajuste',
    })

    expect(await repo.seedIfEmpty('2027-01-01T00:00:00.000Z')).toBe(false)
    expect(await repo.listPrecios()).toHaveLength(27)
    const state = await repo.loadState()
    expect(
      state.precios.find((p) => p.clienteId === 'general' && p.materialId === 'm-cobre2')
        ?.precioCentavos,
    ).toBe(1150)
    expect(state.nextCompraNumero).toBe(1)
  })

  it('does not seed a partially populated database either', async () => {
    const driver = new NodeSqliteDriver(':memory:')
    drivers.push(driver)
    const repo = new LocalRepository(driver)
    await repo.migrate()
    await driver.execute(
      'INSERT INTO proveedor (id, nombre, es_general, es_sucursal, activo) VALUES (?, ?, ?, ?, ?)',
      ['p-1', 'Cliente de prueba', 0, 0, 1],
    )
    expect(await repo.seedIfEmpty(FIXED_NOW)).toBe(false)
    const state = await repo.loadState()
    expect(state.proveedores).toHaveLength(1)
    expect(state.materiales).toHaveLength(0)
    expect(await repo.listPrecios()).toHaveLength(0)
  })
})

describe('comprobantes, numbering and outbox', () => {
  it('stores a purchase with pesadas, advances numbering and enqueues one outbox operation', async () => {
    const { driver, repo } = await openSeeded()
    const doc = compra()
    await repo.saveCompra(doc, {
      numbering: { compraEmpresa: 2, compraSucursal: 1, venta: 1 },
    })

    const state = await repo.loadState()
    expect(state.comprobantes).toHaveLength(1)
    expect(state.comprobantes[0]).toEqual(doc)
    expect(state.nextCompraNumero).toBe(2)

    const itemRows = await driver.query<{
      cantidad: number
      subtotal_centavos: number
      precio_centavos: number
    }>('SELECT cantidad, subtotal_centavos, precio_centavos FROM comprobante_item ORDER BY orden')
    expect(itemRows).toEqual([
      { cantidad: 199, subtotal_centavos: 218900, precio_centavos: 1100 },
      { cantidad: 58, subtotal_centavos: 12180, precio_centavos: 210 },
    ])

    const outbox = await repo.listOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0].op_id).toMatch(UUIDV7_RE)
    expect(outbox[0].entidad).toBe('comprobante')
    expect(outbox[0].entidad_id).toBe(doc.id)
    expect(outbox[0].operacion).toBe('upsert')
    expect(outbox[0].payload).toEqual({
      id: doc.id,
      fecha: doc.fecha,
      proveedorId: doc.proveedorId,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [
            { peso: 120, tara: 0 },
            { peso: 85, tara: 6 },
          ],
        },
        {
          materialId: 'm-lata',
          precioCentavos: 210,
          pesadas: [{ peso: 60, tara: 2 }],
        },
      ],
    })
  })

  it('stores pesadas with one decimal and rounds the subtotal to the centavo', async () => {
    const { driver, repo } = await openSeeded()
    const doc = compra({
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1101,
          pesadas: [{ id: uuidv7(), peso: 1.5, tara: 0 }],
        },
        {
          materialId: 'm-lata',
          precioCentavos: 805,
          pesadas: [{ id: uuidv7(), peso: 2.3, tara: 0 }],
        },
      ],
      totalCentavos: 1652 + 1852,
    })
    await repo.saveCompra(doc, {
      numbering: { compraEmpresa: 2, compraSucursal: 1, venta: 1 },
    })

    const state = await repo.loadState()
    expect(state.comprobantes).toEqual([doc])
    const itemRows = await driver.query<{ cantidad: number; subtotal_centavos: number }>(
      'SELECT cantidad, subtotal_centavos FROM comprobante_item',
    )
    expect(itemRows).toEqual([
      { cantidad: 1.5, subtotal_centavos: 1652 },
      { cantidad: 2.3, subtotal_centavos: 1852 },
    ])
    const pesadaRows = await driver.query<{ peso: number; tara: number }>(
      'SELECT peso, tara FROM comprobante_item_pesada',
    )
    expect(pesadaRows).toEqual([
      { peso: 1.5, tara: 0 },
      { peso: 2.3, tara: 0 },
    ])
  })

  it('migrates a previous comprobante_item schema keeping pesadas and receipts', async () => {
    const driver = new NodeSqliteDriver(':memory:')
    drivers.push(driver)
    await driver.execute(`CREATE TABLE comprobante_item (
      id TEXT PRIMARY KEY NOT NULL,
      comprobante_id TEXT NOT NULL REFERENCES comprobante (id),
      material_id TEXT NOT NULL REFERENCES material (id),
      nombre_material TEXT NOT NULL,
      unidad TEXT NOT NULL,
      precio_centavos INTEGER NOT NULL,
      cantidad INTEGER NOT NULL,
      subtotal_centavos INTEGER NOT NULL,
      orden INTEGER NOT NULL DEFAULT 0,
      CONSTRAINT comprobante_item_cantidad_no_negativa CHECK (cantidad >= 0),
      CONSTRAINT comprobante_item_precio_no_negativo CHECK (precio_centavos >= 0),
      CONSTRAINT comprobante_item_subtotal_coherente CHECK (
        subtotal_centavos = cantidad * precio_centavos
      )
    )`)
    for (const statement of DDL_STATEMENTS) await driver.execute(statement)
    const repo = new LocalRepository(driver)
    await repo.seedIfEmpty(FIXED_NOW)
    const original = compra({ id: uuidv7() })
    await repo.saveCompra(original, {
      numbering: { compraEmpresa: 2, compraSucursal: 1, venta: 1 },
    })

    await repo.migrate()

    const decimal = compra({
      id: uuidv7(),
      numero: 2,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1101,
          pesadas: [{ id: uuidv7(), peso: 1.5, tara: 0 }],
        },
      ],
      totalCentavos: 1652,
    })
    await repo.saveCompra(decimal, {
      numbering: { compraEmpresa: 3, compraSucursal: 1, venta: 1 },
    })
    const state = await repo.loadState()
    expect(state.comprobantes).toEqual([original, decimal])
    expect(await driver.query('PRAGMA foreign_key_check')).toEqual([])
  })

  it('rolls back the whole purchase, numbering and outbox when a rule fails', async () => {
    const { driver, repo } = await openSeeded()
    const invalid = compra({
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [{ id: 'bad', peso: 10, tara: 12 }],
        },
      ],
      totalCentavos: 0,
    })

    await expect(
      repo.saveCompra(invalid, {
        numbering: { compraEmpresa: 2, compraSucursal: 1, venta: 1 },
      }),
    ).rejects.toThrow()

    const state = await repo.loadState()
    expect(state.comprobantes).toHaveLength(0)
    expect(state.nextCompraNumero).toBe(1)
    expect(await repo.listOutbox()).toHaveLength(0)
    const rows = await driver.query<{ n: number }>(
      'SELECT COUNT(*) AS n FROM comprobante_item',
    )
    expect(Number(rows[0].n)).toBe(0)
  })

  it('saves a sale with its series, numbering and payload', async () => {
    const { repo } = await openSeeded()
    const sale: ComprobanteVenta = {
      id: uuidv7(),
      numero: 1,
      tipo: 'venta',
      fecha: '2026-11-15T11:00:00.000Z',
      estado: 'vigente',
      items: [{ materialId: 'm-cobre1', cantidad: 30, precioCentavos: 1400 }],
      totalCentavos: 42000,
    }
    await repo.saveVenta(sale, {
      numbering: { compraEmpresa: 1, compraSucursal: 1, venta: 2 },
    })

    const state = await repo.loadState()
    expect(state.comprobantes).toEqual([sale])
    expect(state.nextVentaNumero).toBe(2)
    const outbox = await repo.listOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0].payload).toEqual({
      id: sale.id,
      fecha: sale.fecha,
      items: [{ materialId: 'm-cobre1', cantidad: 30, precioCentavos: 1400 }],
    })
  })

  it('saves a branch purchase with serie T and rejects one without full anticipation', async () => {
    const { repo } = await openSeeded()
    const branch: ComprobanteCompra = {
      id: uuidv7(),
      numero: 1,
      tipo: 'compra',
      origen: 'sucursal',
      fecha: '2026-11-15T09:00:00.000Z',
      proveedorId: SUCURSAL_ID,
      proveedorNombre: 'Tipitapa',
      estado: 'vigente',
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 850,
          pesadas: [
            { id: 's-1', peso: 200, tara: 0 },
            { id: 's-2', peso: 200, tara: 0 },
          ],
        },
        {
          materialId: 'm-lata',
          precioCentavos: 160,
          pesadas: [{ id: 's-3', peso: 110, tara: 10 }],
        },
      ],
      totalCentavos: 356000,
      anticipoAplicadoCentavos: 356000,
    }
    await repo.saveCompra(branch, {
      numbering: { compraEmpresa: 1, compraSucursal: 2, venta: 1 },
    })
    const state = await repo.loadState()
    expect(state.comprobantes[0]).toEqual(branch)
    expect(state.nextCompraSucursalNumero).toBe(2)

    const invalidBranch = compra({
      numero: 2,
      origen: 'sucursal',
      proveedorId: SUCURSAL_ID,
      proveedorNombre: 'Tipitapa',
      totalCentavos: 231080,
      anticipoAplicadoCentavos: 100000,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [{ id: 'bad-branch', peso: 200, tara: 0 }],
        },
      ],
    })
    await expect(repo.saveCompra(invalidBranch)).rejects.toThrow()
    expect(await repo.listOutbox()).toHaveLength(1)
  })

  it('links a correction and the replaced receipt without editing the original', async () => {
    const { repo } = await openSeeded()
    const original = compra({ id: 'compra-original', numero: 1 })
    await repo.saveCompra(original)
    const corrected = compra({ id: 'compra-corrected', numero: 2, corrigeA: 1 })
    await repo.saveCompra(corrected)

    const state = await repo.loadState()
    const savedOriginal = state.comprobantes.find((c) => c.id === original.id)
    const savedCorrected = state.comprobantes.find((c) => c.id === corrected.id)
    expect(savedOriginal?.tipo === 'compra' && savedOriginal.reemplazadaPor).toBe(2)
    expect(savedCorrected?.tipo === 'compra' && savedCorrected.corrigeA).toBe(1)
  })

  it('voids a purchase, records the reversal and rejects a blank reason without side effects', async () => {
    const { repo } = await openSeeded()
    const doc = compra({ anticipoAplicadoCentavos: 150000 })
    const aplicacion: MovimientoAnticipo = {
      id: uuidv7(),
      clienteId: 'general',
      fecha: doc.fecha,
      tipo: 'aplicacion',
      montoCentavos: 150000,
      facturaNumero: 1,
    }
    await repo.saveCompra(doc, { movimientos: [aplicacion] })

    const anuladoEn = '2026-11-15T13:00:00.000Z'
    const reverso: MovimientoAnticipo = {
      id: uuidv7(),
      clienteId: 'general',
      fecha: anuladoEn,
      tipo: 'reverso',
      montoCentavos: 150000,
      facturaNumero: 1,
    }
    await repo.anularComprobante(doc.id, 'Se eligió el proveedor equivocado', anuladoEn, reverso)

    let state = await repo.loadState()
    const voided = state.comprobantes[0]
    expect(voided.estado).toBe('anulada')
    expect(voided.motivoAnulacion).toBe('Se eligió el proveedor equivocado')
    expect(voided.anuladoEn).toBe(anuladoEn)
    expect(state.anticipos).toHaveLength(2)
    expect(state.anticipos.map((m) => m.tipo)).toEqual(['aplicacion', 'reverso'])
    expect(state.anticipos.every((m) => m.facturaNumero === 1)).toBe(true)
    const outbox = await repo.listOutbox()
    expect(outbox).toHaveLength(2)
    expect(outbox[1]).toMatchObject({
      entidad: 'comprobante',
      entidad_id: doc.id,
      operacion: 'anular',
      payload: { id: doc.id, motivo: 'Se eligió el proveedor equivocado' },
    })

    const second = compra({ id: 'compra-dos', numero: 2 })
    await repo.saveCompra(second)
    const outboxBefore = (await repo.listOutbox()).length
    await expect(
      repo.anularComprobante(second.id, '   ', anuladoEn, {
        ...reverso,
        id: uuidv7(),
        facturaNumero: 2,
      }),
    ).rejects.toThrow()
    state = await repo.loadState()
    const stillOpen = state.comprobantes.find((c) => c.id === second.id)
    expect(stillOpen?.estado).toBe('vigente')
    expect(await repo.listOutbox()).toHaveLength(outboxBefore)
    expect((await repo.loadState()).anticipos).toHaveLength(2)
  })
})

describe('price history, counters and sync support', () => {
  it('appends prices without deleting the previous row and enqueues each price', async () => {
    const { repo } = await openSeeded()
    await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-cobre2',
      precioCentavos: 1100,
      vigenteDesde: '2026-11-16T00:00:00.000Z',
      motivo: 'Subió el cobre',
    })
    await repo.appendPrecio({
      clienteId: 'general',
      materialId: 'm-cobre2',
      precioCentavos: 1200,
      vigenteDesde: '2026-11-20T00:00:00.000Z',
    })

    const historial = (await repo.listPrecios()).filter(
      (p) => p.clienteId === 'general' && p.materialId === 'm-cobre2',
    )
    expect(historial.map((p) => p.precioCentavos)).toEqual([1000, 1100, 1200])
    const state = await repo.loadState()
    expect(
      state.precios.find((p) => p.clienteId === 'general' && p.materialId === 'm-cobre2')
        ?.precioCentavos,
    ).toBe(1200)
    const outbox = await repo.listOutbox()
    expect(outbox).toHaveLength(2)
    expect(outbox[0].payload).toMatchObject({
      clienteId: 'general',
      materialId: 'm-cobre2',
      precioCentavos: 1100,
      motivo: 'Subió el cobre',
    })
  })

  it('rejects a negative price without adding history or outbox', async () => {
    const { repo } = await openSeeded()
    await expect(
      repo.appendPrecio({
        clienteId: 'general',
        materialId: 'm-cobre2',
        precioCentavos: -1,
        vigenteDesde: '2026-11-16T00:00:00.000Z',
      }),
    ).rejects.toThrow()
    expect(await repo.listPrecios()).toHaveLength(26)
    expect(await repo.listOutbox()).toHaveLength(0)
  })

  it('persists numbering counters and the sync cursor', async () => {
    const { repo } = await openSeeded()
    expect(await repo.getNumbering()).toEqual({
      compraEmpresa: 1,
      compraSucursal: 1,
      venta: 1,
    })
    await repo.saveNumbering({ compraEmpresa: 9, compraSucursal: 3, venta: 5 })
    expect(await repo.getNumbering()).toEqual({
      compraEmpresa: 9,
      compraSucursal: 3,
      venta: 5,
    })
    const state = await repo.loadState()
    expect(state.nextCompraNumero).toBe(9)
    expect(state.nextCompraSucursalNumero).toBe(3)
    expect(state.nextVentaNumero).toBe(5)

    expect(await repo.getSyncCursor('cambio')).toBeNull()
    await repo.setSyncCursor('cambio', 42)
    await repo.setSyncCursor('cambio', 43)
    expect(await repo.getSyncCursor('cambio')).toBe(43)
  })

  it('writes through providers, materials, anticipations and initial inventory', async () => {
    const { repo } = await openSeeded()
    const proveedorId = uuidv7()
    await repo.createProveedor({ id: proveedorId, nombre: 'Rosa Pérez', telefono: '7888-1204' })
    const materialId = uuidv7()
    await repo.createMaterial(
      { id: materialId, codigo: 'OR', nombre: 'Oro', unidad: 'kg' },
      50000,
    )
    const anticipoId = uuidv7()
    await repo.saveMovimientoAnticipo({
      id: anticipoId,
      clienteId: proveedorId,
      fecha: '2026-11-15T12:30:00.000Z',
      tipo: 'entrega',
      montoCentavos: 250000,
      nota: 'Adelanto',
    })
    const ajusteId = uuidv7()
    await repo.saveAjuste({
      id: ajusteId,
      materialId: 'm-cobre2',
      fecha: '2026-11-15T12:40:00.000Z',
      cantidadGramos: 90265,
      nota: 'Conteo inicial',
    })

    const state = await repo.loadState()
    expect(state.proveedores.find((p) => p.id === proveedorId)?.nombre).toBe('Rosa Pérez')
    expect(state.materiales.find((m) => m.id === materialId)).toMatchObject({
      nombre: 'Oro',
      unidad: 'kg',
    })
    expect(
      state.precios.find((p) => p.clienteId === 'general' && p.materialId === materialId)
        ?.precioCentavos,
    ).toBe(50000)
    expect(state.anticipos.find((a) => a.id === anticipoId)).toMatchObject({
      clienteId: proveedorId,
      tipo: 'entrega',
      montoCentavos: 250000,
    })
    expect(state.ajustes.find((a) => a.id === ajusteId)).toMatchObject({
      materialId: 'm-cobre2',
      cantidadGramos: 90265,
    })
    expect((await repo.listOutbox()).map((op) => op.entidad)).toEqual([
      'proveedor',
      'material',
      'movimiento_anticipo',
      'ajuste_inventario',
    ])
  })
})

describe('edición y borrado de anticipos cargados a mano', () => {
  async function conEntrega() {
    const { repo } = await openSeeded()
    const proveedorId = uuidv7()
    await repo.createProveedor({ id: proveedorId, nombre: 'Rosa Pérez' })
    const id = uuidv7()
    await repo.saveMovimientoAnticipo({
      id,
      clienteId: proveedorId,
      fecha: '2026-11-15T12:00:00.000Z',
      tipo: 'entrega',
      montoCentavos: 250000,
      nota: 'Adelanto',
    })
    return { repo, proveedorId, id }
  }

  it('edita monto, fecha y nota de una entrega manual y encola el upsert', async () => {
    const { repo, proveedorId, id } = await conEntrega()
    await repo.actualizarMovimientoAnticipo({
      id,
      clienteId: proveedorId,
      fecha: '2026-11-16T08:00:00.000Z',
      tipo: 'entrega',
      montoCentavos: 300000,
      nota: 'Corregido',
    })
    const state = await repo.loadState()
    expect(state.anticipos.find((a) => a.id === id)).toMatchObject({
      montoCentavos: 300000,
      fecha: '2026-11-16T08:00:00.000Z',
      nota: 'Corregido',
    })
    const ultima = (await repo.listOutbox()).at(-1)
    expect(ultima).toMatchObject({
      entidad: 'movimiento_anticipo',
      entidad_id: id,
      operacion: 'upsert',
      payload: { montoCentavos: 300000, fecha: '2026-11-16T08:00:00.000Z' },
    })
  })

  it('borra una entrega manual y encola el delete', async () => {
    const { repo, id } = await conEntrega()
    await repo.borrarMovimientoAnticipo(id)
    const state = await repo.loadState()
    expect(state.anticipos.find((a) => a.id === id)).toBeUndefined()
    expect((await repo.listOutbox()).at(-1)).toMatchObject({
      entidad: 'movimiento_anticipo',
      entidad_id: id,
      operacion: 'delete',
    })
  })

  it('rechaza editar o borrar una aplicación hecha desde una factura', async () => {
    const { repo } = await openSeeded()
    const proveedorId = uuidv7()
    await repo.createProveedor({ id: proveedorId, nombre: 'Rosa Pérez' })
    const doc = compra({
      proveedorId,
      proveedorNombre: 'Rosa Pérez',
      anticipoAplicadoCentavos: 100000,
    })
    const aplicacion: MovimientoAnticipo = {
      id: uuidv7(),
      clienteId: proveedorId,
      fecha: '2026-11-15T12:00:00.000Z',
      tipo: 'aplicacion',
      montoCentavos: 100000,
      facturaNumero: 1,
    }
    await repo.saveCompra(doc, {
      movimientos: [aplicacion],
      numbering: { compraEmpresa: 2, compraSucursal: 1, venta: 1 },
    })
    await expect(
      repo.actualizarMovimientoAnticipo({ ...aplicacion, montoCentavos: 50000 }),
    ).rejects.toThrow(/cargado a mano/)
    await expect(repo.borrarMovimientoAnticipo(aplicacion.id)).rejects.toThrow(/cargado a mano/)
    const state = await repo.loadState()
    expect(state.anticipos.find((a) => a.id === aplicacion.id)?.montoCentavos).toBe(100000)
  })
})

describe('préstamos de clientes', () => {
  async function conFactura() {
    const { repo } = await openSeeded()
    const proveedorId = uuidv7()
    await repo.createProveedor({ id: proveedorId, nombre: 'Rosa Pérez' })
    const doc = compra({
      proveedorId,
      proveedorNombre: 'Rosa Pérez',
      numero: 1,
    })
    await repo.saveCompra(doc, {
      numbering: { compraEmpresa: 2, compraSucursal: 1, venta: 1 },
    })
    return { repo, proveedorId, doc }
  }

  it('guarda el préstamo manual y el abono desde una factura', async () => {
    const { repo, proveedorId, doc } = await conFactura()
    const prestamo: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId: proveedorId,
      fecha: '2026-11-15T12:00:00.000Z',
      tipo: 'prestamo',
      montoCentavos: 300000,
      nota: 'Préstamo en efectivo',
    }
    await repo.saveMovimientoPrestamo(prestamo)
    const abono: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId: proveedorId,
      fecha: '2026-11-16T12:00:00.000Z',
      tipo: 'abono',
      montoCentavos: 131080,
      comprobanteId: doc.id,
      facturaNumero: 1,
    }
    await repo.saveMovimientoPrestamo(abono)

    const state = await repo.loadState()
    expect(state.prestamos.find((p) => p.id === prestamo.id)).toMatchObject({
      tipo: 'prestamo',
      montoCentavos: 300000,
      nota: 'Préstamo en efectivo',
    })
    expect(state.prestamos.find((p) => p.id === abono.id)).toMatchObject({
      tipo: 'abono',
      montoCentavos: 131080,
      comprobanteId: doc.id,
      facturaNumero: 1,
    })
    expect(
      (await repo.listOutbox())
        .filter((op) => op.entidad === 'movimiento_prestamo')
        .map((op) => op.operacion),
    ).toEqual(['upsert', 'upsert'])
  })

  it('edita y borra un préstamo manual pero rechaza tocar un abono de factura', async () => {
    const { repo, proveedorId, doc } = await conFactura()
    const prestamo: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId: proveedorId,
      fecha: '2026-11-15T12:00:00.000Z',
      tipo: 'prestamo',
      montoCentavos: 300000,
    }
    await repo.saveMovimientoPrestamo(prestamo)
    const abono: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId: proveedorId,
      fecha: '2026-11-16T12:00:00.000Z',
      tipo: 'abono',
      montoCentavos: 100000,
      comprobanteId: doc.id,
    }
    await repo.saveMovimientoPrestamo(abono)

    await repo.actualizarMovimientoPrestamo({ ...prestamo, montoCentavos: 250000 })
    let state = await repo.loadState()
    expect(state.prestamos.find((p) => p.id === prestamo.id)?.montoCentavos).toBe(250000)

    await expect(
      repo.actualizarMovimientoPrestamo({ ...abono, montoCentavos: 1 }),
    ).rejects.toThrow(/cargado a mano/)
    await expect(repo.borrarMovimientoPrestamo(abono.id)).rejects.toThrow(/cargado a mano/)

    await repo.borrarMovimientoPrestamo(prestamo.id)
    state = await repo.loadState()
    expect(state.prestamos.find((p) => p.id === prestamo.id)).toBeUndefined()
    expect((await repo.listOutbox()).at(-1)).toMatchObject({
      entidad: 'movimiento_prestamo',
      operacion: 'delete',
    })
  })

  it('anular una factura devuelve lo abonado con un reverso de préstamo', async () => {
    const { repo, proveedorId, doc } = await conFactura()
    const abono: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId: proveedorId,
      fecha: '2026-11-16T12:00:00.000Z',
      tipo: 'abono',
      montoCentavos: 100000,
      comprobanteId: doc.id,
      facturaNumero: 1,
    }
    await repo.saveMovimientoPrestamo(abono)
    const reverso: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId: proveedorId,
      fecha: '2026-11-17T12:00:00.000Z',
      tipo: 'reverso',
      montoCentavos: 100000,
      comprobanteId: doc.id,
      facturaNumero: 1,
    }
    await repo.anularComprobante(doc.id, 'Error de carga', '2026-11-17T12:00:00.000Z', undefined, [
      reverso,
    ])
    const state = await repo.loadState()
    expect(state.comprobantes.find((c) => c.id === doc.id)?.estado).toBe('anulada')
    expect(state.prestamos.find((p) => p.id === reverso.id)).toMatchObject({
      tipo: 'reverso',
      montoCentavos: 100000,
      facturaNumero: 1,
    })
  })
})

describe('edición de clientes', () => {
  it('corrige nombre, teléfono y notas de un cliente y encola el upsert', async () => {
    const { repo } = await openSeeded()
    const id = uuidv7()
    await repo.createProveedor({ id, nombre: 'Rosa Peres', telefono: '7888-1204' })
    await repo.updateProveedor({
      id,
      nombre: 'Rosa Pérez',
      telefono: '',
      notas: 'Paga en efectivo',
    })
    const state = await repo.loadState()
    const cliente = state.proveedores.find((p) => p.id === id)
    expect(cliente).toMatchObject({ nombre: 'Rosa Pérez', notas: 'Paga en efectivo' })
    expect(cliente?.telefono).toBeUndefined()
    const ultima = (await repo.listOutbox()).at(-1)
    expect(ultima).toMatchObject({
      entidad: 'proveedor',
      entidad_id: id,
      operacion: 'upsert',
      payload: { nombre: 'Rosa Pérez' },
    })
  })

  it('rechaza un nombre vacío y un cliente inexistente', async () => {
    const { repo } = await openSeeded()
    const id = uuidv7()
    await repo.createProveedor({ id, nombre: 'Rosa Pérez' })
    await expect(repo.updateProveedor({ id, nombre: '   ' })).rejects.toThrow(/nombre/)
    await expect(repo.updateProveedor({ id: uuidv7(), nombre: 'Otra' })).rejects.toThrow(
      /no encontrado/,
    )
  })
})

describe('openLocalDatabase with the browser fallback', () => {
  it('runs migration, seed, hydration and write-through on the in-memory driver', async () => {
    const driver = new MemorySqlDriver()
    drivers.push(driver)
    const repo = await openLocalDatabase({ driver, now: () => FIXED_NOW })
    let state = await repo.loadState()
    expect(state.materiales).toHaveLength(13)
    expect(state.proveedores).toHaveLength(2)
    expect(state.precios).toHaveLength(26)

    const doc = compra()
    await repo.saveCompra(doc, {
      numbering: { compraEmpresa: 2, compraSucursal: 1, venta: 1 },
    })
    state = await repo.loadState()
    expect(state.comprobantes[0]).toEqual(doc)
    expect((await repo.listOutbox())[0].entidad_id).toBe(doc.id)
  })
})
