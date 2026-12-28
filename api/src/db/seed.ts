import { eq, sql } from 'drizzle-orm'
import type { Db } from './db.js'
import { material, parametro, precio, proveedor, sucursal } from './schema.js'
import {
  GENERAL_PRICES_CENTAVOS,
  GENERAL_PROVIDER_NAME,
  HOME_BRANCH_NAME,
  INITIAL_NUMBERING,
  MATERIALS,
  SUCURSAL_PRICES_CENTAVOS,
  SUCURSAL_PROVIDER_NAME,
} from './seed-data.js'

export interface SeedSummary {
  sucursales: number
  materiales: number
  proveedores: number
  precios: number
  parametros: number
}

/**
 * Carga los datos iniciales de la spec 02. Es idempotente: si ya existen la sucursal,
 * los proveedores especiales, los materiales o las listas de precios, no los duplica ni
 * los pisa (los contadores de numeración nunca se reinician).
 */
export async function seedDatabase(db: Db, now: Date = new Date()): Promise<SeedSummary> {
  await db.transaction(async (tx) => {
    const [existingBranch] = await tx.select({ id: sucursal.id }).from(sucursal).limit(1)
    if (!existingBranch) {
      await tx.insert(sucursal).values({ nombre: HOME_BRANCH_NAME })
    }

    let [general] = await tx.select().from(proveedor).where(eq(proveedor.esGeneral, true)).limit(1)
    if (!general) {
      ;[general] = await tx
        .insert(proveedor)
        .values({ nombre: GENERAL_PROVIDER_NAME, esGeneral: true, notas: 'Precios generales' })
        .returning()
    }

    let [branchProvider] = await tx
      .select()
      .from(proveedor)
      .where(eq(proveedor.esSucursal, true))
      .limit(1)
    if (!branchProvider) {
      ;[branchProvider] = await tx
        .insert(proveedor)
        .values({
          nombre: SUCURSAL_PROVIDER_NAME,
          esSucursal: true,
          notas: 'Sucursal CrisMetal: compra con precios propios y cuenta a favor',
        })
        .returning()
    }

    await tx
      .insert(material)
      .values(MATERIALS.map((m) => ({ codigo: m.codigo, nombre: m.nombre, unidad: m.unidad })))
      .onConflictDoNothing()

    const materiales = await tx.select().from(material)
    const idPorCodigo = new Map(materiales.map((m) => [m.codigo, m.id]))

    const seedPriceList = async (
      clienteId: string,
      lista: Readonly<Record<string, number>>,
    ): Promise<void> => {
      const [existing] = await tx
        .select({ id: precio.id })
        .from(precio)
        .where(eq(precio.clienteId, clienteId))
        .limit(1)
      if (existing) return

      const rows = MATERIALS.map((m) => {
        const materialId = idPorCodigo.get(m.codigo)
        const precioCentavos = lista[m.codigo]
        if (!materialId || precioCentavos === undefined) {
          throw new Error(`Falta el precio inicial de ${m.nombre} (${m.codigo})`)
        }
        return { clienteId, materialId, precioCentavos, vigenteDesde: now, motivo: 'Precio inicial' }
      })
      await tx.insert(precio).values(rows)
    }

    await seedPriceList(general.id, GENERAL_PRICES_CENTAVOS)
    await seedPriceList(branchProvider.id, SUCURSAL_PRICES_CENTAVOS)

    await tx
      .insert(parametro)
      .values([
        { clave: 'inicializado', valor: true },
        { clave: 'numeracion', valor: INITIAL_NUMBERING },
      ])
      .onConflictDoNothing()
  })

  return countRows(db)
}

async function countRows(db: Db): Promise<SeedSummary> {
  const count = async (table: typeof sucursal | typeof material | typeof proveedor | typeof precio | typeof parametro) => {
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table)
    return row.n
  }
  const [sucursales, materiales, proveedores, precios, parametros] = await Promise.all([
    count(sucursal),
    count(material),
    count(proveedor),
    count(precio),
    count(parametro),
  ])
  return { sucursales, materiales, proveedores, precios, parametros }
}
