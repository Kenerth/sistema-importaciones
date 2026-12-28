# shared-validators — Fase 1 paso 2: validadores Zod y reglas de borrador en `packages/shared`

Rama `feat/shared-validators`. Trabaja en `packages/shared/**` y en `frontend/src/lib/**` (solo
para reexportar). Contrato: `specs/guia/hoja-de-ruta.md` (Fase 1 paso 2),
`specs/guia/03-api-y-sincronizacion.md`, `specs/guia/01-negocio-y-reglas.md`,
`specs/guia/09-pruebas-y-aceptacion.md`.

## Specs

S1. `specs/guia/hoja-de-ruta.md:24-26`: «**Validaciones Zod en `packages/shared`** para
compras, ventas, ajustes y precios (reutilizables por API y dispositivos)».
`specs/guia/03-api-y-sincronizacion.md:3-4`: «API HTTP en **Node LTS + Fastify + Drizzle +
PostgreSQL 16**, validación con **Zod** desde `packages/shared`».

S2. Formas del contrato (spec 03, tabla de recursos): compra `{ id, fecha, proveedorId,
items[{materialId, precioCentavos, pesadas[{peso,tara}]}], corrigeA?,
anticipoAplicadoCentavos?, origen? }`; venta `{ id, fecha, items[{materialId, cantidad,
precioCentavos}] }`; ajuste de inventario `{ id, materialId, cantidadGramos, tipo: 'inicial',
nota?, fecha }`; precio append-only `{ clienteId, materialId, precioCentavos, motivo }`.
Códigos de error del dominio ya nombrados: `SIN_PRECIO`, `STOCK_INSUFICIENTE`,
`MOTIVO_REQUERIDO`, `TARA_INVALIDA`.

S3. `specs/guia/01-negocio-y-reglas.md:147`: «Cantidad 0 en todas las pesadas: «Todavía no hay
ninguna pesada cargada» (bloquea Vista …» y `specs/guia/04-escritorio.md:45`: «(deshabilitado
con el primer problema: «Todavía no hay ninguna pesada cargada», «Falta el …»». Los textos
exactos que ya usa la app están en `frontend/src/lib/draft.ts`: `'Todavía no hay ninguna
pesada cargada.'` y `` `Falta el precio de ${nombre}.` ``. Las reglas de borrador que hoy
viven en `frontend/src/lib/draft.ts` (tipos `DraftItem`/`CompraDraft`, `crearDraft`,
`draftConProveedor`, `cantidadDeItemDraft`, `itemsConCantidad`, `totalDraft`, `hayPesadas`,
`problemasDraft`, `preciosCambiados`, `draftACompraItems`, `anticipoAplicable`) pasan a
`packages/shared`, y `frontend/src/lib/draft.ts` queda como reexport para no tocar los
llamadores.

S4. `specs/guia/01-negocio-y-reglas.md`: reglas no negociables: «**Plata en centavos enteros,
pesos enteros** (la balanza no marca decimales). Nunca `float`. `1 lb = 453.59237 g` exacto.»
y «la factura aplica como mucho `min(total, saldo)`». `specs/guia/09-pruebas-y-aceptacion.md`:
«Nada de `float` en los tests: solo enteros (centavos/gramos/unidades)» y «Antes de un cambio
grande, el test de la regla se ve **fallar** (RED) y luego pasar (GREEN)».

S5. Ejemplos deterministas que deben quedar como tests en `packages/shared`
(`specs/guia/09-pruebas-y-aceptacion.md:33-46`): pesadas `120/0` y `85/6` ⇒ neto **199 lb** y
`60/2` ⇒ **58 lb**; `199 lb × C$ 11.00` y `58 lb × C$ 2.10` ⇒ total **C$ 2,310.80**; anticipo
C$ 1,500 aplicado ⇒ efectivo **C$ 810.80**; anticipo 3,000 se recorta a **C$ 2,310.80**
(saldo 689.20); «Pesada con tara > peso ⇒ «Revisar tara», no suma»; la validación rechaza
pesadas con `tara > peso` con el código `TARA_INVALIDA`.

S6. `specs/guia/09-pruebas-y-aceptacion.md:56`: «`pnpm typecheck` y `pnpm build` en verde;
tests nuevos en verde» — la app (`frontend`) debe seguir compilando sin cambios en sus
llamadores.

## Tasks

- T1 — S1/S2 — `e950a75` — agregar `zod` a `packages/shared/package.json` y los esquemas de compra, venta, ajuste de inventario y precio, con tipos inferidos exportados.
- T2 — S3 — `63e9a66` — mover a `packages/shared` las reglas de borrador de compra y dejar `frontend/src/lib/draft.ts` como reexport.
- T3 — S4/S5 — `e950a75` / `63e9a66` — tests nuevos en `packages/shared`: aceptación/rechazo de los cuatro esquemas (incluido `TARA_INVALIDA`), y las reglas de borrador con los ejemplos deterministas de la spec 09 (RED antes del código).
- T4 — S6 — `e950a75`+`63e9a66` verificados: 3 archivos / 39 tests en shared, api 15, typecheck y build en 0 — `pnpm typecheck`, `pnpm test` y `pnpm build` en verde en todo el monorepo.

## Log

L1 — Pedido del dueño (2026-12-28): «arranca con la A luego de esa haz de una la D»; A es la
Fase 1 paso 2 de `specs/guia/hoja-de-ruta.md` (validadores Zod en `packages/shared` y mudanza
de las reglas de borrador/anticipo del frontend).

Notas de arranque: `packages/shared` ya tiene `types.ts`, `calc.ts`, `format.ts` y 18 tests en
`rules.test.ts`; el paquete se consume como fuente TS (`"exports": { ".": "./src/index.ts" }`).
No toques `api/**` ni `frontend/src/pages/**` ni `frontend/src/context/**`: otro carril tomará
los validadores después y otro reemplazará el store por SQLite.
