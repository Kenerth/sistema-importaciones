# sqlite-tauri-lock — arreglo del «database is locked» en la app Tauri

Rama `fix/sqlite-tauri-lock`. Corrige la pérdida silenciosa de escrituras detectada al abrir la
ventana Tauri real (verificación V1). Contrato: `specs/guia/02-modelo-de-datos.md`,
`specs/guia/04-escritorio.md`, `odd/tasks/desktop-sqlite.md` (riesgo anotado).

## Specs

S1. Evidencia del bug (log de la ventana Tauri, 2026-12-28 18:10): «No se pudo guardar en la base
local error returned from database: (code: 5) database is locked» — repetido dos veces al emitir.

S2. `specs/guia/02-modelo-de-datos.md`: el SQLite local es la fuente de verdad del escritorio; una
compra emitida **no puede perderse**. `specs/guia/01-negocio-y-reglas.md`: «Comprobante inmutable».

S3. Riesgo anotado en `odd/tasks/desktop-sqlite.md`: «las transacciones se emiten con `BEGIN
IMMEDIATE`/`COMMIT` sobre `plugin-sql` y no se probaron en la ventana Tauri real (solo
compilación); si el pool de `plugin-sql` usa varias conexiones, la atomicidad del write-through
habría que moverla a un comando Rust.»

S4. `specs/guia/08-instalador-y-despliegue.md`: la instalación del mostrador es app + SQLite
embebido; el archivo es `recicladora.db` en la carpeta de datos de la app
(`%APPDATA%\com.recicladora.mostrador\`; en Linux, el equivalente XDG con el identificador
`com.recicladora.mostrador`).

S5. `specs/guia/09-pruebas-y-aceptacion.md`: «Antes de un cambio grande, el test de la regla se ve
**fallar** (RED) y luego pasar (GREEN)» y «Nada de `float` en los tests: solo enteros».

## Tasks

- T1 — S1/S3 — reproducir el bug con un test en Rust: dos conexiones al mismo archivo SQLite, `BEGIN IMMEDIATE` en una y escritura en la otra ⇒ `database is locked` (código 5) **antes** del arreglo; con una única conexión serializada ⇒ la escritura entra. Reportar RED y GREEN.
- T2 — S2/S4 — módulo Rust `db.rs`: **una sola conexión SQLite** serializada (mutex) al mismo archivo `recicladora.db` en la carpeta de datos de la app, con `PRAGMA journal_mode=WAL`, `busy_timeout=5000` y `foreign_keys=ON`; comandos `db_execute`, `db_select`, `db_begin`, `db_commit`, `db_rollback` (params serializables: null, entero, texto).
- T3 — S3 — `frontend/src/db/tauri-driver.ts` pasa a usar esos comandos en lugar de `@tauri-apps/plugin-sql`; `transaction()` conserva la misma semántica (`BEGIN IMMEDIATE` → `work()` → `COMMIT`, con `ROLLBACK` si falla). Si `plugin-sql` queda sin uso, sacarlo del proyecto (dependencia npm, plugin de `lib.rs`, permiso `sql:*` de capabilities, `Cargo.toml`).
- T4 — S2 — `enqueueWrite` en `frontend/src/context/store.tsx` deja de tragarse el error: además de loguearlo, lo muestra en la UI (toast/aviso) con el mensaje «No se pudo guardar en la base local». Una escritura fallida nunca puede ser silenciosa.
- T5 — S5 — verificar todo: `cargo test --lib`, `cargo check`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`; y si es posible confirmar en la ventana Tauri (`pnpm --filter @sistema/frontend tauri dev`) que emitir ya no muestra el error y la compra persiste al reabrir.

## Log

L1 — Pedido del dueño (2026-12-28): «lanza tú la app de escritorio para verla». Al abrir la
ventana Tauri se detectó el bug en la consola de Vite mientras se guardaba en SQLite.

Notas de arranque: `frontend/src/db/tauri-driver.ts` usa `Database.load('sqlite:recicladora.db')`
de `@tauri-apps/plugin-sql`, que abre un pool de conexiones; la transacción reparte
`BEGIN IMMEDIATE`/`COMMIT` entre llamadas sueltas que pueden ir a conexiones distintas. En Rust ya
está `sqlx` (lo usa `backup.rs`, que abre su propia conexión al mismo archivo con
`SqliteConnectOptions`), y `frontend/src-tauri/src/lib.rs` registra los comandos. Los drivers
`memory-driver.ts` (navegador) y `node-driver.ts` (tests) no cambian. No toques `api/**`,
`apps/mobile/**` ni `packages/shared/**`.

L2 — Arreglo (2026-12-28): `src-tauri/src/db.rs` abre una sola conexión SQLite serializada con
mutex (WAL, `busy_timeout=5000`, `foreign_keys=ON`) en el mismo `recicladora.db` de la carpeta de
configuración/datos de la app, y expone `db_execute`, `db_select`, `db_begin`, `db_commit`,
`db_rollback`. `tauri-driver.ts` usa esos comandos y conserva la transacción `BEGIN IMMEDIATE` →
`work()` → `COMMIT`/`ROLLBACK`. Se eliminó `@tauri-apps/plugin-sql` (npm, `Cargo.toml`/`Cargo.lock`,
registro en `lib.rs` y permisos `sql:*`). `enqueueWrite` ahora también muestra el aviso «No se pudo
guardar en la base local» en la UI. Verificación: `cargo test --lib` (17), `cargo check`,
`pnpm typecheck`, `pnpm test` (shared 39, api 59, frontend 47, mobile 22), `pnpm build` y
`pnpm test:e2e` (10) en verde. Pendiente: confirmación en la ventana Tauri real.
