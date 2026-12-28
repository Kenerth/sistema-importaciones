# desktop-sync-client — Fase 2 paso 8: cliente de sincronización del escritorio

Rama `feat/desktop-sync-client`. Consume desde `frontend/src/db` los endpoints que ya están en
main (`POST /dispositivos/vincular`, `POST /sync/push`, `GET /sync/pull`, `POST /sync/numero`).
Contrato: `specs/guia/03-api-y-sincronizacion.md` (sección «Sincronización»),
`specs/guia/hoja-de-ruta.md` (Fase 2), `specs/guia/09-pruebas-y-aceptacion.md` (nivel
«Sincronización»).

## Specs

S1. `specs/guia/hoja-de-ruta.md` Fase 2 paso 8: «**Cliente de sincronización** (push/pull) y
consumo de los rangos de número reservados.»

S2. `specs/guia/03-api-y-sincronizacion.md`: «**Escritura local primero.** El dispositivo guarda
el dato en SQLite y encola en `outbox` un `op_id` (UUIDv7) + entidad + operación + payload (la
misma forma que el endpoint).»

S3. «**Push**: `POST /sync/push` con `{ opIds: [...], operaciones: [...] }` (lote hasta ~200).
El servidor aplica en transacción, valida reglas, y responde por cada op: `ok` | `error` con
código. **Idempotente por `id`**: si la op llega dos veces no duplica nada.»

S4. «**Pull**: `GET /sync/pull?cursor=<seq>` devuelve los `cambio` con `seq > cursor` (catálogo,
precios, comprobantes, anticipos, ajustes) y el nuevo cursor. El dispositivo aplica todo y
avanza el cursor en la misma transacción.»

S5. «**Errores**: una op inválida no frena el resto; queda marcada con `ultimo_error` y la UI
muestra un aviso («1 operación no se pudo sincronizar: STOCK_INSUFICIENTE»).»

S6. «**Numeración offline**: el dispositivo reserva un rango con `POST /sync/numero` (`serie`,
`cantidad` → `{desde, hasta}`) y lo guarda en `rango_numeracion` local. Al emitir sin internet
consume del rango. Si se agota sin conexión, la app no emite hasta conectarse (regla de
seguridad; mensaje «Sin números disponibles hasta reconectar»).»

S7. «**Conflictos**: … dos ventas offline que juntas dejan el stock negativo → la segunda se
rechaza con `STOCK_INSUFICIENTE` y la UI avisa.»

S8. «En el mostrador no hay login: el dispositivo está pre-registrado como `operadora` y la API
emite un token de dispositivo al vincularlo (código de vinculación de un solo uso).»

S9. `specs/guia/09-pruebas-y-aceptacion.md`: «| **Sincronización** | Test de dos clientes
simulados | outbox, reintentos, rangos de número, conflictos (precio duplicado, venta sin
stock) |» y «Antes de un cambio grande, el test de la regla se ve **fallar** (RED) y luego pasar
(GREEN)».

## Tasks

- T1 — S8 — `9e74912` — módulo `frontend/src/sync/`: cliente HTTP contra la API (base por `import.meta.env.VITE_API_URL`, por defecto `http://127.0.0.1:3000`), vinculación con código de un solo uso (`POST /dispositivos/vincular`) y persistencia/renovación de los tokens en la base local (`parametro`), con lectura del sobre de error `{ code, message }`.
- T2 — S2/S3 — `9e74912` — push del `outbox`: tomar lotes de hasta 200 filas (`op_id, entidad, entidad_id, operacion, payload`), enviarlos a `POST /sync/push`, borrar del outbox las que vuelvan `ok`, y para las que vuelvan `error` incrementar `intentos` y guardar `ultimo_error` sin frenar al resto.
- T3 — S4 — `9e74912` — pull: pedir `GET /sync/pull?cursor=<seq>`, aplicar cada `cambio` (upsert/delete por entidad) en la base local y avanzar `sync_cursor` en la misma transacción; repetir páginas hasta agotar.
- T4 — S6 — `9e74912` — rangos de número: reservar con `POST /sync/numero` cuando haga falta y consumir el rango guardado en `rango_numeracion` al emitir compras/ventas; si se agota sin conexión, bloquear la emisión con el mensaje exacto «Sin números disponibles hasta reconectar».
- T5 — S5/S7 — `1f123e6` — exponer el estado de sincronización y avisar en la UI con el texto de la spec cuando quede una operación con error (por ejemplo «1 operación no se pudo sincronizar: STOCK_INSUFICIENTE») y cuando la emisión se bloquee por falta de números.
- T6 — S9 — `968f75b` — tests con Vitest (fetch simulado y `node:sqlite`): push con lote mixto ok/error que marca `ultimo_error` sin frenar el resto, replay idempotente, pull que aplica cambios y avanza el cursor, consumo y agotamiento de rango con el mensaje de bloqueo, y reintento de las operaciones fallidas.

## Log

L1 — Pedido del dueño (2026-12-28): «sigamos a como estamos paso a paso y sí arranca con lo del
cliente sync». Lo que sigue en espera: impresión ESC/POS (la impresora no llegó) y la prueba de
la ventana Tauri (el dueño está desde el celular).

Notas de arranque: el lado servidor ya está en main (`api/src/routes/sync.ts`,
`api/src/routes/devices.ts`). El cliente local ya tiene las tablas `outbox` (op_id, entidad,
entidad_id, operacion, payload, creado_en, intentos, ultimo_error), `sync_cursor` (nombre,
valor) y `rango_numeracion`, y `LocalRepository` en `frontend/src/db/repository.ts` con
`saveCompra`, `saveVenta` y las escrituras que encolan en el outbox. El estado sigue siendo el
`StoreApi` síncrono: no cambies su forma. No toques `api/**` ni `packages/shared/**`.

L2 — Cierre del carril:
- T1 (S8): `frontend/src/sync/` agrega `SyncClient` con base `VITE_API_URL` (por defecto
  `http://127.0.0.1:3000`), vinculación por `POST /api/v1/dispositivos/vincular`, persistencia
  de la sesión/dispositivo en `parametro`/`dispositivo`, renovación de tokens con
  `POST /api/v1/auth/refresh` ante `401` y lectura del sobre `{ code, message }`.
- T2 (S2/S3): push del outbox en lotes de hasta 200 hacia `POST /api/v1/sync/push`; las
  operaciones `ok` salen del outbox y las `error` incrementan `intentos` y guardan
  `ultimo_error` sin frenar al resto.
- T3 (S4): pull paginado con `GET /api/v1/sync/pull?cursor=` que aplica upsert/delete por
  entidad y avanza `sync_cursor` en la misma transacción.
- T4 (S6): reserva con `POST /api/v1/sync/numero`, consumo de `rango_numeracion` al emitir y
  bloqueo con el mensaje exacto «Sin números disponibles hasta reconectar» al agotarse.
- T5 (S5/S7): `StoreProvider` expone `useSyncStatus` con avisos de operaciones fallidas
  («1 operación no se pudo sincronizar: STOCK_INSUFICIENTE») y bloqueo de numeración, con
  banner visible en la UI; `StoreApi` conserva su forma síncrona.
- T6 (S9): tests nuevos en `frontend/src/sync/sync.test.ts` (fetch simulado + `node:sqlite`)
  para vinculación/renovación, push mixto, replay idempotente, reintentos, pull con cursor y
  rangos agotados offline.
- Verificación: `pnpm --filter @sistema/frontend typecheck` ✓,
  `pnpm --filter @sistema/frontend test` ✓ (2 archivos / 22 tests),
  `pnpm --filter @sistema/frontend build` ✓, `pnpm typecheck` ✓, `pnpm test` ✓ (shared 39,
  api 53, frontend 22) y `pnpm build` ✓. Sin dependencias nuevas.

Commits: `9e74912` (cliente de sync), `1f123e6` (estado/aviso y emisión con rangos), `968f75b` (7 tests de sync). Verificación: shared 39 + api 53 + frontend 22 tests, typecheck y build en 0. Pendiente de prueba real contra una API levantada (la cobertura es con fetch simulado).
