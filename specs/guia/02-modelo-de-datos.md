# 02 — Modelo de datos

Dos bases con el mismo modelo lógico: **PostgreSQL 16** en el servidor (verdad central) y
**SQLite** en cada dispositivo (copia local para trabajar sin internet). La demo usa datos
fijos en memoria; este documento es el modelo objetivo.

## Convenciones

- **IDs**: UUIDv7 generados en el dispositivo (ordenables en el tiempo). El servidor acepta
  IDs generados afuera y es idempotente por id.
- **Fechas**: `timestamptz` en UTC (ISO 8601); la app muestra hora local (Nicaragua, UTC−6).
- **Plata**: `integer` en **centavos** (`*_centavos`). **Pesos**: `numeric(12,1)` en la unidad
  del material (hasta un decimal); `gramos` `integer`. Nunca `float`/`double` para plata.
- **Enums** como texto validado con Zod (evita migraciones raras de enums en PG).
- **Catálogo**: bajas lógicas con `activo`; nunca se borra un registro con historia.
- **Código en inglés**; nombres visibles en español.

## Tablas del servidor (PostgreSQL)

### Catálogo y accesos

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `sucursal` | `id`, `nombre`, `direccion`, `telefono`, `activo` | Nace con una fila ("casa central"). CrisMetal es la fila de sucursal-taller. |
| `usuario` | `id`, `nombre`, `usuario` (único), `email`, `password_hash`, `rol` (`operadora`\|`jefe`\|`admin`), `activo`, `creado_en` | La operadora del mostrador no tiene login (dispositivo de confianza). El socio sí. |
| `material` | `id`, `codigo`, `nombre` (único), `unidad` (`lb`\|`kg`), `activo`, `creado_en` | Arranca con los 13 del talonario. |
| `proveedor` | `id`, `nombre`, `es_general` (bool), `es_sucursal` (bool), `telefono`, `notas`, `activo`, `creado_en` | Uno solo con `es_general` (Cliente común). Uno con `es_sucursal` (Tipitapa). |
| `precio` | `id`, `cliente_id` (`proveedor.id`), `material_id`, `precio_centavos`, `vigente_desde`, `creado_por`, `creado_en`, `motivo` | **Append-only**. Rige el más reciente con `vigente_desde <= momento`. `cliente_id` = `general` para la lista general; `= sucursal` para CrisMetal. |

### Documentos

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `comprobante` | `id`, `tipo` (`compra`\|`venta`), `origen` (`empresa`\|`sucursal`), `serie` (`C`\|`T`\|`V`), `numero`, `fecha`, `proveedor_id` (null en venta), `proveedor_nombre` (copia), `usuario_id`, `dispositivo_id`, `estado` (`vigente`\|`anulada`), `motivo_anulacion`, `anulado_en`, `corrige_a` (self), `reemplazada_por` (self), `anticipo_aplicado_centavos`, `total_centavos`, `observaciones`, `creado_en` | `unique (serie, numero)`. Compras de empresa: `serie='C'`; sucursal: `serie='T'`, `origen='sucursal'`; ventas: `serie='V'`. |
| `comprobante_item` | `id`, `comprobante_id`, `material_id`, `nombre_material` (copia), `unidad` (copia), `precio_centavos` (aplicado), `cantidad`, `subtotal_centavos`, `orden` | `cantidad` = neto total del material (en `unidad`). |
| `comprobante_item_pesada` | `id`, `item_id`, `peso`, `tara` | Solo compras. Neto se deriva (`peso − tara`). |
| `comprobante_pago` | `id`, `comprobante_id`, `medio` (`efectivo`), `monto_centavos` | Hoy siempre efectivo; la tabla queda para el futuro. |
| `adjunto` | `id`, `comprobante_id`, `tipo` (`foto`\|`pdf`\|`excel`), `nombre`, `mime`, `tamano`, `sha256`, `clave_storage`, `subido_por`, `subido_en` | El binario vive en object storage (disco local / MinIO), nunca en PG. |

### Inventario y cuenta

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `ajuste_inventario` | `id`, `material_id`, `fecha`, `cantidad_gramos` (entero, con signo), `tipo` (`inicial`), `nota`, `usuario_id`, `dispositivo_id` | Inventario inicial. El resto del libro se **deriva** de comprobantes. |
| `movimiento_anticipo` | `id`, `proveedor_id`, `fecha`, `tipo` (`entrega`\|`aplicacion`\|`reverso`), `monto_centavos`, `comprobante_id` (null en entrega), `nota`, `usuario_id`, `dispositivo_id` | Clientes y sucursal comparten tabla; la sucursal usa `proveedor_id = sucursal`. |

**El libro de inventario no se guarda como contador**: se deriva (compras vigentes `+`,
ventas `−`, ajustes `+`, anulación de compra `−` y su reverso se registra como evento de
anulación). El servidor expone la vista `movimiento_inventario` derivada; el stock es
`SUM`.

### Infraestructura

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `dispositivo` | `id`, `nombre`, `tipo` (`escritorio`\|`movil`), `usuario_id`, `ultima_sync` | |
| `rango_numeracion` | `id`, `serie` (`C`\|`T`\|`V`), `dispositivo_id`, `desde`, `hasta`, `siguiente`, `reservado_en` | Rangos de números reservados por dispositivo (R10). |
| `auditoria` | `id`, `usuario_id`, `accion`, `entidad`, `entidad_id`, `antes` (jsonb), `despues` (jsonb), `cuando` | Append-only. Cambios de precio, anulaciones, altas de usuario, etc. |
| `parametro` | `clave` (pk), `valor` (jsonb) | Configuración: `inicializado=true`, reglas de redondeo, etc. |
| `cambio` | `seq` (bigserial pk), `entidad`, `entidad_id`, `operacion` (`upsert`\|`delete`), `payload` (jsonb), `server_ts` | Bitácora para el `pull` de los dispositivos (cursor = `seq`). |

## Base local del dispositivo (SQLite)

Mismas tablas del dominio (material, proveedor, precio, comprobante, items, pesadas,
movimiento_anticipo, ajuste_inventario, parametro) + dos tablas de sincronización:

| Tabla local | Columnas | Para qué |
| --- | --- | --- |
| `outbox` | `op_id`, `entidad`, `entidad_id`, `operacion`, `payload`, `creado_en`, `intentos`, `ultimo_error` | Cola de cambios locales aún no confirmados por el servidor |
| `sync_cursor` | `nombre`, `valor` | Último `seq` aplicado del servidor |

- Toda escritura local va en una transacción: se guarda el registro **y** se encola el `op_id`
  en `outbox`. El `op_id` (uuid) hace el push idempotente.
- Al recibir el `pull`, el dispositivo aplica los `cambio` con `seq > cursor` y avanza el
  cursor (en la misma transacción).
- El **borrador** de compra (pestañas abiertas) no es dato de negocio: se guarda en
  `localStorage`/tabla local sin sincronizar.

## Reglas de consistencia (validaciones de servidor)

- `comprobante.total_centavos = SUM(item.subtotal_centavos)`.
- `item.subtotal_centavos = round(item.cantidad * item.precio_centavos)` (half-up).
- `item.cantidad = SUM(pesada.peso − pesada.tara)` (compras; en ventas no hay pesadas y la
  cantidad es directa).
- `peso` y `tara` con hasta un decimal ≥ 0 (`numeric(12,1)`); `tara <= peso`.
- `comprobante.estado = 'anulada'` ⇒ `motivo_anulacion` no vacío y `anulado_en` presente.
- `origen='sucursal'` ⇒ `proveedor_id` es el de la sucursal y `anticipo_aplicado_centavos =
  total_centavos` (la compra se aplica entera a la cuenta, R12).
- Ventas: `origen='empresa'`, `proveedor_id` null; el stock no puede quedar negativo (se
  valida al sincronizar; ver 10-pendientes sobre ventas offline).
- Un `precio` nuevo con la misma clave (cliente, material) solo cambia el vigente: no se
  borra el anterior.
- Un comprobante anulado no se vuelve a anular; una corrección es un comprobante nuevo con
  `corrige_a` = la anulada y la anulada queda con `reemplazada_por`.
- Los totales se guardan en centavos; ningún cálculo en coma flotante.

## Índices relevantes

- `comprobante (serie, numero)` único; `comprobante (fecha)`; `comprobante (proveedor_id)`;
  `comprobante (origen, estado)`.
- `comprobante_item (comprobante_id)`; `comprobante_item (material_id)`.
- `precio (cliente_id, material_id, vigente_desde DESC)`.
- `movimiento_anticipo (proveedor_id, fecha)`.
- `ajuste_inventario (material_id, fecha)`.
- `cambio (seq)` pk (se usa como cursor).
- `outbox (creado_en)` (solo local).

## Datos iniciales (seed)

1. Sucursal "casa central" (y fila CrisMetal si se modela como sucursal-taller).
2. Los 13 materiales del talonario: Cobre No. 2, Cobre No. 1, Bronce, Lata, Radiador Latón,
   Condensador, Acero Inoxidable, Aluminio Mixto, Hierro, Alambre, Batería, Hule, Litografía.
3. Proveedor `general` ("Cliente común", `es_general=true`).
4. Proveedor de la sucursal: **Tipitapa** (`es_sucursal=true`).
5. Precios generales (por libra): Cobre No. 2 C$ 10.00, Cobre No. 1 C$ 12.00, Bronce C$ 8.50,
   Lata C$ 2.00, Radiador Latón C$ 5.50, Condensador C$ 3.50, Acero Inoxidable C$ 3.00,
   Aluminio Mixto C$ 2.50, Hierro C$ 1.00, Alambre C$ 2.00, Batería C$ 1.50, Hule C$ 0.50,
   Litografía C$ 0.25.
6. Precios de la **sucursal** (lista propia): Cobre No. 2 C$ 8.50, Cobre No. 1 C$ 10.00,
   Bronce C$ 7.00, Lata C$ 1.60, Radiador Latón C$ 4.50, Condensador C$ 3.00, Acero Inoxidable
   C$ 2.50, Aluminio Mixto C$ 2.00, Hierro C$ 0.80, Alambre C$ 1.60, Batería C$ 1.20, Hule
   C$ 0.40, Litografía C$ 0.20.
7. `usuario admin`/`jefe` creado por el asistente de instalación (contraseña la elige el
   socio). `parametro.inicializado = true` al terminar: el asistente **no vuelve a correr**.
8. Contadores de serie: próxima compra empresa `1`, sucursal `1`, venta `1`.

## Herramientas

- **Drizzle ORM + Drizzle Kit**: un esquema para Postgres (`api`) y otro para SQLite
  (paquete de datos de escritorio/móvil); migraciones versionadas en el repo.
- **Reglas puras** (neto, redondeo, precio efectivo, promedio, saldo) en `packages/shared`
  con Zod, usadas por API y dispositivos. Los tests de `packages/shared` son la red de
  seguridad de los números.

## Lo que está hecho en la demo

- Todas las reglas existen implementadas en `frontend/src/lib/calc.ts` (funciones puras) y
  el estado de ejemplo del modelo en `frontend/src/data/mock.ts`. Al conectar el backend,
  `calc.ts` se muda a `packages/shared` y la demo pasa a leer SQLite.

## Lo que falta

- Esquema Drizzle + migración + seeds de **PostgreSQL**: hechos en `api`
  (`src/db/schema.ts`, `drizzle/0000_*.sql`, `src/db/seed.ts`; ver `odd/tasks/api-base.md`).
  El seed crea la sucursal "Casa central", los 13 materiales, "Cliente común" (`es_general`),
  "Tipitapa" (`es_sucursal`), las dos listas de precios, `parametro.inicializado = true` y los
  contadores de numeración en `parametro.numeracion`. El usuario admin/jefe lo crea el
  asistente de instalación (spec 08).
- Esquema Drizzle y migraciones de **SQLite** para escritorio y móvil.
- Vista derivada de `movimiento_inventario` y validaciones de servidor (endpoints, spec 03).
- Los ids de las filas creadas por el servidor son UUID; el proveedor general y el de sucursal
  se resuelven por sus banderas (`es_general` / `es_sucursal`), no por el literal `'general'`
  que usaba la demo.
