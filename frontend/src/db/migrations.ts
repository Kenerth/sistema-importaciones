import type { SqlDriver } from './driver'

const TABLA_NUEVA = 'comprobante_item_decimal'

/**
 * Migración idempotente para bases creadas antes de admitir pesos con un decimal:
 * `comprobante_item.cantidad` pasa a REAL y la coherencia del subtotal usa redondeo
 * half-up (`ROUND`) en vez de exigir una multiplicación exacta. Conserva las filas y las
 * pesadas existentes. En el driver de memoria (navegador) no hay `sqlite_master` y no
 * hace falta: no aplica restricciones.
 */
export async function migrarComprobanteItemDecimal(driver: SqlDriver): Promise<boolean> {
  const rows = await driver.query<{ sql?: string }>(
    "SELECT sql FROM sqlite_master WHERE type = ? AND name = ?",
    ['table', 'comprobante_item'],
  )
  const sql = rows[0]?.sql
  if (typeof sql !== 'string' || sql.includes('ROUND(cantidad * 10)')) {
    return false
  }
  await driver.execute('PRAGMA foreign_keys = OFF')
  try {
    await driver.transaction(async () => {
      await driver.execute(`CREATE TABLE ${TABLA_NUEVA} (
        id TEXT PRIMARY KEY NOT NULL,
        comprobante_id TEXT NOT NULL REFERENCES comprobante (id),
        material_id TEXT NOT NULL REFERENCES material (id),
        nombre_material TEXT NOT NULL,
        unidad TEXT NOT NULL,
        precio_centavos INTEGER NOT NULL,
        cantidad REAL NOT NULL,
        subtotal_centavos INTEGER NOT NULL,
        orden INTEGER NOT NULL DEFAULT 0,
        CONSTRAINT comprobante_item_cantidad_no_negativa CHECK (cantidad >= 0),
        CONSTRAINT comprobante_item_precio_no_negativo CHECK (precio_centavos >= 0),
        CONSTRAINT comprobante_item_subtotal_coherente CHECK (
          subtotal_centavos = CAST(
        (CAST(ROUND(cantidad * 10) AS INTEGER) * precio_centavos + 5) / 10
        AS INTEGER
      )
        )
      )`)
      await driver.execute(
        `INSERT INTO ${TABLA_NUEVA}
          (id, comprobante_id, material_id, nombre_material, unidad, precio_centavos,
           cantidad, subtotal_centavos, orden)
         SELECT id, comprobante_id, material_id, nombre_material, unidad, precio_centavos,
           cantidad, subtotal_centavos, orden FROM comprobante_item`,
      )
      await driver.execute('DROP TABLE comprobante_item')
      await driver.execute(`ALTER TABLE ${TABLA_NUEVA} RENAME TO comprobante_item`)
      await driver.execute(
        `CREATE INDEX IF NOT EXISTS comprobante_item_comprobante_idx
          ON comprobante_item (comprobante_id)`,
      )
      await driver.execute(
        `CREATE INDEX IF NOT EXISTS comprobante_item_material_idx
          ON comprobante_item (material_id)`,
      )
    })
  } finally {
    await driver.execute('PRAGMA foreign_keys = ON')
  }
  return true
}
