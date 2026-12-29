# peso-decimal — permitir pesos con un decimal (0.5) y publicar versión nueva

Pedido urgente del dueño sobre la versión 1.3.0 en `main` (`37e085b`): poder cargar pesos
(lectura y tara) con **un solo decimal** —por ejemplo media libra— y subir una versión nueva.
Contrato: `specs/guia/01-negocio-y-reglas.md` (R4), `specs/guia/02-modelo-de-datos.md`,
`specs/guia/decisiones.md`.

## Specs

S1. Pedido del dueño: «quiero que en el peso me dejes poner 0.5 o decimales de solo uno osea 0.5
por que cuando se destara aveces se destara media asi que haz ese cambio rapido y sube una nueva
version».

S2. Pedido del dueño: «haz ese cambio rapido y sube una nueva version».

## Tasks

- T1 — S1 — **reglas puras** (`packages/shared`): validadores aceptan `peso`/`tara` con hasta un
  decimal y rechazan dos decimales o negativos; `netoDePesada`/`cantidadDePesadas` redondean a un
  decimal sin artefactos; `cantidadConUnidad` muestra decimales cuando hacen falta (`0.5 lb`,
  `199 lb`); helpers de texto para el campo decimal. Tests primero (RED).
- T2 — S1 — **escritorio**: los campos de Peso y Tara de la compra aceptan un decimal con teclado
  decimal; todas las cantidades en pantalla (compra, inventario, CrisMetal, reportes, ventas) usan
  el mismo formato; PDF/ticket/Excel muestran el decimal.
- T3 — S1 — **SQLite local**: `comprobante_item_pesada.peso/tara` y
  `comprobante_item.cantidad` admiten un decimal; la coherencia del subtotal usa redondeo
  half-up; migración idempotente para bases existentes; el sync local no trunca decimales.
- T4 — S1 — **API PostgreSQL** (base futura): columnas `numeric(12,1)`, check de subtotal con
  redondeo, migración Drizzle; sync y respuestas conservan el decimal.
- T5 — S1 — **docs**: actualizar `AGENTS.md`, `specs/guia/01-negocio-y-reglas.md`,
  `specs/guia/02-modelo-de-datos.md` y `decisiones.md`.
- T6 — S2 — **cierre y versión**: tests, typecheck, build y e2e en verde; versión 1.4.0; commits;
  tag `v1.4.0` y push (release del `.exe` por CI).

## Log

L1 — Pedido del dueño: «necesito una actualizacion urgente quiero que en el peso me dejes poner
0.5 o decimales de solo uno osea 0.5 por que cuando se destara aveces se destara media asi que
haz ese cambio rapido y sube una nueva version».

L2 — Cierre de código (2026-12-29), commits en `feat/peso-decimal` sobre `37e085b`:

- T1 y T2 → `8b5b790` feat(shared): allow weights with one decimal in compras
- T3 → `d70ee8a` feat(desktop): store one-decimal weights in local SQLite
- T5 → `c2b519b` docs(specs): document weights with one decimal
- T4 → `5283122` feat(api): store one-decimal weights in PostgreSQL
- T6 → `e4ce079` chore(release): bump version to 1.4.0

Verificación en verde (2026-12-29): `pnpm typecheck`, `pnpm test` (shared 45, api 60 con
PostgreSQL 16 en Docker, frontend 79, mobile 22), `pnpm build`, `pnpm test:e2e` 10/10 y
`cargo test --manifest-path frontend/src-tauri/Cargo.toml --lib` 22/22 (incluye
`imprime_cantidad_con_un_decimal`). RED observado antes de implementar: validadores rechazaban
`0.5`/`10.5` (4 tests fallaban en shared) y SQLite fallaba con `CHECK constraint failed:
comprobante_item_subtotal_coherente` en compra de 1.5 lb.

Slice: ~599 líneas cambiadas (+ snapshot Drizzle) en 5 commits — por encima del corte de ~400
líneas por revisión. Entrega: release directa sobre `main` con tag `v1.4.0` (pedido explícito
del dueño de subir la versión nueva).
