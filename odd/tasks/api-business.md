# api-business — Fase 1 paso 3 (rebanada 2): endpoints de negocio de la API

Rama `feat/api-business`. Continúa `feat/api-rest` (rebanada 1: sesión, roles, catálogo y
precios). Trabaja solo en `api/**`. Contrato: `specs/guia/03-api-y-sincronizacion.md`,
`specs/guia/01-negocio-y-reglas.md` (reglas de negocio),
`specs/guia/02-modelo-de-datos.md` (tablas), `specs/guia/09-pruebas-y-aceptacion.md`.

## Specs

S1. `POST /compras`: «Emite una compra (idempotente por `id`). Body: `id`, `fecha`,
`proveedorId`, `items[{materialId, precioCentavos, pesadas[{peso,tara}]}]`, `corrigeA?`,
`anticipoAplicadoCentavos?`, `origen?`». Emitir asigna número de la serie que corresponda
(`C` empresa, `T` sucursal) y mueve el libro de inventario y la cuenta de anticipo.
`POST /compras/:id/anular`: «Body `{ motivo }`; marca anulada, revierte libro y devuelve el
anticipo aplicado (`reverso`)».

S2. `POST /ventas`: «Body `{ id, fecha, items[{materialId, cantidad, precioCentavos}] }`;
valida stock». `POST /ajustes-inventario`: «`{ id, materialId, cantidadGramos, tipo:
'inicial', nota?, fecha }`». `POST /anticipos`: «`{ id, proveedorId, montoCentavos, nota?,
fecha }` (entrega)».

S3. Consultas: `GET /inventario` («Stock por material + gramos + movimientos»),
`GET /inventario/:materialId/movimientos` («Estado de cuenta del material»),
`GET /facturas?numero=&proveedor=&tipo=&sucursal=` («Búsqueda en el historial»),
`GET /precios-promedio?desde=&hasta=` («Promedio ponderado por material (R14)»),
`GET /reportes?desde=&hasta=` («KPIs, material comprado, ranking, inventario, matriz»).

S4. `specs/guia/03-api-y-sincronizacion.md:49-50`: «Códigos de error: `{ code, message,
detalles? }` en español con `message` listo para mostrar (p. ej. `SIN_PRECIO`,
`STOCK_INSUFICIENTE`, `MOTIVO_REQUERIDO`, `TARA_INVALIDA`)». El sobre y `requireRole` ya
existen en `api/src/errors.ts` y `api/src/auth/require-role.ts`.

S5. `specs/guia/09-pruebas-y-aceptacion.md` — «Ejemplos deterministas (base de tests)»: cada
uno es un test. Entre otros: neto `199 lb` y `58 lb` ⇒ total **C$ 2,310.80**; anticipo cliente
C$ 1,500 aplicado ⇒ efectivo **C$ 810.80**; si el anticipo es 3,000 se recorta a **C$ 2,310.80**;
promedio Cobre No. 2 = **C$ 10.83** (1,083 centavos) con 239 lb; sucursal: anticipos 6,000 −
compras 6,120 = **−120** ⇒ a favor **C$ 120.00**; anular T-00003 devuelve el saldo y el stock;
«Pesada con tara > peso ⇒ «Revisar tara», no suma»; «Venta de 9999 lb con stock 239 ⇒
bloqueada, «No hay suficiente en bodega…»». Reglas de oro: «Nada de `float` en los tests: solo
enteros (centavos/gramos/unidades)» y «Antes de un cambio grande, el test de la regla se ve
**fallar** (RED) y luego pasar (GREEN)».

## Tasks

- T1 — S1 — `041f93c` — compras: emitir, numeración y libro de inventario + anular con reverso.
- T2 — S2 — `041f93c` — ventas (valida stock), ajustes de inventario y anticipos.
- T3 — S3 — `72e9b10` — consultas: inventario, estado de cuenta, facturas, promedio y reportes.
- T4 — S4 — `041f93c` — errores del dominio con el sobre existente (STOCK_INSUFICIENTE, MOTIVO_REQUERIDO, TARA_INVALIDA, SIN_PRECIO).
- T5 — S5 — `3685a6e` — tests de integración con los ejemplos deterministas de la spec 09.

## Log

L1 — Pedido del dueño (2026-12-28): quiere que las sesiones abiertas avancen en paralelo en
las demás tareas del proyecto mientras esta sesión toma los validadores compartidos y la capa
SQLite/Tauri. Carril `api-business` = Fase 1 paso 3, rebanada 2 de la hoja de ruta.

Notas de arranque: los validadores Zod compartidos (`packages/shared`) los está haciendo otro
carril; mientras tanto usá guardas locales como en `api/src/validation.ts`. `POST
/sync/push`, `/sync/pull`, `/sync/numero`, `/adjuntos` y `POST /dispositivos/vincular` quedan
para otras rebanadas. No toques `frontend/**` ni `packages/shared/**`.

L2 — Cierre del carril (2026-12-28): se reemplazaron los stubs 501 por los endpoints de
negocio T1-T4 en `api/src/routes/business.ts` (escrituras), `queries.ts` (consultas) y
`business-shared.ts` (mapeo al dominio y numeración). Se agregó `@sistema/shared` como
dependencia de `api` y los scripts `typecheck`/`build` de `api` usan resolución `bundler`
porque el paquete compartido expone fuente TS con imports sin extensión. Tests nuevos en
`api/test/business.test.ts`: `pnpm --filter @sistema/api test` = 8 archivos / 45 tests,
`pnpm typecheck`, `pnpm --filter @sistema/api build` y `pnpm test` en verde. Fuera de esta
rebanada quedan `/sync/*`, `/adjuntos`, `/dispositivos/vincular` y auditoría de acciones
sensibles.

L3 — Arreglo de build de producción (2026-12-28): `api` ahora compila con `tsc --noEmit` y
empaqueta `server`, `app`, `db/migrate-cli` y `db/seed-cli` con esbuild (`api/scripts/build.mjs`).
Las dependencias npm reales quedan externas (`zod` se declaró en `api`) y `@sistema/shared` se
bundlea desde su fuente TS, así que `node dist/server.js` y los CLIs corren con node plano sin
`ERR_MODULE_NOT_FOUND`. Los entrypoints solo ejecutan `main()` cuando se invocan directamente,
lo que permite importarlos como smoke check. Lockfile actualizado con `pnpm install`.

L4 — Cierre (2026-12-28): merge a main tras 4 commits (`041f93c`, `72e9b10`, `3685a6e`, `9f15613`).
Verificación: api 8 archivos / 45 tests; shared 39; frontend 15; typecheck, build y `node -e "import('./api/dist/app.js')"` en 0.
Tamaño: ~2.570 líneas en la rama — conviene revisarla commit por commit.
