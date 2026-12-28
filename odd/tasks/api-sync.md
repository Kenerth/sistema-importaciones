# api-sync — Fase 1 paso 4: sincronización (push/pull), rangos de número y vinculación del dispositivo

Rama `feat/api-sync`. Trabaja solo en `api/**` (esquema, rutas, tests) y su documento. Contrato:
`specs/guia/03-api-y-sincronizacion.md` (sección «Sincronización»), `specs/guia/02-modelo-de-datos.md`
(tablas `cambio`, `dispositivo`, `rango_numeracion`), `specs/guia/09-pruebas-y-aceptacion.md`.

## Specs

S1. `specs/guia/03-api-y-sincronizacion.md`: «**Push**: `POST /sync/push` con `{ opIds: [...],
operaciones: [...] }` (lote hasta ~200). El servidor aplica en transacción, valida reglas, y
responde por cada op: `ok` | `error` con código. **Idempotente por `id`**: si la op llega dos
veces no duplica nada.»

S2. «**Pull**: `GET /sync/pull?cursor=<seq>` devuelve los `cambio` con `seq > cursor` (catálogo,
precios, comprobantes, anticipos, ajustes) y el nuevo cursor. El dispositivo aplica todo y
avanza el cursor en la misma transacción.»

S3. «**Errores**: una op inválida no frena el resto; queda marcada con `ultimo_error` y la UI
muestra un aviso («1 operación no se pudo sincronizar: STOCK_INSUFICIENTE»).»

S4. «**Numeración offline**: el dispositivo reserva un rango con `POST /sync/numero` (`serie`,
`cantidad` → `{desde, hasta}`) y lo guarda en `rango_numeracion` local. Al emitir sin internet
consume del rango. Si se agota sin conexión, la app no emite hasta conectarse (regla de
seguridad; mensaje «Sin números disponibles hasta reconectar»).»

S5. «**Reloj**: el servidor guarda `fecha` (la del dispositivo) y `server_ts` (su reloj). Los
reportes usan `fecha`.»

S6. «En el mostrador no hay login: el dispositivo está pre-registrado como `operadora` y la API
emite un token de dispositivo al vincularlo (código de vinculación de un solo uso).» Tabla de
recursos: «`POST /dispositivos/vincular` | Vincula la PC del mostrador (código de un solo uso)».

S7. «CORS sólo para los orígenes de la app/expediente; rate limit por IP en `/auth`.»

S8. «**Conflictos**: casi no existen porque los comprobantes son inmutables y los precios
append-only. Casos posibles: dos dispositivos crean un precio para la misma clave → gana el de
`vigente_desde` más reciente (y queda auditado); dos ventas offline que juntas dejan el stock
negativo → la segunda se rechaza con `STOCK_INSUFICIENTE` y la UI avisa.»

S9. `specs/guia/09-pruebas-y-aceptacion.md`: «cada endpoint, permisos por rol, idempotencia,
validaciones de servidor, sync push/pull» y «Antes de un cambio grande, el test de la regla se
ve **fallar** (RED) y luego pasar (GREEN)».

## Tasks

- T1 — S6 — `b986bed` — `POST /api/v1/dispositivos/vincular` con código de vinculación de un solo uso: valida el código, registra/actualiza el `dispositivo` y devuelve tokens con rol `operadora` (el código se invalida tras usarlo; si el esquema no tiene dónde guardarlo, agregá la columna con migración).
- T2 — S1/S3/S8 — `b986bed` — `POST /api/v1/sync/push`: lote de operaciones (límite ~200), aplicar en transacción las que son válidas, respuesta por operación `ok` | `error` con código, idempotencia por `id` (reenviar no duplica), una op inválida no frena al resto.
- T3 — S2 — `b986bed` — `GET /api/v1/sync/pull?cursor=<seq>`: devuelve los `cambio` con `seq > cursor` y el cursor nuevo, en orden de `seq`, con paginación por lote.
- T4 — S4 — `b986bed` — `POST /api/v1/sync/numero` (`serie` C/T/V, `cantidad` → `{desde, hasta}`), reservando en `rango_numeracion` por dispositivo sin solapar rangos.
- T5 — S1/S2/S5 — `27023a6` — registrar `cambio` (entidad, entidadId, operacion, payload, server_ts) en **todas** las escrituras existentes (materiales, proveedores, precios, compras, anulaciones, ventas, ajustes, anticipos) para que el pull tenga qué entregar; usar la `fecha` del dispositivo y el `server_ts` del servidor.
- T6 — S7 — `d009293` — rate limit por IP en `/auth` y CORS acotado por configuración de entorno.
- T7 — S8/S9 — `ef5bae8` — tests de integración: idempotencia del push, op inválida que no frena el lote, pull con cursor y avance, rangos de número por serie, código de vinculación de un solo uso y rechazo de la segunda venta que deja el stock negativo.

## Log

L1 — Pedido del dueño (2026-12-28): «arranca con los pasos que me dijiste que serían los
siguientes paso naturales entonces y lo que está en espera sigue en espera». Lo que sigue en
espera: impresión ESC/POS (la impresora no llegó) y la prueba de la ventana Tauri (está desde
el celular).

Notas de arranque: el esquema ya tiene `cambio` (seq, entidad, entidadId, operacion, payload,
serverTs), `dispositivo` (id, nombre, tipo, usuarioId, ultimaSync) y `rango_numeracion` (serie,
dispositivoId, desde, hasta, siguiente, reservadoEn). Reutilizá `requireRole`, el sobre de error
`{ code, message, detalles? }`, los esquemas Zod de `packages/shared` y las reglas puras de
`packages/shared/src/calc.ts`. `api/package.json` se construye con el bundle de
`api/scripts/build.mjs`: si agregás dependencias nuevas, sumalas también donde corresponda para
que el bundle siga funcionando. No toques `frontend/**` ni `packages/shared/**`: el cliente de
sync del escritorio es el carril siguiente.

L2 — Cierre del carril (2026-12-28):
- T1 (S6): `POST /api/v1/dispositivos/vincular` valida `codigo_vinculacion` de un solo uso,
  crea/actualiza el `dispositivo` con su usuario `operadora` y emite access + refresh tokens;
  la columna nueva entra por la migración `0002_dispositivo_linking.sql`.
- T2 (S1/S3/S8): `POST /api/v1/sync/push` acepta lotes de hasta 200 operaciones, las aplica
  una por transacción, responde por operación `ok`/`error` con código y es idempotente por
  `id`; una op inválida no frena el resto.
- T3 (S2): `GET /api/v1/sync/pull?cursor=` entrega los `cambio` con `seq > cursor` ordenados
  por `seq`, con `cursor` nuevo, `hayMas` y paginación (`limit`, por defecto 200).
- T4 (S4): `POST /api/v1/sync/numero` reserva rangos `{desde, hasta}` por serie `C`/`T`/`V`
  y dispositivo en `rango_numeracion`, sin solapar rangos ni los contadores online.
- T5 (S1/S2/S5): todas las escrituras (materiales, proveedores, precios, compras, anulaciones,
  ventas, ajustes, anticipos) registran `cambio` en la misma transacción, conservando la
  `fecha` del dispositivo y el `server_ts` del servidor.
- T6 (S7): rate limit en memoria por IP sobre `/api/v1/auth/*` (configurable por
  `AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS`) y CORS por allowlist
  (`CORS_ORIGINS` o `CORS_ALLOWED_ORIGINS`).
- T7 (S8/S9): tests de integración nuevos en `api/test/sync.test.ts` y
  `api/test/security.test.ts` (idempotencia, op inválida, pull con cursor, rangos por serie,
  vinculación de un solo uso, segunda venta sin stock, CORS y rate limit).
- Verificación final: `pnpm --filter @sistema/api typecheck` ✓,
  `pnpm --filter @sistema/api build` ✓, `pnpm --filter @sistema/api test` ✓ (10 archivos /
  53 tests), `node -e "import('./api/dist/app.js')"` ✓, `pnpm typecheck` ✓ y `pnpm test` ✓
  (shared 39, api 53, frontend 15). Sin dependencias nuevas.
- Queda pendiente el cliente de sincronización en `frontend/**` (carril siguiente).

Commits de la rama: `753c32a` (migración), `27023a6` (servicios de escritura + cambio), `b986bed` (rutas), `d009293` (seguridad), `ef5bae8` (tests).
Tamaño: ~5.360 líneas — revisar commit por commit.
