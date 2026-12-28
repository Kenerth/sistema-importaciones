# api-business — Fase 1 paso 3 (rebanada 2): endpoints de negocio de la API

Rama `feat/api-business`. Continúa `feat/api-rest` (rebanada 1: sesión, roles, catálogo y
precios). Trabaja solo en `apps/api/**`. Contrato: `specs/guia/03-api-y-sincronizacion.md`,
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
existen en `apps/api/src/errors.ts` y `apps/api/src/auth/require-role.ts`.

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

- T1 — S1 — compras: emitir, numeración y libro de inventario + anular con reverso.
- T2 — S2 — ventas (valida stock), ajustes de inventario y anticipos.
- T3 — S3 — consultas: inventario, estado de cuenta, facturas, promedio y reportes.
- T4 — S4 — errores del dominio con el sobre existente (STOCK_INSUFICIENTE, MOTIVO_REQUERIDO, TARA_INVALIDA, SIN_PRECIO).
- T5 — S5 — tests de integración con los ejemplos deterministas de la spec 09.

## Log

L1 — Pedido del dueño (2026-12-28): quiere que las sesiones abiertas avancen en paralelo en
las demás tareas del proyecto mientras esta sesión toma los validadores compartidos y la capa
SQLite/Tauri. Carril `api-business` = Fase 1 paso 3, rebanada 2 de la hoja de ruta.

Notas de arranque: los validadores Zod compartidos (`packages/shared`) los está haciendo otro
carril; mientras tanto usá guardas locales como en `apps/api/src/validation.ts`. `POST
/sync/push`, `/sync/pull`, `/sync/numero`, `/adjuntos` y `POST /dispositivos/vincular` quedan
para otras rebanadas. No toques `frontend/**` ni `packages/shared/**`.
