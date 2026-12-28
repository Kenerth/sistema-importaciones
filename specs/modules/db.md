# Módulo Base de datos

> **Estado:** no existe todavía esquema ni migraciones en código. El modelo documentado proviene del contrato escrito de datos; las reglas puras que operan sobre estos datos están implementadas y probadas en el paquete compartido.

## Motor y migraciones

- **Dos motores con el mismo modelo lógico:** PostgreSQL 16 en el servidor y SQLite por dispositivo.
- **Herramientas previstas:** Drizzle ORM/Kit para ambos motores, con migraciones versionadas. Estado: pendiente.
- **Semillas (seeds):** sucursal casa central; 13 materiales en orden; proveedor `general` "Cliente común"; proveedor sucursal Tipitapa (`es_sucursal`); precios generales y precios propios de sucursal; usuario admin/jefe creado por el instalador; `parametro.inicializado = true`; contadores de serie en `next = 1`.
- **Comandos reales hoy:** `pnpm test` corre las pruebas de reglas compartidas; no hay comandos de migración aún.

## Modelo de datos

Convenciones globales del modelo: id UUIDv7 generado en el cliente (idempotencia por id); timestamps en UTC mostrados en UTC−6; dinero en centavos enteros (`*_centavos`); pesos enteros (incluido `gramos`); enums como texto + Zod; borrado lógico con `activo`; nunca coma flotante.

### Organización y usuarios

#### `sucursal`

**Propósito:** identidad de la casa central (y, si se modela como fila, del sub-acopio).

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `nombre` | texto | No | — | — |
| `direccion` | texto | Sí | — | — |
| `telefono` | texto | Sí | — | — |
| `activo` | booleano | No | `true` | Borrado lógico |

**Relaciones:** referenciada implícitamente por la contabilidad de empresa. **Índices:** no documentados.

#### `usuario`

**Propósito:** operadores, jefe y administrador del sistema.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `nombre` | texto | No | — | — |
| `usuario` | texto | No | — | Único |
| `email` | texto | Sí | — | — |
| `password_hash` | texto | No | — | argon2id |
| `rol` | texto | No | — | `operadora` \| `jefe` \| `admin` |
| `activo` | booleano | No | `true` | Borrado lógico |
| `creado_en` | timestamp UTC | No | — | — |

**Relaciones:** referenciada por `comprobante.usuario_id`, `ajuste_inventario.usuario_id`, `movimiento_anticipo.usuario_id`, `dispositivo.usuario_id`, `auditoria.usuario_id`. **Índices:** unicidad de `usuario`.

#### `dispositivo`

**Propósito:** PC del mostrador y teléfonos vinculados.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `nombre` | texto | No | — | — |
| `tipo` | texto | No | — | `escritorio` \| `movil` |
| `usuario_id` | uuid | No | — | FK a `usuario.id` |
| `ultima_sync` | timestamp UTC | Sí | — | — |

**Relaciones:** pertenece a `usuario`; referenciado por `comprobante.dispositivo_id`, `ajuste_inventario.dispositivo_id`, `movimiento_anticipo.dispositivo_id`, `rango_numeracion.dispositivo_id`. **Índices:** no documentados.

#### `parametro`

**Propósito:** configuración clave/valor del sistema.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `clave` | texto | No | — | PK |
| `valor` | jsonb | No | — | — |

**Notas:** guarda `inicializado` y los parámetros de impresora (nombre, ancho 80/58, copias, codepage).

#### `auditoria`

**Propósito:** registro append-only de acciones sobre entidades.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `usuario_id` | uuid | No | — | FK a `usuario.id` |
| `accion` | texto | No | — | — |
| `entidad` | texto | No | — | — |
| `entidad_id` | uuid | No | — | — |
| `antes` | jsonb | Sí | — | — |
| `despues` | jsonb | Sí | — | — |
| `cuando` | timestamp UTC | No | — | — |

**Notas:** solo inserción, nunca actualización ni borrado.

### Catálogo y precios

#### `material`

**Propósito:** metales/no ferrosos que se compran, venden y miden en inventario.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `codigo` | texto | No | — | Derivado de las 3 primeras letras del nombre en mayúscula |
| `nombre` | texto | No | — | Único |
| `unidad` | texto | No | — | `lb` \| `kg` |
| `activo` | booleano | No | `true` | Borrado lógico |
| `creado_en` | timestamp UTC | No | — | — |

**Relaciones:** referenciado por `precio.material_id`, `comprobante_item.material_id`, `ajuste_inventario.material_id`. **Índices:** unicidad de `nombre`. **Notas:** el seed arranca con 13 materiales en orden fijo.

#### `precio`

**Propósito:** versiones append-only del precio de un material para un cliente o la sucursal.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `cliente_id` | uuid | No | — | FK a `proveedor.id`; incluye `general` y `sucursal` |
| `material_id` | uuid | No | — | FK a `material.id` |
| `precio_centavos` | entero | No | — | Centavos |
| `vigente_desde` | timestamp UTC | No | — | Rige el más reciente anterior al momento |
| `creado_por` | uuid | No | — | FK a `usuario.id` |
| `creado_en` | timestamp UTC | No | — | — |
| `motivo` | texto | Sí | — | — |

**Relaciones:** pertenece a `proveedor` (cliente) y `material`. **Índices:** `(cliente_id, material_id, vigente_desde DESC)`. **Notas:** append-only, nunca se edita una versión.

### Terceros

#### `proveedor`

**Propósito:** clientes/proveedores de compra; incluye el cliente genérico "Cliente común" y la sucursal Tipitapa.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7; "general" y "sucursal" son ids fijos en el cliente |
| `nombre` | texto | No | — | — |
| `es_general` | booleano | No | `false` | Solo un proveedor general |
| `es_sucursal` | booleano | No | `false` | Solo un proveedor sucursal (Tipitapa) |
| `telefono` | texto | Sí | — | — |
| `notas` | texto | Sí | — | — |
| `activo` | booleano | No | `true` | Borrado lógico |
| `creado_en` | timestamp UTC | No | — | — |

**Relaciones:** referenciado por `precio.cliente_id`, `comprobante.proveedor_id`, `movimiento_anticipo.proveedor_id`. **Índices:** no documentados. **Notas:** la sucursal queda excluida de Clientes, matriz de precios y promedio, y tiene lista de precios propia sin herencia de la general.

### Comprobantes

#### `comprobante`

**Propósito:** cabecera inmutable de compras de empresa, compras de sucursal y ventas.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7, idempotencia por id |
| `tipo` | texto | No | — | `compra` \| `venta` |
| `origen` | texto | No | `empresa` | `empresa` \| `sucursal` |
| `serie` | texto | No | — | `C` \| `T` \| `V` |
| `numero` | entero | No | — | Único junto a `serie`; 5 dígitos, `V-` y `T-` con prefijo visual |
| `fecha` | timestamp UTC | No | — | Fecha del documento |
| `proveedor_id` | uuid | Sí | — | FK a `proveedor.id`; `null` en venta |
| `proveedor_nombre` | texto | No | — | Copia del nombre al emitir |
| `usuario_id` | uuid | No | — | FK a `usuario.id` |
| `dispositivo_id` | uuid | No | — | FK a `dispositivo.id` |
| `estado` | texto | No | `vigente` | `vigente` \| `anulada` |
| `motivo_anulacion` | texto | Sí | — | Obligatorio si `estado = anulada` |
| `anulado_en` | timestamp UTC | Sí | — | Obligatorio si `estado = anulada` |
| `corrige_a` | uuid | Sí | — | FK a `comprobante.id` |
| `reemplazada_por` | uuid | Sí | — | FK a `comprobante.id` |
| `anticipo_aplicado_centavos` | entero | No | `0` | En sucursal igual al total |
| `total_centavos` | entero | No | — | Suma de subtotales |
| `observaciones` | texto | Sí | — | — |
| `creado_en` | timestamp UTC | No | — | — |

**Relaciones:** tiene muchos `comprobante_item`, `comprobante_pago`, `adjunto`; se referencia a sí mismo por `corrige_a`/`reemplazada_por`. **Índices:** único `(serie, numero)`; `fecha`; `proveedor_id`; `(origen, estado)`. **Notas:** inmutable: se anula con motivo o se corrige con anulación + nuevo vinculado; `origen = sucursal` exige proveedor sucursal y `anticipo_aplicado = total`; ventas siempre `origen = empresa`, sin proveedor.

#### `comprobante_item`

**Propósito:** línea de material del comprobante con precio aplicado copiado.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `comprobante_id` | uuid | No | — | FK a `comprobante.id` |
| `material_id` | uuid | No | — | FK a `material.id` |
| `nombre_material` | texto | No | — | Copia del nombre |
| `unidad` | texto | No | — | Copia de la unidad |
| `precio_centavos` | entero | No | — | Precio aplicado |
| `cantidad` | entero | No | — | Para compra = suma de netos de pesadas |
| `subtotal_centavos` | entero | No | — | `cantidad × precio` redondeado half-up |
| `orden` | entero | No | — | Orden del talonario |

**Relaciones:** pertenece a `comprobante`; tiene muchas `comprobante_item_pesada`. **Índices:** `comprobante_id`, `material_id`.

#### `comprobante_item_pesada`

**Propósito:** pesada individual (peso y tara) de una línea de compra.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `item_id` | uuid | No | — | FK a `comprobante_item.id` |
| `peso` | entero | No | — | Entero ≥ 0 en la unidad del material |
| `tara` | entero | No | — | Entero ≥ 0, ≤ `peso` |

**Notas:** el neto `peso − tara` no se guarda, se deriva; si `tara > peso` la pesada es inválida.

#### `comprobante_pago`

**Propósito:** líneas de pago del comprobante.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `comprobante_id` | uuid | No | — | FK a `comprobante.id` |
| `medio` | texto | No | — | `efectivo` (único valor documentado) |
| `monto_centavos` | entero | No | — | — |

**Notas:** el pago mixto (anticipo aplicado + efectivo) se imprime en el comprobante.

#### `adjunto`

**Propósito:** metadatos de archivos adjuntos a un comprobante; el binario vive en almacenamiento de objetos.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `comprobante_id` | uuid | No | — | FK a `comprobante.id` |
| `tipo` | texto | No | — | `foto` \| `pdf` \| `excel` |
| `nombre` | texto | No | — | — |
| `mime` | texto | No | — | jpg, png, webp, pdf |
| `tamano` | entero | No | — | Máximo 10 MB |
| `sha256` | texto | No | — | — |
| `clave_storage` | texto | No | — | Clave del objeto en almacenamiento |
| `subido_por` | uuid | No | — | FK a `usuario.id` |
| `subido_en` | timestamp UTC | No | — | — |

**Relaciones:** pertenece a `comprobante`.

### Inventario y anticipos

#### `ajuste_inventario`

**Propósito:** único origen directo de entradas de inventario (por ahora inventario inicial); el resto del libro se deriva de comprobantes.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `material_id` | uuid | No | — | FK a `material.id` |
| `fecha` | timestamp UTC | No | — | — |
| `cantidad_gramos` | entero | No | — | Con signo; positivo para `inicial` |
| `tipo` | texto | No | — | `inicial` |
| `nota` | texto | Sí | — | — |
| `usuario_id` | uuid | No | — | FK a `usuario.id` |
| `dispositivo_id` | uuid | No | — | FK a `dispositivo.id` |

**Índices:** `(material_id, fecha)`. **Notas:** no cuenta como compra ni entra en invertido/promedio. El libro completo se expone como vista derivada `movimiento_inventario` y el stock es su suma.

#### `movimiento_anticipo`

**Propósito:** libro de anticipos de clientes y de la sucursal.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `proveedor_id` | uuid | No | — | FK a `proveedor.id` |
| `fecha` | timestamp UTC | No | — | — |
| `tipo` | texto | No | — | `entrega` \| `aplicacion` \| `reverso` |
| `monto_centavos` | entero | No | — | — |
| `comprobante_id` | uuid | Sí | — | `null` en `entrega` |
| `nota` | texto | Sí | — | — |
| `usuario_id` | uuid | No | — | FK a `usuario.id` |
| `dispositivo_id` | uuid | No | — | FK a `dispositivo.id` |

**Relaciones:** pertenece a `proveedor`; `comprobante_id` referencia al comprobante en `aplicacion`/`reverso`. **Índices:** `(proveedor_id, fecha)`. **Notas:** saldo cliente = `entregas + reversos − aplicaciones`; saldo sucursal = `entregas − compras vigentes`.

### Sincronización y numeración

#### `rango_numeracion`

**Propósito:** rangos de números reservados a un dispositivo para emitir sin conexión.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `id` | uuid | No | — | UUIDv7 |
| `serie` | texto | No | — | `C` \| `T` \| `V` |
| `dispositivo_id` | uuid | No | — | FK a `dispositivo.id` |
| `desde` | entero | No | — | — |
| `hasta` | entero | No | — | — |
| `siguiente` | entero | No | — | — |
| `reservado_en` | timestamp UTC | No | — | — |

**Notas:** el número se asigna al emitir, no al crear el borrador.

#### `cambio`

**Propósito:** bitácora de cambios para el `pull` incremental.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `seq` | bigserial | No | autoincremento | PK; cursor de `pull` |
| `entidad` | texto | No | — | — |
| `entidad_id` | uuid | No | — | — |
| `operacion` | texto | No | — | `upsert` \| `delete` |
| `payload` | jsonb | No | — | — |
| `server_ts` | timestamp UTC | No | — | — |

**Índices:** `seq`.

#### `outbox` (solo SQLite local)

**Propósito:** cola local de operaciones pendientes de subir.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `op_id` | uuid | No | — | UUIDv7 |
| `entidad` | texto | No | — | — |
| `entidad_id` | uuid | No | — | — |
| `operacion` | texto | No | — | — |
| `payload` | jsonb/texto | No | — | — |
| `creado_en` | timestamp UTC | No | — | — |
| `intentos` | entero | No | `0` | — |
| `ultimo_error` | texto | Sí | — | Se conserva si falla |

**Índices:** `creado_en`. **Notas:** se escribe en la misma transacción local que el registro.

#### `sync_cursor` (solo SQLite local)

**Propósito:** guardar el último `seq` aplicado desde el servidor.

| Columna | Tipo | Nulable | Default | Restricciones / notas |
| --- | --- | --- | --- | --- |
| `nombre` | texto | No | — | Clave del cursor |
| `valor` | entero | No | — | Último `seq` aplicado |

**Notas:** el `pull` aplica los cambios con `seq > cursor` de forma atómica.

## Relaciones

- `precio` pertenece a `proveedor` (cliente) y a `material`; un `proveedor` tiene muchos `precio`; un `material` tiene muchos `precio`.
- `comprobante` pertenece a `proveedor` (en compras), `usuario` y `dispositivo`; un `comprobante` tiene muchos `comprobante_item`, `comprobante_pago` y `adjunto`.
- `comprobante` se referencia a sí mismo: `corrige_a` (documento anterior) y `reemplazada_por` (documento nuevo).
- `comprobante_item` pertenece a `comprobante` y a `material`; tiene muchas `comprobante_item_pesada`.
- `comprobante_item_pesada` pertenece a `comprobante_item`.
- `adjunto` pertenece a `comprobante` y a `usuario` (`subido_por`).
- `ajuste_inventario` pertenece a `material`, `usuario` y `dispositivo`.
- `movimiento_anticipo` pertenece a `proveedor`, `usuario` y `dispositivo`; puede referenciar un `comprobante` (`aplicacion`/`reverso`).
- `rango_numeracion` pertenece a `dispositivo`.
- `auditoria` pertenece a `usuario`.
- `dispositivo` pertenece a `usuario`.

## Enums

| Enum | Valores | Dónde se usa |
| --- | --- | --- |
| `usuario.rol` | `operadora`, `jefe`, `admin` | `usuario.rol`; matriz de permisos |
| `material.unidad` | `lb`, `kg` | `material.unidad`, `comprobante_item.unidad` |
| `comprobante.tipo` | `compra`, `venta` | `comprobante.tipo` |
| `comprobante.origen` | `empresa`, `sucursal` | `comprobante.origen` |
| `comprobante.serie` | `C`, `T`, `V` | `comprobante.serie`, `rango_numeracion.serie` |
| `comprobante.estado` | `vigente`, `anulada` | `comprobante.estado` |
| `comprobante_pago.medio` | `efectivo` | `comprobante_pago.medio` |
| `adjunto.tipo` | `foto`, `pdf`, `excel` | `adjunto.tipo` |
| `ajuste_inventario.tipo` | `inicial` | `ajuste_inventario.tipo` |
| `movimiento_anticipo.tipo` | `entrega`, `aplicacion`, `reverso` | `movimiento_anticipo.tipo` |
| `dispositivo.tipo` | `escritorio`, `movil` | `dispositivo.tipo` |
| `cambio.operacion` | `upsert`, `delete` | `cambio.operacion` |
| `ClaseMovimiento` (derivado en memoria) | `compra`, `venta`, `anulacion-compra`, `inicial` | Movimientos derivados del libro de inventario |

## Flujos de datos

### Compra de empresa

- **Actor:** operadora (escritorio). **Disparador:** emisión desde la vista previa.
- **Flujo principal:** 1) se calcula `neto = peso − tara` por pesada y `subtotal = cantidad × precio` half-up; 2) se asigna número de serie `C`; 3) se inserta `comprobante` con `origen = empresa`, copiando `proveedor_nombre`; 4) se insertan `comprobante_item` y `comprobante_item_pesada`; 5) si hay anticipo se inserta `movimiento_anticipo` tipo `aplicacion` y se guarda `anticipo_aplicado_centavos = min(total, saldo)`; 6) el inventario queda afectado porque la vista derivada suma las compras vigentes.
- **Alternativas y errores:** sin precio vigente → `SIN_PRECIO`; `tara > peso` → `TARA_INVALIDA`; el precio cambiado en factura se guarda como nueva versión solo si el usuario lo elige.
- **Salida:** comprobante persistido e inmutable con número.

### Anulación y corrección

- **Actor:** operadora. **Disparador:** acción "Anular" o "Corregir" con motivo obligatorio.
- **Flujo:** 1) se marca `estado = anulada`, `motivo_anulacion` y `anulado_en`; 2) los movimientos de inventario se invertirán (la vista derivada agrega el inverso); 3) si hubo anticipo aplicado se inserta `movimiento_anticipo` tipo `reverso`; 4) en corrección se emite un comprobante nuevo con `corrige_a` y se marca el anterior con `reemplazada_por`.
- **Errores:** sin motivo no se puede anular ni corregir; un comprobante anulado no se anula dos veces.

### Venta

- **Actor:** operadora. **Disparador:** registro desde pantalla Ventas.
- **Flujo:** 1) se valida stock por la vista derivada; 2) se emite comprobante `tipo = venta`, `origen = empresa`, serie `V`, `proveedor_id = null`; 3) los ítems restan del libro de inventario.
- **Errores:** stock insuficiente → `STOCK_INSUFICIENTE`; en móvil 403.

### Inventario inicial y libro derivado

- **Actor:** operadora. **Disparador:** alta de inventario inicial.
- **Flujo:** 1) la cantidad entera se convierte a gramos con `1 lb = 453.59237 g` o `1000 g/kg`; 2) se inserta `ajuste_inventario` con `tipo = inicial`; 3) el libro `movimiento_inventario` suma compras vigentes (+), ventas (−), el ajuste (+) y el inverso de anulaciones; 4) el stock es la suma acumulada.
- **Salida:** vista de estado de cuenta con saldo por movimiento.

### Anticipos de cliente

- **Actor:** operadora. **Disparador:** "Dar anticipo" en la ficha del cliente.
- **Flujo:** 1) se inserta `movimiento_anticipo` tipo `entrega`; 2) al emitir una compra se aplica hasta `min(total, saldo)` con `aplicacion`; 3) el saldo mostrado es `entregas + reversos − aplicaciones`; 4) al anular la compra se agrega `reverso`.
- **Alternativas:** sin saldo no hay franja de anticipo; una entrega de monto ≤ 0 se ignora.

### Compra de sucursal (CrisMetal)

- **Actor:** operadora. **Disparador:** emisión en sub-pestaña Compra de CrisMetal.
- **Flujo:** 1) proveedor fijo Tipitapa (`es_sucursal`), precios propios de la sucursal; 2) serie `T`; 3) `origen = sucursal`, `proveedor_id` = sucursal y `anticipo_aplicado_centavos = total`; 4) se inserta `movimiento_anticipo` tipo `aplicacion` por el total; 5) la compra suma al inventario y reportes de la empresa pero queda fuera de clientes, matriz de precios y promedio.
- **Alternativas:** el saldo de sucursal puede quedar negativo ("a favor de la sucursal") o positivo ("pendiente de material"); al anular se agrega `reverso`.

### Precios versionados

- **Actor:** operadora o jefe. **Disparador:** "Cambiar precio" o guardar el precio cambiado en factura.
- **Flujo:** 1) se inserta una fila nueva en `precio` con `vigente_desde` actual; 2) rige la más reciente anterior al momento consultado; 3) la sucursal no hereda la lista general; 4) las facturas emitidas conservan su copia.
- **Errores:** sin precio aplicable → `SIN_PRECIO`.

### Sincronización

- **Actor:** escritorio (outbox) y móvil. **Disparador:** en segundo plano o al abrir/volver a primer plano.
- **Flujo:** 1) escritura local + `outbox` en una transacción; 2) `push` por lotes idempotentes; 3) `pull` de `cambio` con `seq > cursor` aplicado atómicamente y actualización de `sync_cursor`; 4) numeración offline con rangos de `rango_numeracion`.
- **Alternativas y errores:** operación fallida conserva `ultimo_error` y aviso visible; conflicto de precio gana la versión más reciente; venta sin stock se rechaza.

### Reportes y promedio

- **Actor:** operadora o jefe. **Disparador:** consulta por período.
- **Flujo:** 1) invertido y materiales comprados suman compras vigentes del rango incluyendo sucursal; 2) el promedio ponderado por libra excluye sucursal y anuladas, y usa la ventana elegida (1d/1w/2w/3w/1m); 3) sin compras en ventana el promedio es "—".

## Convenciones

- **Identificadores:** UUIDv7 generados en el cliente; la idempotencia se resuelve por `id`.
- **Timestamps:** siempre UTC en almacenamiento y presentación en UTC−6.
- **Dinero y pesos:** enteros; nombres con sufijo `_centavos` o `_gramos`; nunca coma flotante.
- **Borrado lógico:** campo `activo`; las entidades de comprobantes no se borran ni se editan, solo se anulan.
- **Enums:** texto con validación Zod en lugar de tipos enum nativos.
- **Nomenclatura:** tablas y columnas en `snake_case` en español financiero/contable.
