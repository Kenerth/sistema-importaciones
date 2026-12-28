# desktop-sqlite — Fase 2 pasos 6 y 9: capa local SQLite, outbox y Tauri real

Rama `feat/desktop-sqlite`. Sustituye el estado en memoria (`frontend/src/data/mock.ts` +
`frontend/src/context/store.tsx`) por SQLite local y conecta el envoltorio Tauri 2. Contrato:
`specs/guia/hoja-de-ruta.md` (Fase 2), `specs/guia/02-modelo-de-datos.md` (tablas),
`specs/guia/03-api-y-sincronizacion.md` (outbox, cursor, rangos de número),
`specs/guia/09-pruebas-y-aceptacion.md`.

## Specs

S1. `specs/guia/hoja-de-ruta.md` Fase 2 paso 6: «**Capa de datos local SQLite** en `frontend`
(sustituye a `data/mock.ts` y `state/store.tsx`): mismas tablas del dominio + `outbox` +
`sync_cursor`.»

S2. `specs/guia/hoja-de-ruta.md` Fase 2 paso 9: «**Envolver en Tauri 2**
(`frontend/src-tauri`): la app abre como ventana de escritorio (sin navegador).»

S3. `specs/guia/03-api-y-sincronizacion.md`: «**Escritura local primero.** El dispositivo
guarda el dato en SQLite y encola en `outbox` un `op_id` (UUIDv7) + entidad + operación +
payload (la misma forma que el endpoint).» y «**Numeración offline**: el dispositivo reserva
un rango con `POST /sync/numero` (`serie`, `cantidad` → `{desde, hasta}`) y lo guarda en
`rango_numeracion` local. Al emitir sin internet consume del rango.»

S4. `specs/guia/02-modelo-de-datos.md`: tablas del dominio (material, proveedor, precio,
comprobante, items, pesadas, ajuste_inventario, movimiento_anticipo, parametro) con las
columnas y CHECK que ya usa `api/src/db/schema.ts` (Postgres) — la versión SQLite local debe
respetar los mismos nombres de tabla/columna y las mismas reglas de enteros (centavos y
gramos). Los seeds son los de la spec 02 (13 materiales, precios general y de sucursal,
«Cliente común», «Tipitapa», `parametro.inicializado`, contadores de numeración).

S5. `specs/guia/09-pruebas-y-aceptacion.md`: «Cada test de regla verifica **todos** los
efectos observables (monto exacto, estado)», «Nada de `float` en los tests: solo enteros», y
`pnpm typecheck` + `pnpm build` en verde con los tests nuevos corriendo.

S6. `specs/guia/04-escritorio.md`: la interfaz aprobada (pantallas, textos y flujos) no
cambia: la capa nueva debe conservar el `StoreApi` que consumen las pantallas.

## Tasks

- T1 — S2 — `55c8b1d` — envoltorio Tauri: `tauri-plugin-sql` (feature sqlite) en `Cargo.toml`, registro del plugin en `src-tauri/src/lib.rs`, permisos en `capabilities/default.json`, dependencia `@tauri-apps/plugin-sql` en `frontend/package.json`.
- T2 — S1/S4 — `55c8b1d` — módulo `frontend/src/db/`: driver SQL abstraído (implementación Tauri con `@tauri-apps/plugin-sql` y respaldo en memoria para `pnpm dev` en navegador), DDL de las tablas del dominio + `outbox` + `sync_cursor` + `rango_numeracion`, y migración inicial idempotente.
- T3 — S4 — `55c8b1d` — seeds de la spec 02 cargados desde `frontend/src/data/mock.ts` al crear la base (base vacía ⇒ siembra; base con datos ⇒ no toca nada).
- T4 — S3/S6 — `f69352e` — `context/store.tsx`: hidratar desde SQLite al arrancar, escribir en SQLite en cada mutación (write-through) y encolar la operación en `outbox`, **sin cambiar el `StoreApi`** que usan las pantallas. `data/mock.ts` queda como datos semilla, no como estado vivo.
- T5 — S5 — `9faed20` — tests del módulo `frontend/src/db` con Vitest y SQLite real de Node (`node:sqlite`, disponible en Node 26) — alta/lectura de comprobante, append de precio, contadores y outbox — más `pnpm typecheck`, `pnpm test`, `pnpm build` y `cargo check --manifest-path frontend/src-tauri/Cargo.toml`.

## Log

L1 — Pedido del dueño (2026-12-28): «arranca con la A luego de esa haz de una la D»; D es la
Fase 2 de `specs/guia/hoja-de-ruta.md` (pasos 6 y 9: SQLite local + outbox + Tauri real).

Notas de arranque: no hay que tocar `packages/shared` (ya tiene validadores Zod y las reglas
de borrador), ni `api/**`. El cliente de sincronización (`/sync/push`, `/sync/pull`) y la
impresión ESC/POS quedan para carriles siguientes: esta rebanada solo deja las tablas, el
outbox y la persistencia. Ojo: las escrituras a SQLite son asíncronas mientras las pantallas
son síncronas — el patrón acordado es espejo en memoria + write-through, con la hidratación al
arranque.

Notas de cierre (2026-12-28):
- Verificación: `pnpm typecheck` ✓, `pnpm test` ✓ (shared 39, api 36, frontend 15), `pnpm build` ✓,
  `cargo check --manifest-path frontend/src-tauri/Cargo.toml` ✓.
- El script `test` de la raíz ahora incluye `pnpm --filter @sistema/frontend test` (commit `9faed20`), así que CI
  corre los tests de la capa local.
- Riesgos declarados: las transacciones se emiten con `BEGIN IMMEDIATE`/`COMMIT` sobre plugin-sql y no se
  probaron en la ventana Tauri real (solo compilación); el driver de navegador es en memoria y vuelve a
  sembrar en cada recarga; el cliente de sync (`/sync/push`, `/sync/pull`, `/sync/numero`) sigue pendiente.
