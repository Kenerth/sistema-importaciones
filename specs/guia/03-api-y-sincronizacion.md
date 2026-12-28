# 03 — API y sincronización

API HTTP en **Node LTS + Fastify + Drizzle + PostgreSQL 16**, validación con **Zod** desde
`packages/shared`. JSON en todas las rutas. Base: `https://<host>/api/v1`.

## Autenticación y permisos

- `POST /auth/login` → `{ accessToken, refreshToken, usuario }`. Access JWT corto (15 min) +
  refresh (30 días, rotativo).
- En el mostrador no hay login: el dispositivo está pre-registrado como `operadora` y la API
  emite un token de dispositivo al vincularlo (código de vinculación de un solo uso).
- Middleware `requireRole(role)` en cada ruta.

| Acción | operadora (escritorio) | jefe (móvil) | admin |
| --- | --- | --- | --- |
| Crear compra / venta / anular / corregir | ✅ | ❌ | ✅ |
| Crear/editar proveedores | ✅ | ✅ (agregar) | ✅ |
| Ver y cambiar precios | ✅ | ✅ | ✅ |
| Ver inventario y estados de cuenta | ✅ | ✅ | ✅ |
| Ver facturas y descargar PDF/Excel | ✅ | ✅ | ✅ |
| Ver reportes | ✅ | ✅ | ✅ |
| Anticipos (entregar) | ✅ | ❌ | ✅ |
| Inventario inicial / materiales nuevos | ✅ | ❌ | ✅ |

El celular **no ve botones de compra/venta** y la API los rechaza con `403` aunque los pida.

## Recursos principales

| Método y ruta | Descripción |
| --- | --- |
| `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /me` | Sesión |
| `POST /dispositivos/vincular` | Vincula la PC del mostrador (código de un solo uso) |
| `GET /materiales`, `POST /materiales` | Lista (activos) y alta de material (nombre, unidad, precio general opcional) |
| `GET /proveedores?q=&incluirSucursal=false`, `POST /proveedores`, `PATCH /proveedores/:id` | Clientes (sin la sucursal salvo consulta explícita) |
| `GET /precios?cliente=&material=`, `POST /precios` | Precio vigente y alta de precio (append-only: `clienteId`, `materialId`, `precioCentavos`, `motivo`) |
| `POST /compras` | Emite una compra (idempotente por `id`). Body: `id`, `fecha`, `proveedorId`, `items[{materialId, precioCentavos, pesadas[{peso,tara}]}]`, `corrigeA?`, `anticipoAplicadoCentavos?`, `origen?` |
| `POST /compras/:id/anular` | Body `{ motivo }`; marca anulada, revierte libro y devuelve el anticipo aplicado (`reverso`) |
| `POST /ventas` | Body `{ id, fecha, items[{materialId, cantidad, precioCentavos}] }`; valida stock |
| `POST /ajustes-inventario` | `{ id, materialId, cantidadGramos, tipo: 'inicial', nota?, fecha }` |
| `POST /anticipos` | `{ id, proveedorId, montoCentavos, nota?, fecha }` (entrega) |
| `GET /inventario` | Stock por material + gramos + movimientos |
| `GET /inventario/:materialId/movimientos` | Estado de cuenta del material |
| `GET /facturas?numero=&proveedor=&tipo=&sucursal=` | Búsqueda en el historial |
| `GET /precios-promedio?desde=&hasta=` | Promedio ponderado por material (R14) |
| `GET /reportes?desde=&hasta=` | KPIs, material comprado, ranking, inventario, matriz |
| `POST /sync/push`, `GET /sync/pull?cursor=` | Sincronización (abajo) |
| `POST /adjuntos` (multipart), `GET /adjuntos/:id` | Fotos, PDF, Excel (storage local o S3/MinIO) |

Códigos de error: `{ code, message, detalles? }` en español con `message` listo para mostrar
(p. ej. `SIN_PRECIO`, `STOCK_INSUFICIENTE`, `MOTIVO_REQUERIDO`, `TARA_INVALIDA`).

## Sincronización (escritorio ↔ servidor)

1. **Escritura local primero.** El dispositivo guarda el dato en SQLite y encola en `outbox`
   un `op_id` (UUIDv7) + entidad + operación + payload (la misma forma que el endpoint).
2. **Push**: `POST /sync/push` con `{ opIds: [...], operaciones: [...] }` (lote hasta ~200).
   El servidor aplica en transacción, valida reglas, y responde por cada op: `ok` | `error`
   con código. **Idempotente por `id`**: si la op llega dos veces no duplica nada.
3. **Pull**: `GET /sync/pull?cursor=<seq>` devuelve los `cambio` con `seq > cursor` (catálogo,
   precios, comprobantes, anticipos, ajustes) y el nuevo cursor. El dispositivo aplica todo y
   avanza el cursor en la misma transacción.
4. **Errores**: una op inválida no frena el resto; queda marcada con `ultimo_error` y la UI
   muestra un aviso («1 operación no se pudo sincronizar: STOCK_INSUFICIENTE»).
5. **Conflictos**: casi no existen porque los comprobantes son inmutables y los precios
   append-only. Casos posibles: dos dispositivos crean un precio para la misma clave → gana
   el de `vigente_desde` más reciente (y queda auditado); dos ventas offline que juntas dejan
   el stock negativo → la segunda se rechaza con `STOCK_INSUFICIENTE` y la UI avisa.
6. **Numeración offline**: el dispositivo reserva un rango con `POST /sync/numero`
   (`serie`, `cantidad` → `{desde, hasta}`) y lo guarda en `rango_numeracion` local. Al
   emitir sin internet consume del rango. Si se agota sin conexión, la app no emite hasta
   conectarse (regla de seguridad; mensaje «Sin números disponibles hasta reconectar»).
7. **Reloj**: el servidor guarda `fecha` (la del dispositivo) y `server_ts` (su reloj). Los
   reportes usan `fecha`.

## Reglas de servidor que duplican las de `packages/shared`

El servidor **revalida** todo lo que la app ya valida (nunca confía en el payload): totales,
neto de pesadas, precio efectivo si falta, stock para ventas, motivo en anulaciones, sucursal
con su lista propia, anticipo dentro de `min(total, saldo)` (empresa) o igual al total
(sucursal). Ver `01-negocio-y-reglas.md`.

## Seguridad

- HTTPS obligatorio fuera de `localhost`. En la LAN se recomienda Caddy/Nginx con certificado
  interno; para el celular, Tailscale o dominio con TLS.
- Contraseñas con argon2id; tokens en almacenamiento seguro del dispositivo.
- Auditoría de acciones sensibles (precio, anulación, material nuevo, ajuste de inventario).
- CORS sólo para los orígenes de la app/expediente; rate limit por IP en `/auth`.

## Despliegue

Ver `08-instalador-y-despliegue.md`: primero en la PC del mostrador (servicios de Windows),
después en VPS con Docker Compose (Postgres + API + MinIO + Caddy), mismo código.

## Lo que está hecho / lo que falta

- **Hecho en la demo**: el comportamiento de cada endpoint está implementado como funciones
  de estado en `apps/desktop/src/state/store.tsx` + `lib/calc.ts`; los ejemplos numéricos
  están verificados.
- **Falta**: `apps/api` (Fastify + Drizzle), esquemas Zod, auth, sync, storage, tests de
  integración.
