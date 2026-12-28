# Feature: api-base — `apps/api` mínimo (Fastify + Drizzle + PostgreSQL 16)

Primer cimiento del servidor: la API arranca, responde el health, las migraciones crean el
esquema de la spec 02 y los seeds cargan el catálogo inicial. Rama `feat/api-base`.
Fuente de reglas: `docs/specs/02-modelo-de-datos.md`, spec 03 (base `/api/v1`), spec 09.

## Specs

S1 — pedido del dueño (textual):

> empieza con el paso 1 y recuerda hacer comits

S2 — `docs/hoja-de-ruta.md`, Fase 1, paso 1 (textual):

> 1. **`apps/api` mínimo**: Fastify + Drizzle + PostgreSQL 16 con el esquema de la spec 02
>    (tablas, constraints, índices), migraciones versionadas y seeds de la spec 02.
>    - Tarea concreta: `packages/shared` ya tiene los tipos y `apps/api` se crea con
>      `pnpm-workspace.yaml` (ya incluye `apps/*`).
>    - Aceptación: la API arranca, `GET /api/v1/health` responde, las migraciones crean el
>      esquema y los seeds insertan los 13 materiales, precios generales y de sucursal,
>      "Cliente común" y "Tipitapa" (ver spec 02).

S3 — `docs/specs/02-modelo-de-datos.md`, "Datos iniciales (seed)" (textual):

> 1. Sucursal "casa central" (y fila CrisMetal si se modela como sucursal-taller).
> 2. Los 13 materiales del talonario: Cobre No. 2, Cobre No. 1, Bronce, Lata, Radiador Latón,
>    Condensador, Acero Inoxidable, Aluminio Mixto, Hierro, Alambre, Batería, Hule, Litografía.
> 3. Proveedor `general` ("Cliente común", `es_general=true`).
> 4. Proveedor de la sucursal: **Tipitapa** (`es_sucursal=true`).
> 5. Precios generales (por libra): Cobre No. 2 C$ 10.00, Cobre No. 1 C$ 12.00, Bronce C$ 8.50,
>    Lata C$ 2.00, Radiador Latón C$ 5.50, Condensador C$ 3.50, Acero Inoxidable C$ 3.00,
>    Aluminio Mixto C$ 2.50, Hierro C$ 1.00, Alambre C$ 2.00, Batería C$ 1.50, Hule C$ 0.50,
>    Litografía C$ 0.25.
> 6. Precios de la **sucursal** (lista propia): Cobre No. 2 C$ 8.50, Cobre No. 1 C$ 10.00,
>    Bronce C$ 7.00, Lata C$ 1.60, Radiador Latón C$ 4.50, Condensador C$ 3.00, Acero Inoxidable
>    C$ 2.50, Aluminio Mixto C$ 2.00, Hierro C$ 0.80, Alambre C$ 1.60, Batería C$ 1.20, Hule
>    C$ 0.40, Litografía C$ 0.20.
> 7. `usuario admin`/`jefe` creado por el asistente de instalación (contraseña la elige el
>    socio). `parametro.inicializado = true` al terminar: el asistente **no vuelve a correr**.
> 8. Contadores de serie: próxima compra empresa `1`, sucursal `1`, venta `1`.

S4 — `docs/specs/02-modelo-de-datos.md`, "Tablas del servidor (PostgreSQL)" (textual: el
conjunto de tablas y sus columnas/notas es el contrato del esquema):

> Tablas: `sucursal`, `usuario`, `material`, `proveedor`, `precio`, `comprobante`,
> `comprobante_item`, `comprobante_item_pesada`, `comprobante_pago`, `adjunto`,
> `ajuste_inventario`, `movimiento_anticipo`, `dispositivo`, `rango_numeracion`, `auditoria`,
> `parametro`, `cambio`. Ver `docs/specs/02-modelo-de-datos.md` para columnas, constraints,
> índices y reglas de consistencia.

S5 — `docs/specs/03-api-y-sincronizacion.md` (textual, encabezado):

> API HTTP en **Node LTS + Fastify + Drizzle + PostgreSQL 16**, validación con **Zod** desde
> `packages/shared`. JSON en todas las rutas. Base: `https://<host>/api/v1`.

## Tasks

- T1 — Andamiaje de `apps/api` (package.json, tsconfig, config por entorno, Fastify con
  `GET /api/v1/health` y arranque del servidor) — S1, S2, S5 — inline — commit `433ae9d` ✅
- T2 — Esquema Drizzle de PostgreSQL 16 con las 17 tablas de la spec 02, constraints e
  índices + migración versionada generada — S4 — inline — commit `8be9483` ✅
- T3 — Seeds de la spec 02 (sucursal, 13 materiales, Cliente común, Tipitapa, precios generales
  y de sucursal, parámetro inicializado, contadores de serie) — S2, S3 — inline — commit
  `e9ea9ac` ✅
- T4 — Tests de integración (Vitest + Fastify `inject` + PostgreSQL 16 en Docker): health,
  migración del esquema y contenido de los seeds; scripts raíz y CI — S2, S3 — inline — commit
  `e4753a3` ✅

Commits de la feature: `04f37ab` (documento), `433ae9d`, `8be9483`, `e9ea9ac`, `e4753a3`.
Corte de revisión: la feature supera las ~400 líneas porque la migración generada y su
snapshot de Drizzle (`apps/api/drizzle/`) son ~1.900 líneas de artefacto; el código escrito a
mano es ~900 líneas en 4 commits. Revisar por commit (T1 → T4).

Verificación observada (rama `feat/api-base`):

- `pnpm typecheck` ✅ (shared + desktop + api)
- `pnpm test` ✅ — shared 18 tests, api 11 tests (health, migración/esquema, seeds)
- `pnpm build` ✅ (desktop + api)
- `GET /api/v1/health` contra PostgreSQL 16 en Docker → `200 {"status":"ok","db":"ok"}`
- `pnpm --filter @sistema/api db:migrate` → 17 tablas, 32 CHECK, 37 índices
- `pnpm --filter @sistema/api db:seed` (dos veces) → 13 materiales, 2 proveedores, 26 precios,
  1 sucursal, 2 parámetros, sin duplicar

Decisiones técnicas tomadas (no cambian reglas de negocio):

- IDs `uuid` con `gen_random_uuid()` para filas creadas en el servidor; las tablas cuyos ids
  genera el dispositivo (`comprobante`, `comprobante_item`, pesadas, `ajuste_inventario`,
  `movimiento_anticipo`, adjuntos, auditoría) no tienen default: el id llega en el payload.
- El proveedor general y el de sucursal se identifican por sus banderas (`es_general`,
  `es_sucursal`), no por el literal `'general'` de la demo; `precio.cliente_id` es el UUID del
  proveedor. Al portar `precioEfectivo` a la API se pasa el id del proveedor general.
- Los contadores de numeración viven en `parametro` (`numeracion` jsonb) porque la spec 02 no
  define tabla de contadores; `rango_numeracion` queda para los rangos por dispositivo.
- Los precios iniciales quedan vigentes desde el momento del seed (`vigente_desde = now`).
- La vista derivada `movimiento_inventario` y las validaciones de servidor no entran en este
  paso: dependen de los endpoints de compras/ventas (spec 03, paso 3 de la hoja de ruta).
- `.env.example` no se pudo crear (bloqueo de ruta sensible del harness); las variables
  quedaron documentadas en `README.md`.


## Log

- L1 (dueño): «ya estoy en esta carpeta ya podemos comenzar con las specs entonces ?».
  Respondido con el estado: specs 01–10 escritas, `packages/shared` con reglas y 18 tests,
  `apps/desktop` demo; falta todo lo de producción.
- L2 (dueño): «empieza con el paso 1 y recuerda hacer comits». Autoriza Fase 1 paso 1
  (`apps/api` mínimo) con commits por unidad de trabajo en rama `feat/api-base`.
