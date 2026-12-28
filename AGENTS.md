# AGENTS.md — cómo trabajar en este repositorio

Punto de entrada para asistentes de IA y personas que se suman al proyecto. **Leer esto
primero**, después seguir el orden de lectura.

## Orden de lectura (antes de escribir código)

1. [`docs/hoja-de-ruta.md`](docs/hoja-de-ruta.md) — en qué fase está el proyecto, qué sigue y
   en qué orden.
2. [`docs/specs/README.md`](docs/specs/README.md) + la spec de la tarea que vas a hacer
   (`01` a `10`).
3. [`docs/decisiones.md`](docs/decisiones.md) — bitácora y reglas acordadas con el dueño.
   Si algo se contradice con una spec, mandan `decisiones.md` + la spec de ese tema.
4. Si vas a tocar interfaz: [`docs/diseno-escritorio.md`](docs/diseno-escritorio.md) y las
   capturas de `docs/capturas/` (01–29) son el diseño aprobado.

## El proyecto en pocas líneas

Sistema para una recicladora de metales en Nicaragua: **app de escritorio** (el mostrador,
opera sin internet), **app móvil** (el socio), **API + PostgreSQL** (servidor, primero en la
PC del mostrador y luego opcionalmente VPS). Monorepo **pnpm**, **TypeScript** en todo; Rust
solo para la impresora térmica ESC/POS dentro de **Tauri**.

## Estado del repo

| Parte | Estado |
| --- | --- |
| `apps/desktop` | **Demo funcional** (React 19 + Vite + TS) con datos fijos en memoria; pantallas completas. Faltan SQLite local + sync + Tauri. |
| `packages/shared` | **Reglas puras** (dinero en centavos, pesos enteros, precio efectivo, anticipos, libro de inventario, promedio) + 18 tests de Vitest. |
| `apps/api` | No existe todavía (Fastify + Drizzle + PostgreSQL) — spec 02/03. |
| `apps/mobile` | No existe todavía (Expo) — spec 07. |
| `apps/desktop/src-tauri` | No existe todavía (Tauri + Rust ESC/POS) — spec 06. |

## Comandos

```bash
pnpm install
pnpm test        # Vitest de packages/shared
pnpm typecheck   # shared + desktop
pnpm build       # build de la demo de escritorio
pnpm --filter @sistema/desktop dev   # demo en http://127.0.0.1:5173
```

Atajos de la demo: `#compra`, `#facturas`, `#clientes`, `#inventario`, `#inventario/<id>`,
`#ventas`, `#reportes`, `#crismetal`.

## Reglas que NO se negocian (detalle en `docs/specs/01-negocio-y-reglas.md`)

- **Plata en centavos enteros, pesos enteros** (la balanza no marca decimales). Nunca `float`.
  `1 lb = 453.59237 g` exacto.
- **Comprobante inmutable**: copia el precio aplicado; se **anula** con motivo o se **corrige**
  (anular + nueva vinculada). Nunca se edita ni se borra.
- **Precios versionados (append-only)**: rige el más reciente anterior al momento. La sucursal
  no hereda la lista general.
- **Inventario = libro derivado**: compras `+`, ventas `−`, inventario inicial `+`, anulación
  revierte. Stock = suma; no hay contador mutable.
- **Anticipos**: cliente `saldo = entregas + reversos − aplicaciones` y la factura aplica como
  mucho `min(total, saldo)`; **sucursal** aplica la compra entera y su saldo puede quedar
  **a favor de la sucursal** (negativo).
- **Sucursal (CrisMetal / Tipitapa) no es un cliente**: fuera de Clientes, matriz de precios y
  promedio; sus compras **sí** suman al inventario y a los reportes de la empresa. Serie `T-`.
- **Series y momentos**: `00001` compras de empresa, `T-00001` sucursal, `V-00001` ventas; el
  número se asigna **al emitir** (un borrador no consume número).
- **Roles**: `operadora` (escritorio) hace todo el mostrador; `jefe` (móvil) ve inventario y
  facturas, cambia precios y agrega clientes, pero **no compra ni vende** (lo aplica el
  servidor).
- **No inventar reglas**: si falta una definición, mirar
  [`docs/specs/10-pendientes.md`](docs/specs/10-pendientes.md). Si ahí tampoco está, anotarla
  como pregunta nueva en ese archivo y preguntar antes de asumir.

## Cómo trabajar (definición de terminado)

1. Una tarea = **una spec + sus criterios de aceptación**. Leé la spec entera antes de tocar
   código; no agregues cosas que no estén en la spec o en `decisiones.md`.
2. Si cambiás una regla de negocio: **primero el test que falla** (RED), después el arreglo
   (GREEN). Los ejemplos deterministas de `docs/specs/09-pruebas-y-aceptacion.md` son tests.
3. Copia visible de la interfaz en **español** (Nicaragua); código, identificadores y commits
   en **inglés**. Commits convencionales: `feat(api): ...`, `test(shared): ...`, `docs(specs): ...`.
4. Rama nueva desde `main` por tarea; PR a `main` con la lista de criterios tildados y lo que
   quedó sin verificar (si algo no se pudo verificar, decirlo; no dar por aprobado lo no
   verificado).
5. Antes de cerrar: `pnpm typecheck && pnpm test && pnpm build` en verde. Si cambió una regla,
   actualizar `docs/decisiones.md` y la spec correspondiente.
6. Si tocás código compartido por varias pantallas o flujos (precios, cálculo, redondeo), corré
   todos los tests y revisá los flujos afectados.

## Convenciones de código

- TypeScript estricto (`strict`, `noUnusedLocals`); sin `any`; sin dependencias nuevas sin
  justificar en el PR.
- Las reglas de negocio puras viven en `packages/shared` (no duplicar cálculos en componentes).
- La UI de la demo usa CSS con tokens en `apps/desktop/src/app.css` (sin librerías de UI).
- Los nombres visibles del negocio y los mensajes de error están en español; el código no.

## Mapa del repositorio

```
docs/
  hoja-de-ruta.md       ← QUÉ HACER Y EN QUÉ ORDEN (empezar acá)
  decisiones.md         ← bitácora y reglas acordadas con el dueño
  specs/                ← el contrato (01 negocio/reglas … 10 pendientes)
  diseno-escritorio.md  ← brief de interfaz aprobado
  capturas/             ← 29 capturas de la demo aprobada
odd/                    ← registro de la demo (historia)
apps/desktop/           ← demo (React + Vite + TS)
packages/shared/        ← reglas puras + tests
```
