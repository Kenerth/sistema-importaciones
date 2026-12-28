import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../src/db/db.js'
import { runMigrations } from '../src/db/migrate.js'
import { seedDatabase } from '../src/db/seed.js'
import { createTestDatabase, type TestDatabase } from './helpers/db.js'

// Valores copiados de docs/specs/02-modelo-de-datos.md ("Datos iniciales (seed)").
const MATERIALES_ESPERADOS = [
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
]

const PRECIOS_GENERALES_CENTAVOS: Record<string, number> = {
  'Cobre No. 2': 1000,
  'Cobre No. 1': 1200,
  Bronce: 850,
  Lata: 200,
  'Radiador Latón': 550,
  Condensador: 350,
  'Acero Inoxidable': 300,
  'Aluminio Mixto': 250,
  Hierro: 100,
  Alambre: 200,
  Batería: 150,
  Hule: 50,
  Litografía: 25,
}

const PRECIOS_SUCURSAL_CENTAVOS: Record<string, number> = {
  'Cobre No. 2': 850,
  'Cobre No. 1': 1000,
  Bronce: 700,
  Lata: 160,
  'Radiador Latón': 450,
  Condensador: 300,
  'Acero Inoxidable': 250,
  'Aluminio Mixto': 200,
  Hierro: 80,
  Alambre: 160,
  Batería: 120,
  Hule: 40,
  Litografía: 20,
}

describe('seeds de la spec 02', () => {
  let ctx: TestDatabase

  beforeAll(async () => {
    ctx = await createTestDatabase()
    await runMigrations(createDb(ctx.pool))
  })

  afterAll(async () => {
    await ctx.close()
  })

  it('inserta sucursal, 13 materiales, Cliente común, Tipitapa, precios y parámetros', async () => {
    const summary = await seedDatabase(createDb(ctx.pool))

    expect(summary).toEqual({
      sucursales: 1,
      materiales: 13,
      proveedores: 2,
      precios: 26,
      parametros: 2,
    })

    const { rows: sucursales } = await ctx.pool.query<{ nombre: string }>(
      `select nombre from sucursal`,
    )
    expect(sucursales).toEqual([{ nombre: 'Casa central' }])

    const { rows: materiales } = await ctx.pool.query<{ nombre: string; unidad: string }>(
      `select nombre, unidad from material order by nombre`,
    )
    expect(materiales.map((m) => m.nombre).sort()).toEqual([...MATERIALES_ESPERADOS].sort())
    expect(new Set(materiales.map((m) => m.unidad))).toEqual(new Set(['lb']))

    const { rows: proveedores } = await ctx.pool.query<{
      nombre: string
      es_general: boolean
      es_sucursal: boolean
    }>(`select nombre, es_general, es_sucursal from proveedor order by nombre`)
    expect(proveedores).toEqual([
      { nombre: 'Cliente común', es_general: true, es_sucursal: false },
      { nombre: 'Tipitapa', es_general: false, es_sucursal: true },
    ])

    const listas = await ctx.pool.query<{
      nombre: string
      precio_centavos: number
      es_general: boolean
      vigente: boolean
    }>(
      `select m.nombre, pr.precio_centavos, c.es_general,
              (pr.vigente_desde <= now()) as vigente
       from precio pr
       join material m on m.id = pr.material_id
       join proveedor c on c.id = pr.cliente_id`,
    )

    const general: Record<string, number> = {}
    const sucursal: Record<string, number> = {}
    for (const row of listas.rows) {
      expect(row.vigente).toBe(true)
      if (row.es_general) general[row.nombre] = row.precio_centavos
      else sucursal[row.nombre] = row.precio_centavos
    }
    expect(general).toEqual(PRECIOS_GENERALES_CENTAVOS)
    expect(sucursal).toEqual(PRECIOS_SUCURSAL_CENTAVOS)

    const { rows: parametros } = await ctx.pool.query<{ clave: string; valor: unknown }>(
      `select clave, valor from parametro order by clave`,
    )
    expect(parametros).toEqual([
      { clave: 'inicializado', valor: true },
      { clave: 'numeracion', valor: { compraEmpresa: 1, compraSucursal: 1, venta: 1 } },
    ])
  })

  it('es idempotente y no reinicia los contadores de numeración', async () => {
    await ctx.pool.query(
      `update parametro set valor = '{"compraEmpresa": 7, "compraSucursal": 3, "venta": 12}'::jsonb
       where clave = 'numeracion'`,
    )

    const summary = await seedDatabase(createDb(ctx.pool))
    expect(summary).toEqual({
      sucursales: 1,
      materiales: 13,
      proveedores: 2,
      precios: 26,
      parametros: 2,
    })

    const { rows } = await ctx.pool.query<{ valor: unknown }>(
      `select valor from parametro where clave = 'numeracion'`,
    )
    expect(rows[0]?.valor).toEqual({ compraEmpresa: 7, compraSucursal: 3, venta: 12 })
  })
})
