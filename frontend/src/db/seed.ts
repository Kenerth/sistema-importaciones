import type { SqlDriver } from './driver'
import { crearSemillaSpec02 } from '../data/mock'

const DOMAIN_TABLES = [
  'sucursal',
  'material',
  'proveedor',
  'precio',
  'comprobante',
  'movimiento_anticipo',
  'ajuste_inventario',
  'parametro',
  'outbox',
] as const

async function databaseHasRows(driver: SqlDriver): Promise<boolean> {
  for (const table of DOMAIN_TABLES) {
    const rows = await driver.query<Record<string, number | string>>(
      `SELECT COUNT(*) AS n FROM ${table}`,
    )
    if (Number(rows[0]?.n ?? 0) > 0) return true
  }
  return false
}

/**
 * Seeds the spec 02 initial data only when every domain table is empty. An already
 * populated database is left untouched (including its numbering counters and prices).
 */
export async function seedDatabaseIfEmpty(
  driver: SqlDriver,
  nowIso: string = new Date().toISOString(),
): Promise<boolean> {
  if (await databaseHasRows(driver)) return false
  const seed = crearSemillaSpec02()

  await driver.transaction(async () => {
    await driver.execute(
      'INSERT INTO sucursal (id, nombre, direccion, telefono, activo) VALUES (?, ?, ?, ?, ?)',
      [seed.sucursalCasaCentral.id, seed.sucursalCasaCentral.nombre, null, null, 1],
    )

    for (const material of seed.materiales) {
      await driver.execute(
        `INSERT INTO material (id, codigo, nombre, unidad, activo, creado_en)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [material.id, material.codigo, material.nombre, material.unidad, 1, nowIso],
      )
    }

    for (const proveedor of seed.proveedores) {
      await driver.execute(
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
          nowIso,
        ],
      )
    }

    for (const precio of seed.precios) {
      await driver.execute(
        `INSERT INTO precio
          (id, cliente_id, material_id, precio_centavos, vigente_desde, creado_por, creado_en, motivo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `seed-${precio.clienteId}-${precio.materialId}`,
          precio.clienteId,
          precio.materialId,
          precio.precioCentavos,
          nowIso,
          null,
          nowIso,
          'Precio inicial',
        ],
      )
    }

    await driver.execute('INSERT INTO parametro (clave, valor) VALUES (?, ?)', [
      'inicializado',
      JSON.stringify(true),
    ])
    await driver.execute('INSERT INTO parametro (clave, valor) VALUES (?, ?)', [
      'numeracion',
      JSON.stringify(seed.numeracion),
    ])
  })

  return true
}
