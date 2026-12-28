# Módulo Backend (API)

> **Estado:** el servidor todavía no está implementado en el repositorio. Esta ficha describe el contrato normativo del servicio central y marca lo que aún no tiene código.

## Stack

- **Lenguaje y framework:** TypeScript estricto sobre Node 22 (LTS) con Fastify, respuestas JSON y prefijo de API `/api/v1`.
- **Persistencia:** PostgreSQL 16 vía Drizzle ORM/Kit con migraciones versionadas.
- **Contratos y validación:** reglas puras y esquemas Zod en el paquete compartido de reglas de negocio.
- **Motivo de la elección:** un único lenguaje en todo el monorepo; el servidor corre primero en la PC del mostrador y puede migrar a un servidor externo sin reescribir.
- **Comandos reales hoy (monorepo):** `pnpm test` (pruebas de reglas compartidas), `pnpm typecheck`, `pnpm build`. No hay comandos de API todavía.

## Arquitectura y carpetas

- **Estado:** la carpeta del servidor aún no existe en el repositorio.
- **Capas documentadas:**
  1. **Rutas HTTP** (`/api/v1/...`) que aplican autenticación y la verificación de rol.
  2. **Validación** con esquemas Zod compartidos con escritorio y móvil.
  3. **Dominio puro** en el paquete compartido: cálculos, formatos y tipos.
  4. **Persistencia** PostgreSQL 16 con Drizzle y migraciones versionadas.
  5. **Sincronización** por `push`/`pull` sobre la tabla de cambios `cambio` y la cola local `outbox`.
- **Flujo de una petición:** cliente → middleware de autenticación/rol → validación de entrada → reglas de dominio → transacción SQL → respuesta JSON; los errores de negocio salen con el formato `{code, message, detalles?}`.
- **Revalidación en servidor:** el servidor revalida todo lo que llega del cliente, no confía en los cálculos del escritorio ni del móvil.

## API

Base: `/api/v1`. Todas las rutas responden JSON. Las respuestas marcadas "sin forma documentada" no tienen payload especificado en el contrato; no se inventan campos.

### Autenticación

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/auth/login` | No | Credenciales de usuario | `{accessToken, refreshToken, usuario}` | No especificados |
| `POST /api/v1/auth/refresh` | Refresh token vigente | Refresh token rotativo | Par nuevo de tokens (rotación 30 días) | No especificados |
| `POST /api/v1/auth/logout` | Access token | — | Sin forma documentada | No especificados |
| `GET /api/v1/me` | Access token | — | Sin forma documentada | No especificados |

Reglas: access token JWT de 15 minutos y refresh de 30 días con rotación. El dispositivo del mostrador se registra previamente como `operadora` y obtiene su token por código de vinculación de un solo uso.

### Dispositivos

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/dispositivos/vincular` | No (código de un solo uso) | Código de vinculación | Sin forma documentada | No especificados |

### Materiales

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `GET /api/v1/materiales` | Usuario autenticado | — | Lista de materiales activos | No especificados |
| `POST /api/v1/materiales` | `operadora` / `admin` | `{nombre, unidad, precioGeneral?}` | Sin forma documentada | No especificados |

### Proveedores

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `GET /api/v1/proveedores?q=&incluirSucursal=false` | Usuario autenticado | Query `q` (búsqueda), `incluirSucursal` (por defecto `false`) | Lista de proveedores | No especificados |
| `POST /api/v1/proveedores` | `operadora` / `jefe` / `admin` | Nombre del proveedor | Sin forma documentada | No especificados |
| `PATCH /api/v1/proveedores/:id` | `operadora` / `admin` | Campos del proveedor | Sin forma documentada | No especificados |

### Precios

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `GET /api/v1/precios?cliente=&material=` | Usuario autenticado | Query `cliente`, `material` | Sin forma documentada | No especificados |
| `POST /api/v1/precios` | `operadora` / `jefe` / `admin` | `{clienteId, materialId, precioCentavos, motivo}` | Inserta una versión nueva (append-only) | No especificados |

### Compras

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/compras` | `operadora` / `admin` | `{id, fecha, proveedorId, items[{materialId, precioCentavos, pesadas[{peso, tara}]}], corrigeA?, anticipoAplicadoCentavos?, origen?}` | Sin forma documentada; idempotente por `id` | `SIN_PRECIO`, `TARA_INVALIDA`, entre otros |
| `POST /api/v1/compras/:id/anular` | `operadora` / `admin` | `{motivo}` | Sin forma documentada; revierte inventario y agrega `reverso` de anticipo | `MOTIVO_REQUERIDO` |

### Ventas

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/ventas` | `operadora` / `admin` (móvil rechazado 403) | `{id, fecha, items[{materialId, cantidad, precioCentavos}]}` | Sin forma documentada; valida stock | `STOCK_INSUFICIENTE` |

### Inventario

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/ajustes-inventario` | `operadora` / `admin` | `{id, materialId, cantidadGramos, tipo:'inicial', nota?, fecha}` | Sin forma documentada | No especificados |
| `GET /api/v1/inventario` | Usuario autenticado | — | Stock, gramos y movimientos | No especificados |
| `GET /api/v1/inventario/:materialId/movimientos` | Usuario autenticado | — | Movimientos del material | No especificados |

### Anticipos

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/anticipos` | `operadora` / `admin` | `{id, proveedorId, montoCentavos, nota?, fecha}` | Sin forma documentada | No especificados |

### Consultas y reportes

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `GET /api/v1/facturas?numero=&proveedor=&tipo=&sucursal=` | Usuario autenticado | Query `numero`, `proveedor`, `tipo`, `sucursal` | Sin forma documentada | No especificados |
| `GET /api/v1/precios-promedio?desde=&hasta=` | Usuario autenticado | Query `desde`, `hasta` | Sin forma documentada | No especificados |
| `GET /api/v1/reportes?desde=&hasta=` | Usuario autenticado | Query `desde`, `hasta` | Sin forma documentada | No especificados |

### Sincronización

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/sync/push` | Usuario autenticado | Lote de hasta ~200 operaciones con `opIds` UUIDv7 | Resultado por operación (`ok`/error), transaccional e idempotente | Error por operación con detalle |
| `GET /api/v1/sync/pull?cursor=` | Usuario autenticado | `cursor` de `cambio.seq` | Cambios con `seq` mayor al cursor + cursor nuevo | No especificados |
| `POST /api/v1/sync/numero` | Usuario autenticado | `{serie, cantidad}` — reserva de rango (`C`, `T`, `V`) | `{desde, hasta}` | No especificados |

Reglas de sincronización: escritura local primero con cola `outbox` (`op_id` UUIDv7); el lote se confirma por transacción; la operación fallida conserva `ultimo_error` y la interfaz muestra aviso; los conflictos son raros y el precio vigente más reciente gana, mientras la segunda venta sin stock se rechaza con `STOCK_INSUFICIENTE`. Al agotarse el rango reservado no se emite más. El servidor guarda `fecha` del documento y `server_ts` del cambio; los reportes usan `fecha`.

### Adjuntos

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `POST /api/v1/adjuntos` | `operadora` / `admin` | `multipart` (máx. 10 MB; jpg, png, webp, pdf) | Sin forma documentada | No especificados |
| `GET /api/v1/adjuntos/:id` | Usuario autenticado | — | Binario del adjunto | No especificados |

### Salud

| Método y ruta | Auth requerida | Request | Response 200 | Errores |
| --- | --- | --- | --- | --- |
| `GET /api/v1/health` | No especificado | — | Sin forma documentada | — |

### Errores

Formato único: `{code, message, detalles?}` con `message` en español. Códigos normados: `SIN_PRECIO`, `STOCK_INSUFICIENTE`, `MOTIVO_REQUERIDO`, `TARA_INVALIDA`. Mensajes visibles asociados: "Falta el precio de `<material>`", "No hay suficiente en bodega: hay X lb de `<material>`", "Revisar tara", "Todavía no hay ninguna pesada cargada".

## Seguridad

- **Autenticación:** login con access token JWT de 15 minutos y refresh de 30 días con rotación; hash de contraseña argon2id. El mostrador opera con un dispositivo pre-registrado como `operadora`; el móvil vincula por código de un solo uso.
- **Autorización:** middleware de verificación de rol por ruta. Matriz documentada:

| Rol | Puede | No puede |
| --- | --- | --- |
| `operadora` | Todo el mostrador: comprar, vender, anular, corregir, anticipos, inventario inicial, materiales | — |
| `jefe` | Ver proveedores (agregar), precios (cambiar), inventario, estado de cuenta, facturas PDF/Excel, reportes | Comprar ni vender; recibe 403 |
| `admin` | Todo | — |

- **Validación de entrada:** esquemas Zod compartidos; el servidor revalida todas las reglas.
- **Secretos:** nunca valores en el repositorio; el contrato exige contraseñas generadas en configuración restringida del instalador.
- **Transporte y protección:** HTTPS cuando el servicio se expone, almacenamiento seguro de tokens en clientes, CORS y límite de tasa en `/auth`, auditoría de acciones sensibles en la tabla `auditoria`.
- **Estado:** ninguna de estas medidas tiene código todavía.

## Configuración

No existen variables de entorno definidas en código. El contrato documenta estos parámetros operativos, sin nombres de variable asignados:

| Parámetro | Descripción | Valor documentado | Obligatoria | Entorno |
| --- | --- | --- | --- | --- |
| Dirección de escucha | Interfaz y puerto del servidor local | `127.0.0.1:8787` | Sí (instalación) | Escritorio/Windows |
| Prefijo de API | Base de todas las rutas | `/api/v1` | Sí | Todos |
| Base PostgreSQL | Nombre de la base del servidor local | `recicladora`, usuario de app con contraseña generada | Sí | Escritorio/Windows |
| DB de VPS | Servicio de base de datos del servidor externo | `postgres:16` | Sí (destino servidor) | Servidor externo |
| Caducidad de tokens | Access JWT / refresh | 15 min / 30 días | Sí | Todos |
| Lote de sincronización | Tamaño de lote push / rango de numeración | ~200 operaciones / 100 números | Recomendado | Todos |
| Parámetros de ticket | Nombre de impresora, ancho 80/58, copias, codepage | Configurados en tabla `parametro` | Sí | Escritorio |

## Integraciones

| Servicio | Propósito | Protocolo | Autenticación | Fallbacks / notas |
| --- | --- | --- | --- | --- |
| Almacenamiento de objetos (disco local de la PC o MinIO/S3) | Guardar adjuntos (fotos, PDF, Excel) de los comprobantes | API de almacenamiento; fila `adjunto` con `mime`, `tamano`, `sha256`, `clave_storage` | Configuración del servidor | Local primero; MinIO opcional en servidor externo |

No hay otras integraciones externas documentadas (impresión térmica y generación de PDF/Excel viven en el cliente de escritorio).

## Testing

- **Framework previsto:** Vitest con pruebas de integración sobre Fastify `inject` y contenedor de PostgreSQL de prueba.
- **Cobertura actual:** no existe suite de API; solo el paquete compartido tiene 18 pruebas de reglas.
- **Reglas de prueba:** verificar todos los efectos observables por interfaz pública, RED antes de GREEN, sin coma flotante, fechas fijas.
- **Comandos hoy:** `pnpm test`, `pnpm typecheck`, `pnpm build`; la integración continua ejecuta esos tres pasos.
- **Mínimos E2E previstos:** compra con modal de precio, anular/corregir, clientes precio+anticipo+aplicación, inventario inicial/promedio/estado con sucursal, ventas, reportes, CrisMetal.
