import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../src/db/db.js'
import { runMigrations } from '../src/db/migrate.js'
import { createTestDatabase, type TestDatabase } from './helpers/db.js'

const TABLAS_ESPERADAS = [
  'adjunto',
  'ajuste_inventario',
  'auditoria',
  'cambio',
  'comprobante',
  'comprobante_item',
  'comprobante_item_pesada',
  'comprobante_pago',
  'dispositivo',
  'material',
  'movimiento_anticipo',
  'parametro',
  'precio',
  'proveedor',
  'rango_numeracion',
  'refresh_token',
  'sucursal',
  'usuario',
]

// Columnas literales de la spec 02 ("Tablas del servidor (PostgreSQL)").
const COLUMNAS_ESPERADAS: Record<string, string[]> = {
  sucursal: ['id', 'nombre', 'direccion', 'telefono', 'activo'],
  usuario: ['id', 'nombre', 'usuario', 'email', 'password_hash', 'rol', 'activo', 'creado_en'],
  material: ['id', 'codigo', 'nombre', 'unidad', 'activo', 'creado_en'],
  proveedor: ['id', 'nombre', 'es_general', 'es_sucursal', 'telefono', 'notas', 'activo', 'creado_en'],
  precio: [
    'id',
    'cliente_id',
    'material_id',
    'precio_centavos',
    'vigente_desde',
    'creado_por',
    'creado_en',
    'motivo',
  ],
  comprobante: [
    'id',
    'tipo',
    'origen',
    'serie',
    'numero',
    'fecha',
    'proveedor_id',
    'proveedor_nombre',
    'usuario_id',
    'dispositivo_id',
    'estado',
    'motivo_anulacion',
    'anulado_en',
    'corrige_a',
    'reemplazada_por',
    'anticipo_aplicado_centavos',
    'total_centavos',
    'observaciones',
    'creado_en',
  ],
  comprobante_item: [
    'id',
    'comprobante_id',
    'material_id',
    'nombre_material',
    'unidad',
    'precio_centavos',
    'cantidad',
    'subtotal_centavos',
    'orden',
  ],
  comprobante_item_pesada: ['id', 'item_id', 'peso', 'tara'],
  comprobante_pago: ['id', 'comprobante_id', 'medio', 'monto_centavos'],
  adjunto: [
    'id',
    'comprobante_id',
    'tipo',
    'nombre',
    'mime',
    'tamano',
    'sha256',
    'clave_storage',
    'subido_por',
    'subido_en',
  ],
  ajuste_inventario: [
    'id',
    'material_id',
    'fecha',
    'cantidad_gramos',
    'tipo',
    'nota',
    'usuario_id',
    'dispositivo_id',
  ],
  movimiento_anticipo: [
    'id',
    'proveedor_id',
    'fecha',
    'tipo',
    'monto_centavos',
    'comprobante_id',
    'nota',
    'usuario_id',
    'dispositivo_id',
  ],
  dispositivo: ['id', 'nombre', 'tipo', 'usuario_id', 'ultima_sync', 'codigo_vinculacion'],
  rango_numeracion: ['id', 'serie', 'dispositivo_id', 'desde', 'hasta', 'siguiente', 'reservado_en'],
  refresh_token: ['id', 'usuario_id', 'token_hash', 'expira_en', 'revocado_en', 'creado_en'],
  auditoria: ['id', 'usuario_id', 'accion', 'entidad', 'entidad_id', 'antes', 'despues', 'cuando'],
  parametro: ['clave', 'valor'],
  cambio: ['seq', 'entidad', 'entidad_id', 'operacion', 'payload', 'server_ts'],
}

describe('migración 0000 — esquema de la spec 02 en PostgreSQL 16', () => {
  let ctx: TestDatabase

  beforeAll(async () => {
    ctx = await createTestDatabase()
    await runMigrations(createDb(ctx.pool))
  })

  afterAll(async () => {
    await ctx.close()
  })

  it('crea las 17 tablas de dominio más refresh_token', async () => {
    const { rows } = await ctx.pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE'
       order by table_name`,
    )
    expect(rows.map((r) => r.table_name)).toEqual(TABLAS_ESPERADAS)
  })

  it('cada tabla tiene exactamente las columnas de la spec 02', async () => {
    const { rows } = await ctx.pool.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public' order by table_name, ordinal_position`,
    )
    const porTabla: Record<string, string[]> = {}
    for (const row of rows) {
      ;(porTabla[row.table_name] ??= []).push(row.column_name)
    }
    expect(porTabla).toEqual(COLUMNAS_ESPERADAS)
  })

  it('montos y contadores son integer; los pesos son numeric(12,1); las fechas son timestamptz (nunca float)', async () => {
    const { rows: enteras } = await ctx.pool.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public'
         and (column_name like '%_centavos' or column_name in
           ('cantidad_gramos', 'numero', 'desde', 'hasta', 'siguiente', 'tamano', 'orden'))`,
    )
    expect(enteras.length).toBe(14)
    for (const row of enteras) {
      const { rows: tipo } = await ctx.pool.query<{ data_type: string }>(
        `select data_type from information_schema.columns
         where table_schema = 'public' and table_name = $1 and column_name = $2`,
        [row.table_name, row.column_name],
      )
      expect(tipo[0]?.data_type, `${row.table_name}.${row.column_name}`).toBe('integer')
    }

    const { rows: decimales } = await ctx.pool.query<{
      table_name: string
      column_name: string
      data_type: string
      numeric_precision: number
      numeric_scale: number
    }>(
      `select table_name, column_name, data_type, numeric_precision, numeric_scale
       from information_schema.columns
       where table_schema = 'public' and column_name in ('cantidad', 'peso', 'tara')
       order by table_name, column_name`,
    )
    expect(decimales).toEqual([
      {
        table_name: 'comprobante_item',
        column_name: 'cantidad',
        data_type: 'numeric',
        numeric_precision: 12,
        numeric_scale: 1,
      },
      {
        table_name: 'comprobante_item_pesada',
        column_name: 'peso',
        data_type: 'numeric',
        numeric_precision: 12,
        numeric_scale: 1,
      },
      {
        table_name: 'comprobante_item_pesada',
        column_name: 'tara',
        data_type: 'numeric',
        numeric_precision: 12,
        numeric_scale: 1,
      },
    ])

    const { rows: fechas } = await ctx.pool.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public'
         and (column_name = 'fecha' or column_name in
           ('vigente_desde', 'creado_en', 'anulado_en', 'subido_en', 'ultima_sync', 'reservado_en', 'cuando', 'server_ts'))`,
    )
    expect(fechas.length).toBeGreaterThan(10)
    for (const row of fechas) {
      const { rows: tipo } = await ctx.pool.query<{ data_type: string }>(
        `select data_type from information_schema.columns
         where table_schema = 'public' and table_name = $1 and column_name = $2`,
        [row.table_name, row.column_name],
      )
      expect(tipo[0]?.data_type, `${row.table_name}.${row.column_name}`).toBe(
        'timestamp with time zone',
      )
    }
  })

  it('declara las claves foráneas y los checks de la spec 02', async () => {
    const { rows } = await ctx.pool.query<{ conname: string; contype: string }>(
      `select conname, contype from pg_constraint
       where connamespace = 'public'::regnamespace`,
    )
    const checks = new Set(rows.filter((r) => r.contype === 'c').map((r) => r.conname))
    const fks = rows.filter((r) => r.contype === 'f').length

    for (const nombre of [
      'usuario_rol_valido',
      'material_unidad_valida',
      'comprobante_serie_valida',
      'comprobante_anulacion_completa',
      'comprobante_sucursal_aplica_entero',
      'comprobante_item_subtotal_coherente',
      'pesada_tara_menor_igual_peso',
      'movimiento_anticipo_tipo_valido',
      'cambio_operacion_valida',
    ]) {
      expect(checks, nombre).toContain(nombre)
    }
    expect(fks).toBe(25)
  })

  it('crea los índices relevantes de la spec 02', async () => {
    const { rows } = await ctx.pool.query<{ indexname: string; indexdef: string }>(
      `select indexname, indexdef from pg_indexes where schemaname = 'public'`,
    )
    const byName = new Map(rows.map((r) => [r.indexname, r.indexdef]))

    expect(byName.get('comprobante_serie_numero_unico')).toMatch(/UNIQUE.*\(serie, numero\)/)
    expect(byName.get('comprobante_fecha_idx')).toMatch(/\(fecha\)/)
    expect(byName.get('comprobante_proveedor_idx')).toMatch(/\(proveedor_id\)/)
    expect(byName.get('comprobante_origen_estado_idx')).toMatch(/\(origen, estado\)/)
    expect(byName.get('comprobante_item_comprobante_idx')).toMatch(/\(comprobante_id\)/)
    expect(byName.get('comprobante_item_material_idx')).toMatch(/\(material_id\)/)
    expect(byName.get('precio_cliente_material_vigente_idx')).toMatch(
      /\(cliente_id, material_id, vigente_desde DESC NULLS LAST\)/,
    )
    expect(byName.get('movimiento_anticipo_proveedor_fecha_idx')).toMatch(/\(proveedor_id, fecha\)/)
    expect(byName.get('ajuste_inventario_material_fecha_idx')).toMatch(/\(material_id, fecha\)/)
    expect(byName.get('cambio_pkey')).toMatch(/USING btree \(seq\)/)
  })

  it('no permite dos comprobantes con la misma serie y número', async () => {
    const insert = (id: string) =>
      ctx.pool.query(
        `insert into comprobante (id, tipo, origen, serie, numero, fecha, total_centavos)
         values ($1, 'compra', 'empresa', 'C', 1, now(), 0)`,
        [id],
      )

    await insert('11111111-1111-4111-8111-111111111111')
    await expect(insert('22222222-2222-4222-8222-222222222222')).rejects.toMatchObject({
      code: '23505',
    })
  })

  it('exige motivo y fecha cuando el comprobante está anulado', async () => {
    const insert = (
      id: string,
      numero: number,
      motivo: string | null,
      anuladoEn: string | null,
    ) =>
      ctx.pool.query(
        `insert into comprobante
           (id, tipo, origen, serie, numero, fecha, total_centavos, estado, motivo_anulacion, anulado_en)
         values ($1, 'compra', 'empresa', 'C', $2, now(), 0, 'anulada', $3, $4)`,
        [id, numero, motivo, anuladoEn],
      )

    await expect(
      insert('33333333-3333-4333-8333-333333333333', 100, null, new Date().toISOString()),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      insert('44444444-4444-4444-8444-444444444444', 101, '   ', new Date().toISOString()),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      insert('55555555-5555-4555-8555-555555555555', 102, 'Precio equivocado', null),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('la compra de sucursal exige proveedor y aplica el total entero a la cuenta (R12)', async () => {
    await expect(
      ctx.pool.query(
        `insert into comprobante
           (id, tipo, origen, serie, numero, fecha, proveedor_id, total_centavos, anticipo_aplicado_centavos)
         values ('66666666-6666-4666-8666-666666666666', 'compra', 'sucursal', 'T', 1, now(), null, 85000, 85000)`,
      ),
    ).rejects.toMatchObject({ code: '23514' })

    const [proveedor] = (
      await ctx.pool.query<{ id: string }>(
        `insert into proveedor (nombre, es_sucursal) values ('Sucursal prueba', true) returning id`,
      )
    ).rows

    await expect(
      ctx.pool.query(
        `insert into comprobante
           (id, tipo, origen, serie, numero, fecha, proveedor_id, total_centavos, anticipo_aplicado_centavos)
         values ('77777777-7777-4777-8777-777777777777', 'compra', 'sucursal', 'T', 2, now(), $1, 85000, 0)`,
        [proveedor.id],
      ),
    ).rejects.toMatchObject({ code: '23514' })

    await expect(
      ctx.pool.query(
        `insert into comprobante
           (id, tipo, origen, serie, numero, fecha, proveedor_id, total_centavos, anticipo_aplicado_centavos)
         values ('88888888-8888-4888-8888-888888888888', 'compra', 'sucursal', 'T', 3, now(), $1, 85000, 85000)`,
        [proveedor.id],
      ),
    ).resolves.toBeDefined()
  })

  it('exige tara <= peso y subtotal = cantidad * precio en los ítems', async () => {
    const [material] = (
      await ctx.pool.query<{ id: string }>(
        `insert into material (codigo, nombre, unidad) values ('TST', 'Material prueba', 'lb') returning id`,
      )
    ).rows

    const [comprobante] = (
      await ctx.pool.query<{ id: string }>(
        `insert into comprobante (id, tipo, origen, serie, numero, fecha, total_centavos)
         values ('99999999-9999-4999-8999-999999999999', 'compra', 'empresa', 'C', 90, now(), 1000)
         returning id`,
      )
    ).rows

    await expect(
      ctx.pool.query(
        `insert into comprobante_item
           (comprobante_id, material_id, nombre_material, unidad, precio_centavos, cantidad, subtotal_centavos)
         values ($1, $2, 'Material prueba', 'lb', 100, 10, 999)`,
        [comprobante.id, material.id],
      ),
    ).rejects.toMatchObject({ code: '23514' })

    const [item] = (
      await ctx.pool.query<{ id: string }>(
        `insert into comprobante_item
           (comprobante_id, material_id, nombre_material, unidad, precio_centavos, cantidad, subtotal_centavos)
         values ($1, $2, 'Material prueba', 'lb', 100, 10, 1000)
         returning id`,
        [comprobante.id, material.id],
      )
    ).rows

    await expect(
      ctx.pool.query(
        `insert into comprobante_item
           (comprobante_id, material_id, nombre_material, unidad, precio_centavos, cantidad, subtotal_centavos)
         values ($1, $2, 'Material prueba', 'lb', 1101, 0.5, 550)`,
        [comprobante.id, material.id],
      ),
    ).rejects.toMatchObject({ code: '23514' })

    await expect(
      ctx.pool.query(
        `insert into comprobante_item
           (comprobante_id, material_id, nombre_material, unidad, precio_centavos, cantidad, subtotal_centavos)
         values ($1, $2, 'Material prueba', 'lb', 1101, 0.5, 551)`,
        [comprobante.id, material.id],
      ),
    ).resolves.toBeDefined()

    await expect(
      ctx.pool.query(
        `insert into comprobante_item_pesada (item_id, peso, tara) values ($1, 5, 6)`,
        [item.id],
      ),
    ).rejects.toMatchObject({ code: '23514' })

    await expect(
      ctx.pool.query(
        `insert into comprobante_item_pesada (item_id, peso, tara) values ($1, 6, 6)`,
        [item.id],
      ),
    ).resolves.toBeDefined()

    await expect(
      ctx.pool.query(
        `insert into comprobante_item_pesada (item_id, peso, tara) values ($1, 0.5, 0.6)`,
        [item.id],
      ),
    ).rejects.toMatchObject({ code: '23514' })

    await expect(
      ctx.pool.query(
        `insert into comprobante_item_pesada (item_id, peso, tara) values ($1, 0.5, 0)`,
        [item.id],
      ),
    ).resolves.toBeDefined()
  })

  it('admite un solo proveedor general y un solo proveedor sucursal', async () => {
    // Los proveedores de las pruebas anteriores dejan de ser especiales: este caso arranca
    // sin general ni sucursal marcados.
    await ctx.pool.query(`update proveedor set es_general = false, es_sucursal = false`)

    await ctx.pool.query(`insert into proveedor (nombre, es_general) values ('General A', true)`)
    await expect(
      ctx.pool.query(`insert into proveedor (nombre, es_general) values ('General B', true)`),
    ).rejects.toMatchObject({ code: '23505' })

    await ctx.pool.query(`insert into proveedor (nombre, es_sucursal) values ('Sucursal A', true)`)
    await expect(
      ctx.pool.query(`insert into proveedor (nombre, es_sucursal) values ('Sucursal B', true)`),
    ).rejects.toMatchObject({ code: '23505' })
  })
})
