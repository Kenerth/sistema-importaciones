/**
 * Local SQLite schema. Mirrors the names, columns and rules of `api/src/db/schema.ts`
 * (Postgres, spec 02) with SQLite storage types: TEXT for ids/dates/json, INTEGER for
 * booleans, money (centavos) and grams, and REAL for unit weights (lb/kg) with at most
 * one decimal (p. ej. 0.5).
 */
export const DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS sucursal (
    id TEXT PRIMARY KEY NOT NULL,
    nombre TEXT NOT NULL,
    direccion TEXT,
    telefono TEXT,
    activo INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS usuario (
    id TEXT PRIMARY KEY NOT NULL,
    nombre TEXT NOT NULL,
    usuario TEXT NOT NULL,
    email TEXT,
    password_hash TEXT,
    rol TEXT NOT NULL,
    activo INTEGER NOT NULL DEFAULT 1,
    creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT usuario_usuario_unico UNIQUE (usuario),
    CONSTRAINT usuario_rol_valido CHECK (rol in ('operadora', 'jefe', 'admin'))
  )`,
  `CREATE TABLE IF NOT EXISTS material (
    id TEXT PRIMARY KEY NOT NULL,
    codigo TEXT NOT NULL,
    nombre TEXT NOT NULL,
    unidad TEXT NOT NULL,
    activo INTEGER NOT NULL DEFAULT 1,
    creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT material_codigo_unico UNIQUE (codigo),
    CONSTRAINT material_nombre_unico UNIQUE (nombre),
    CONSTRAINT material_unidad_valida CHECK (unidad in ('lb', 'kg'))
  )`,
  `CREATE TABLE IF NOT EXISTS proveedor (
    id TEXT PRIMARY KEY NOT NULL,
    nombre TEXT NOT NULL,
    es_general INTEGER NOT NULL DEFAULT 0,
    es_sucursal INTEGER NOT NULL DEFAULT 0,
    telefono TEXT,
    notas TEXT,
    activo INTEGER NOT NULL DEFAULT 1,
    creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS proveedor_un_solo_general
    ON proveedor (es_general) WHERE es_general = 1`,
  `CREATE UNIQUE INDEX IF NOT EXISTS proveedor_un_solo_sucursal
    ON proveedor (es_sucursal) WHERE es_sucursal = 1`,
  `CREATE TABLE IF NOT EXISTS precio (
    id TEXT PRIMARY KEY NOT NULL,
    cliente_id TEXT NOT NULL REFERENCES proveedor (id),
    material_id TEXT NOT NULL REFERENCES material (id),
    precio_centavos INTEGER NOT NULL,
    vigente_desde TEXT NOT NULL,
    creado_por TEXT REFERENCES usuario (id),
    creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    motivo TEXT,
    CONSTRAINT precio_no_negativo CHECK (precio_centavos >= 0)
  )`,
  `CREATE INDEX IF NOT EXISTS precio_cliente_material_vigente_idx
    ON precio (cliente_id, material_id, vigente_desde DESC)`,
  `CREATE TABLE IF NOT EXISTS dispositivo (
    id TEXT PRIMARY KEY NOT NULL,
    nombre TEXT NOT NULL,
    tipo TEXT NOT NULL,
    usuario_id TEXT REFERENCES usuario (id),
    ultima_sync TEXT,
    CONSTRAINT dispositivo_tipo_valido CHECK (tipo in ('escritorio', 'movil'))
  )`,
  `CREATE TABLE IF NOT EXISTS comprobante (
    id TEXT PRIMARY KEY NOT NULL,
    tipo TEXT NOT NULL,
    origen TEXT NOT NULL,
    serie TEXT NOT NULL,
    numero INTEGER NOT NULL,
    fecha TEXT NOT NULL,
    proveedor_id TEXT REFERENCES proveedor (id),
    proveedor_nombre TEXT,
    usuario_id TEXT REFERENCES usuario (id),
    dispositivo_id TEXT REFERENCES dispositivo (id),
    estado TEXT NOT NULL DEFAULT 'vigente',
    motivo_anulacion TEXT,
    anulado_en TEXT,
    corrige_a TEXT REFERENCES comprobante (id),
    reemplazada_por TEXT REFERENCES comprobante (id),
    anticipo_aplicado_centavos INTEGER NOT NULL DEFAULT 0,
    total_centavos INTEGER NOT NULL,
    observaciones TEXT,
    creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT comprobante_serie_numero_unico UNIQUE (serie, numero),
    CONSTRAINT comprobante_tipo_valido CHECK (tipo in ('compra', 'venta')),
    CONSTRAINT comprobante_origen_valido CHECK (origen in ('empresa', 'sucursal')),
    CONSTRAINT comprobante_serie_valida CHECK (serie in ('C', 'T', 'V')),
    CONSTRAINT comprobante_estado_valido CHECK (estado in ('vigente', 'anulada')),
    CONSTRAINT comprobante_total_no_negativo CHECK (total_centavos >= 0),
    CONSTRAINT comprobante_anticipo_en_rango CHECK (
      anticipo_aplicado_centavos >= 0 and anticipo_aplicado_centavos <= total_centavos
    ),
    CONSTRAINT comprobante_anulacion_completa CHECK (
      estado <> 'anulada' or (
        motivo_anulacion is not null and trim(motivo_anulacion) <> '' and anulado_en is not null
      )
    ),
    CONSTRAINT comprobante_sucursal_aplica_entero CHECK (
      origen <> 'sucursal' or (
        proveedor_id is not null and anticipo_aplicado_centavos = total_centavos
      )
    )
  )`,
  `CREATE INDEX IF NOT EXISTS comprobante_fecha_idx ON comprobante (fecha)`,
  `CREATE INDEX IF NOT EXISTS comprobante_proveedor_idx ON comprobante (proveedor_id)`,
  `CREATE INDEX IF NOT EXISTS comprobante_origen_estado_idx ON comprobante (origen, estado)`,
  `CREATE TABLE IF NOT EXISTS comprobante_item (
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
  )`,
  `CREATE INDEX IF NOT EXISTS comprobante_item_comprobante_idx
    ON comprobante_item (comprobante_id)`,
  `CREATE INDEX IF NOT EXISTS comprobante_item_material_idx
    ON comprobante_item (material_id)`,
  `CREATE TABLE IF NOT EXISTS comprobante_item_pesada (
    id TEXT PRIMARY KEY NOT NULL,
    item_id TEXT NOT NULL REFERENCES comprobante_item (id),
    peso REAL NOT NULL,
    tara REAL NOT NULL DEFAULT 0,
    CONSTRAINT pesada_peso_no_negativo CHECK (peso >= 0),
    CONSTRAINT pesada_tara_no_negativa CHECK (tara >= 0),
    CONSTRAINT pesada_tara_menor_igual_peso CHECK (tara <= peso)
  )`,
  `CREATE INDEX IF NOT EXISTS comprobante_item_pesada_item_idx
    ON comprobante_item_pesada (item_id)`,
  `CREATE TABLE IF NOT EXISTS comprobante_pago (
    id TEXT PRIMARY KEY NOT NULL,
    comprobante_id TEXT NOT NULL REFERENCES comprobante (id),
    medio TEXT NOT NULL DEFAULT 'efectivo',
    monto_centavos INTEGER NOT NULL,
    CONSTRAINT comprobante_pago_medio_valido CHECK (medio in ('efectivo')),
    CONSTRAINT comprobante_pago_monto_no_negativo CHECK (monto_centavos >= 0)
  )`,
  `CREATE INDEX IF NOT EXISTS comprobante_pago_comprobante_idx
    ON comprobante_pago (comprobante_id)`,
  `CREATE TABLE IF NOT EXISTS adjunto (
    id TEXT PRIMARY KEY NOT NULL,
    comprobante_id TEXT NOT NULL REFERENCES comprobante (id),
    tipo TEXT NOT NULL,
    nombre TEXT NOT NULL,
    mime TEXT NOT NULL,
    tamano INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    clave_storage TEXT NOT NULL,
    subido_por TEXT REFERENCES usuario (id),
    subido_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT adjunto_tipo_valido CHECK (tipo in ('foto', 'pdf', 'excel')),
    CONSTRAINT adjunto_tamano_no_negativo CHECK (tamano >= 0)
  )`,
  `CREATE INDEX IF NOT EXISTS adjunto_comprobante_idx ON adjunto (comprobante_id)`,
  `CREATE TABLE IF NOT EXISTS ajuste_inventario (
    id TEXT PRIMARY KEY NOT NULL,
    material_id TEXT NOT NULL REFERENCES material (id),
    fecha TEXT NOT NULL,
    cantidad_gramos INTEGER NOT NULL,
    tipo TEXT NOT NULL,
    nota TEXT,
    usuario_id TEXT REFERENCES usuario (id),
    dispositivo_id TEXT REFERENCES dispositivo (id),
    CONSTRAINT ajuste_inventario_tipo_valido CHECK (tipo in ('inicial'))
  )`,
  `CREATE INDEX IF NOT EXISTS ajuste_inventario_material_fecha_idx
    ON ajuste_inventario (material_id, fecha)`,
  `CREATE TABLE IF NOT EXISTS movimiento_anticipo (
    id TEXT PRIMARY KEY NOT NULL,
    proveedor_id TEXT NOT NULL REFERENCES proveedor (id),
    fecha TEXT NOT NULL,
    tipo TEXT NOT NULL,
    monto_centavos INTEGER NOT NULL,
    comprobante_id TEXT REFERENCES comprobante (id),
    nota TEXT,
    usuario_id TEXT REFERENCES usuario (id),
    dispositivo_id TEXT REFERENCES dispositivo (id),
    CONSTRAINT movimiento_anticipo_tipo_valido CHECK (tipo in ('entrega', 'aplicacion', 'reverso')),
    CONSTRAINT movimiento_anticipo_monto_no_negativo CHECK (monto_centavos >= 0),
    CONSTRAINT movimiento_anticipo_aplicacion_con_comprobante CHECK (
      tipo = 'entrega' or comprobante_id is not null
    )
  )`,
  `CREATE INDEX IF NOT EXISTS movimiento_anticipo_proveedor_fecha_idx
    ON movimiento_anticipo (proveedor_id, fecha)`,
  `CREATE TABLE IF NOT EXISTS movimiento_prestamo (
    id TEXT PRIMARY KEY NOT NULL,
    proveedor_id TEXT NOT NULL REFERENCES proveedor (id),
    fecha TEXT NOT NULL,
    tipo TEXT NOT NULL,
    monto_centavos INTEGER NOT NULL,
    comprobante_id TEXT REFERENCES comprobante (id),
    nota TEXT,
    usuario_id TEXT REFERENCES usuario (id),
    dispositivo_id TEXT REFERENCES dispositivo (id),
    CONSTRAINT movimiento_prestamo_tipo_valido CHECK (tipo in ('prestamo', 'abono', 'reverso')),
    CONSTRAINT movimiento_prestamo_monto_positivo CHECK (monto_centavos > 0),
    CONSTRAINT movimiento_prestamo_abono_con_comprobante CHECK (
      tipo = 'prestamo' or comprobante_id is not null
    )
  )`,
  `CREATE INDEX IF NOT EXISTS movimiento_prestamo_proveedor_fecha_idx
    ON movimiento_prestamo (proveedor_id, fecha)`,
  `CREATE TABLE IF NOT EXISTS rango_numeracion (
    id TEXT PRIMARY KEY NOT NULL,
    serie TEXT NOT NULL,
    dispositivo_id TEXT NOT NULL REFERENCES dispositivo (id),
    desde INTEGER NOT NULL,
    hasta INTEGER NOT NULL,
    siguiente INTEGER NOT NULL,
    reservado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT rango_numeracion_serie_valida CHECK (serie in ('C', 'T', 'V')),
    CONSTRAINT rango_numeracion_rango_valido CHECK (desde <= hasta),
    CONSTRAINT rango_numeracion_siguiente_valido CHECK (siguiente >= desde)
  )`,
  `CREATE INDEX IF NOT EXISTS rango_numeracion_serie_idx ON rango_numeracion (serie)`,
  `CREATE TABLE IF NOT EXISTS auditoria (
    id TEXT PRIMARY KEY NOT NULL,
    usuario_id TEXT REFERENCES usuario (id),
    accion TEXT NOT NULL,
    entidad TEXT NOT NULL,
    entidad_id TEXT NOT NULL,
    antes TEXT,
    despues TEXT,
    cuando TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`,
  `CREATE INDEX IF NOT EXISTS auditoria_entidad_idx
    ON auditoria (entidad, entidad_id, cuando)`,
  `CREATE TABLE IF NOT EXISTS parametro (
    clave TEXT PRIMARY KEY NOT NULL,
    valor TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cambio (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    entidad TEXT NOT NULL,
    entidad_id TEXT NOT NULL,
    operacion TEXT NOT NULL,
    payload TEXT NOT NULL,
    server_ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT cambio_operacion_valida CHECK (operacion in ('upsert', 'delete'))
  )`,
  `CREATE INDEX IF NOT EXISTS cambio_entidad_idx ON cambio (entidad, entidad_id)`,
  `CREATE TABLE IF NOT EXISTS outbox (
    op_id TEXT PRIMARY KEY NOT NULL,
    entidad TEXT NOT NULL,
    entidad_id TEXT NOT NULL,
    operacion TEXT NOT NULL,
    payload TEXT NOT NULL,
    creado_en TEXT NOT NULL,
    intentos INTEGER NOT NULL DEFAULT 0,
    ultimo_error TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS outbox_creado_en_idx ON outbox (creado_en)`,
  `CREATE TABLE IF NOT EXISTS sync_cursor (
    nombre TEXT PRIMARY KEY NOT NULL,
    valor INTEGER NOT NULL
  )`,
]
