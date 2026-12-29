/**
 * Esquema PostgreSQL 16 del servidor (spec 02). La base local SQLite del escritorio replica
 * el mismo modelo lógico en otro esquema (`apps/desktop`), no este archivo.
 *
 * Columnas con los nombres de la spec 02; claves en inglés. Montos en centavos enteros,
 * pesos con hasta un decimal (`numeric(12,1)`), fechas en UTC (`timestamptz`).
 */
import { sql } from 'drizzle-orm'
import {
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'

const timestamptz = (name: string) => timestamp(name, { withTimezone: true })
const creadoEn = () => timestamptz('creado_en').notNull().defaultNow()

// --- Catálogo y accesos -------------------------------------------------------------------

export const sucursal = pgTable('sucursal', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull(),
  direccion: text('direccion'),
  telefono: text('telefono'),
  activo: boolean('activo').notNull().default(true),
})

export const usuario = pgTable(
  'usuario',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nombre: text('nombre').notNull(),
    usuario: text('usuario').notNull(),
    email: text('email'),
    passwordHash: text('password_hash'),
    rol: text('rol').notNull(),
    activo: boolean('activo').notNull().default(true),
    creadoEn: creadoEn(),
  },
  (t) => [
    unique('usuario_usuario_unico').on(t.usuario),
    check('usuario_rol_valido', sql`${t.rol} in ('operadora', 'jefe', 'admin')`),
  ],
)

export const material = pgTable(
  'material',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    codigo: text('codigo').notNull(),
    nombre: text('nombre').notNull(),
    unidad: text('unidad').notNull(),
    activo: boolean('activo').notNull().default(true),
    creadoEn: creadoEn(),
  },
  (t) => [
    unique('material_codigo_unico').on(t.codigo),
    unique('material_nombre_unico').on(t.nombre),
    check('material_unidad_valida', sql`${t.unidad} in ('lb', 'kg')`),
  ],
)

export const proveedor = pgTable(
  'proveedor',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nombre: text('nombre').notNull(),
    esGeneral: boolean('es_general').notNull().default(false),
    esSucursal: boolean('es_sucursal').notNull().default(false),
    telefono: text('telefono'),
    notas: text('notas'),
    activo: boolean('activo').notNull().default(true),
    creadoEn: creadoEn(),
  },
  (t) => [
    // Un solo proveedor general ("Cliente común") y un solo proveedor sucursal (Tipitapa).
    uniqueIndex('proveedor_un_solo_general').on(t.esGeneral).where(sql`${t.esGeneral}`),
    uniqueIndex('proveedor_un_solo_sucursal').on(t.esSucursal).where(sql`${t.esSucursal}`),
  ],
)

/** Append-only: nunca se borra ni se edita un precio; se agrega uno nuevo con otra vigencia. */
export const precio = pgTable(
  'precio',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clienteId: uuid('cliente_id')
      .notNull()
      .references(() => proveedor.id),
    materialId: uuid('material_id')
      .notNull()
      .references(() => material.id),
    precioCentavos: integer('precio_centavos').notNull(),
    vigenteDesde: timestamptz('vigente_desde').notNull(),
    creadoPor: uuid('creado_por').references(() => usuario.id),
    creadoEn: creadoEn(),
    motivo: text('motivo'),
  },
  (t) => [
    index('precio_cliente_material_vigente_idx').on(
      t.clienteId,
      t.materialId,
      t.vigenteDesde.desc(),
    ),
    check('precio_no_negativo', sql`${t.precioCentavos} >= 0`),
  ],
)

/** Rotating refresh tokens: only the SHA-256 hash is stored; revoked tokens stay audited. */
export const refreshToken = pgTable(
  'refresh_token',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuario.id),
    tokenHash: text('token_hash').notNull(),
    expiraEn: timestamptz('expira_en').notNull(),
    revocadoEn: timestamptz('revocado_en'),
    creadoEn: creadoEn(),
  },
  (t) => [
    uniqueIndex('refresh_token_hash_unico').on(t.tokenHash),
    index('refresh_token_usuario_idx').on(t.usuarioId),
  ],
)

// --- Documentos ---------------------------------------------------------------------------

export const dispositivo = pgTable(
  'dispositivo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nombre: text('nombre').notNull(),
    tipo: text('tipo').notNull(),
    usuarioId: uuid('usuario_id').references(() => usuario.id),
    ultimaSync: timestamptz('ultima_sync'),
    codigoVinculacion: text('codigo_vinculacion'),
  },
  (t) => [
    check('dispositivo_tipo_valido', sql`${t.tipo} in ('escritorio', 'movil')`),
    uniqueIndex('dispositivo_codigo_vinculacion_unico').on(t.codigoVinculacion),
  ],
)

export const comprobante = pgTable(
  'comprobante',
  {
    id: uuid('id').primaryKey(),
    tipo: text('tipo').notNull(),
    origen: text('origen').notNull(),
    serie: text('serie').notNull(),
    numero: integer('numero').notNull(),
    fecha: timestamptz('fecha').notNull(),
    proveedorId: uuid('proveedor_id').references(() => proveedor.id),
    proveedorNombre: text('proveedor_nombre'),
    usuarioId: uuid('usuario_id').references(() => usuario.id),
    dispositivoId: uuid('dispositivo_id').references(() => dispositivo.id),
    estado: text('estado').notNull().default('vigente'),
    motivoAnulacion: text('motivo_anulacion'),
    anuladoEn: timestamptz('anulado_en'),
    corrigeA: uuid('corrige_a').references((): AnyPgColumn => comprobante.id),
    reemplazadaPor: uuid('reemplazada_por').references((): AnyPgColumn => comprobante.id),
    anticipoAplicadoCentavos: integer('anticipo_aplicado_centavos').notNull().default(0),
    totalCentavos: integer('total_centavos').notNull(),
    observaciones: text('observaciones'),
    creadoEn: creadoEn(),
  },
  (t) => [
    unique('comprobante_serie_numero_unico').on(t.serie, t.numero),
    index('comprobante_fecha_idx').on(t.fecha),
    index('comprobante_proveedor_idx').on(t.proveedorId),
    index('comprobante_origen_estado_idx').on(t.origen, t.estado),
    check('comprobante_tipo_valido', sql`${t.tipo} in ('compra', 'venta')`),
    check('comprobante_origen_valido', sql`${t.origen} in ('empresa', 'sucursal')`),
    check('comprobante_serie_valida', sql`${t.serie} in ('C', 'T', 'V')`),
    check('comprobante_estado_valido', sql`${t.estado} in ('vigente', 'anulada')`),
    check('comprobante_total_no_negativo', sql`${t.totalCentavos} >= 0`),
    check(
      'comprobante_anticipo_en_rango',
      sql`${t.anticipoAplicadoCentavos} >= 0 and ${t.anticipoAplicadoCentavos} <= ${t.totalCentavos}`,
    ),
    check(
      'comprobante_anulacion_completa',
      sql`${t.estado} <> 'anulada' or (${t.motivoAnulacion} is not null and btrim(${t.motivoAnulacion}) <> '' and ${t.anuladoEn} is not null)`,
    ),
    check(
      'comprobante_sucursal_aplica_entero',
      sql`${t.origen} <> 'sucursal' or (${t.proveedorId} is not null and ${t.anticipoAplicadoCentavos} = ${t.totalCentavos})`,
    ),
  ],
)

export const comprobanteItem = pgTable(
  'comprobante_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comprobanteId: uuid('comprobante_id')
      .notNull()
      .references(() => comprobante.id),
    materialId: uuid('material_id')
      .notNull()
      .references(() => material.id),
    nombreMaterial: text('nombre_material').notNull(),
    unidad: text('unidad').notNull(),
    precioCentavos: integer('precio_centavos').notNull(),
    cantidad: numeric('cantidad', { precision: 12, scale: 1, mode: 'number' }).notNull(),
    subtotalCentavos: integer('subtotal_centavos').notNull(),
    orden: integer('orden').notNull().default(0),
  },
  (t) => [
    index('comprobante_item_comprobante_idx').on(t.comprobanteId),
    index('comprobante_item_material_idx').on(t.materialId),
    check('comprobante_item_cantidad_no_negativa', sql`${t.cantidad} >= 0`),
    check('comprobante_item_precio_no_negativo', sql`${t.precioCentavos} >= 0`),
    check(
      'comprobante_item_subtotal_coherente',
      sql`${t.subtotalCentavos} = round(${t.cantidad} * ${t.precioCentavos})`,
    ),
  ],
)

export const comprobanteItemPesada = pgTable(
  'comprobante_item_pesada',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => comprobanteItem.id),
    peso: numeric('peso', { precision: 12, scale: 1, mode: 'number' }).notNull(),
    tara: numeric('tara', { precision: 12, scale: 1, mode: 'number' }).notNull().default(0),
  },
  (t) => [
    index('comprobante_item_pesada_item_idx').on(t.itemId),
    check('pesada_peso_no_negativo', sql`${t.peso} >= 0`),
    check('pesada_tara_no_negativa', sql`${t.tara} >= 0`),
    check('pesada_tara_menor_igual_peso', sql`${t.tara} <= ${t.peso}`),
  ],
)

export const comprobantePago = pgTable(
  'comprobante_pago',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comprobanteId: uuid('comprobante_id')
      .notNull()
      .references(() => comprobante.id),
    medio: text('medio').notNull().default('efectivo'),
    montoCentavos: integer('monto_centavos').notNull(),
  },
  (t) => [
    index('comprobante_pago_comprobante_idx').on(t.comprobanteId),
    check('comprobante_pago_medio_valido', sql`${t.medio} in ('efectivo')`),
    check('comprobante_pago_monto_no_negativo', sql`${t.montoCentavos} >= 0`),
  ],
)

export const adjunto = pgTable(
  'adjunto',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comprobanteId: uuid('comprobante_id')
      .notNull()
      .references(() => comprobante.id),
    tipo: text('tipo').notNull(),
    nombre: text('nombre').notNull(),
    mime: text('mime').notNull(),
    tamano: integer('tamano').notNull(),
    sha256: text('sha256').notNull(),
    claveStorage: text('clave_storage').notNull(),
    subidoPor: uuid('subido_por').references(() => usuario.id),
    subidoEn: timestamptz('subido_en').notNull().defaultNow(),
  },
  (t) => [
    index('adjunto_comprobante_idx').on(t.comprobanteId),
    check('adjunto_tipo_valido', sql`${t.tipo} in ('foto', 'pdf', 'excel')`),
    check('adjunto_tamano_no_negativo', sql`${t.tamano} >= 0`),
  ],
)

// --- Inventario y cuenta ------------------------------------------------------------------

export const ajusteInventario = pgTable(
  'ajuste_inventario',
  {
    id: uuid('id').primaryKey(),
    materialId: uuid('material_id')
      .notNull()
      .references(() => material.id),
    fecha: timestamptz('fecha').notNull(),
    cantidadGramos: integer('cantidad_gramos').notNull(),
    tipo: text('tipo').notNull(),
    nota: text('nota'),
    usuarioId: uuid('usuario_id').references(() => usuario.id),
    dispositivoId: uuid('dispositivo_id').references(() => dispositivo.id),
  },
  (t) => [
    index('ajuste_inventario_material_fecha_idx').on(t.materialId, t.fecha),
    check('ajuste_inventario_tipo_valido', sql`${t.tipo} in ('inicial')`),
  ],
)

export const movimientoAnticipo = pgTable(
  'movimiento_anticipo',
  {
    id: uuid('id').primaryKey(),
    proveedorId: uuid('proveedor_id')
      .notNull()
      .references(() => proveedor.id),
    fecha: timestamptz('fecha').notNull(),
    tipo: text('tipo').notNull(),
    montoCentavos: integer('monto_centavos').notNull(),
    comprobanteId: uuid('comprobante_id').references(() => comprobante.id),
    nota: text('nota'),
    usuarioId: uuid('usuario_id').references(() => usuario.id),
    dispositivoId: uuid('dispositivo_id').references(() => dispositivo.id),
  },
  (t) => [
    index('movimiento_anticipo_proveedor_fecha_idx').on(t.proveedorId, t.fecha),
    check('movimiento_anticipo_tipo_valido', sql`${t.tipo} in ('entrega', 'aplicacion', 'reverso')`),
    check('movimiento_anticipo_monto_no_negativo', sql`${t.montoCentavos} >= 0`),
    check(
      'movimiento_anticipo_aplicacion_con_comprobante',
      sql`${t.tipo} = 'entrega' or ${t.comprobanteId} is not null`,
    ),
  ],
)

// --- Infraestructura ----------------------------------------------------------------------

export const rangoNumeracion = pgTable(
  'rango_numeracion',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    serie: text('serie').notNull(),
    dispositivoId: uuid('dispositivo_id')
      .notNull()
      .references(() => dispositivo.id),
    desde: integer('desde').notNull(),
    hasta: integer('hasta').notNull(),
    siguiente: integer('siguiente').notNull(),
    reservadoEn: timestamptz('reservado_en').notNull().defaultNow(),
  },
  (t) => [
    index('rango_numeracion_serie_idx').on(t.serie),
    check('rango_numeracion_serie_valida', sql`${t.serie} in ('C', 'T', 'V')`),
    check('rango_numeracion_rango_valido', sql`${t.desde} <= ${t.hasta}`),
    check('rango_numeracion_siguiente_valido', sql`${t.siguiente} >= ${t.desde}`),
  ],
)

/** Append-only: quién hizo qué sobre qué entidad. */
export const auditoria = pgTable(
  'auditoria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').references(() => usuario.id),
    accion: text('accion').notNull(),
    entidad: text('entidad').notNull(),
    entidadId: text('entidad_id').notNull(),
    antes: jsonb('antes'),
    despues: jsonb('despues'),
    cuando: timestamptz('cuando').notNull().defaultNow(),
  },
  (t) => [index('auditoria_entidad_idx').on(t.entidad, t.entidadId, t.cuando)],
)

export const parametro = pgTable('parametro', {
  clave: text('clave').primaryKey(),
  valor: jsonb('valor').notNull(),
})

/** Bitácora para el pull de los dispositivos: el cursor es `seq`. */
export const cambio = pgTable(
  'cambio',
  {
    seq: bigserial('seq', { mode: 'number' }).primaryKey(),
    entidad: text('entidad').notNull(),
    entidadId: text('entidad_id').notNull(),
    operacion: text('operacion').notNull(),
    payload: jsonb('payload').notNull(),
    serverTs: timestamptz('server_ts').notNull().defaultNow(),
  },
  (t) => [
    check('cambio_operacion_valida', sql`${t.operacion} in ('upsert', 'delete')`),
    index('cambio_entidad_idx').on(t.entidad, t.entidadId),
  ],
)
