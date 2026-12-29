# AGENTS.md — cómo trabajar en este repositorio

Punto de entrada para asistentes de IA y personas que se suman al proyecto. **Leer esto
primero**, después seguir el orden de lectura.

## Orden de lectura (antes de escribir código)

1. [`specs/guia/hoja-de-ruta.md`](specs/guia/hoja-de-ruta.md) — en qué fase está el proyecto, qué sigue y
   en qué orden.
2. [`specs/guia/README.md`](specs/guia/README.md) + la spec de la tarea que vas a hacer
   (`01` a `10`).
3. [`specs/guia/decisiones.md`](specs/guia/decisiones.md) — bitácora y reglas acordadas con el dueño.
   Si algo se contradice con una spec, mandan `decisiones.md` + la spec de ese tema.
4. Si vas a tocar interfaz: [`specs/guia/diseno-escritorio.md`](specs/guia/diseno-escritorio.md) y las
   capturas de `specs/assets/capturas/` (01–29) son el diseño aprobado.

## El proyecto en pocas líneas

Sistema para una recicladora de metales en Nicaragua: **app de escritorio** (el mostrador,
opera sin internet), **app móvil** (el socio), **API + PostgreSQL** (servidor, primero en la
PC del mostrador y luego opcionalmente VPS). Monorepo **pnpm**, **TypeScript** en todo; Rust
solo para la impresora térmica ESC/POS dentro de **Tauri**.

## Estado del repo

| Parte | Estado |
| --- | --- |
| `frontend` | **Demo funcional** (React 19 + Vite + TS + Tauri 2) con datos fijos en memoria; pantallas completas. Falta SQLite local + sync. |
| `packages/shared` | **Reglas puras** (dinero en centavos, pesos con hasta un decimal, precio efectivo, anticipos, libro de inventario, promedio) + 18 tests de Vitest. |
| `api` | No existe todavía (Fastify + Drizzle + PostgreSQL) — spec 02/03. |
| `apps/mobile` | No existe todavía (Expo) — spec 07. |
| `frontend/src-tauri` | Envoltorio Tauri 2 base (ventana + build); falta el comando Rust de impresión ESC/POS — spec 06. |

## Comandos

```bash
pnpm install
pnpm test        # Vitest de packages/shared
pnpm typecheck   # shared + frontend
pnpm build       # build de la demo de escritorio
pnpm --filter @sistema/frontend dev   # demo en http://127.0.0.1:1420
```

Atajos de la demo: `#compra`, `#facturas`, `#clientes`, `#inventario`, `#inventario/<id>`,
`#ventas`, `#reportes`, `#crismetal`.

## Reglas que NO se negocian (detalle en `specs/guia/01-negocio-y-reglas.md`)

- **Plata en centavos enteros; pesos (lb/kg) con hasta un decimal** (p. ej. `0.5` cuando se
  destara media libra). La plata nunca en `float`; los pesos se redondean a un decimal.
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
  [`specs/guia/10-pendientes.md`](specs/guia/10-pendientes.md). Si ahí tampoco está, anotarla
  como pregunta nueva en ese archivo y preguntar antes de asumir.

## Cómo trabajar (definición de terminado)

1. Una tarea = **una spec + sus criterios de aceptación**. Leé la spec entera antes de tocar
   código; no agregues cosas que no estén en la spec o en `decisiones.md`.
2. Si cambiás una regla de negocio: **primero el test que falla** (RED), después el arreglo
   (GREEN). Los ejemplos deterministas de `specs/guia/09-pruebas-y-aceptacion.md` son tests.
3. Copia visible de la interfaz en **español** (Nicaragua); código, identificadores y commits
   en **inglés**. Commits convencionales: `feat(api): ...`, `test(shared): ...`, `docs(specs): ...`.
4. Rama nueva desde `main` por tarea; PR a `main` con la lista de criterios tildados y lo que
   quedó sin verificar (si algo no se pudo verificar, decirlo; no dar por aprobado lo no
   verificado).
5. Antes de cerrar: `pnpm typecheck && pnpm test && pnpm build` en verde. Si cambió una regla,
   actualizar `specs/guia/decisiones.md` y la spec correspondiente.
6. Si tocás código compartido por varias pantallas o flujos (precios, cálculo, redondeo), corré
   todos los tests y revisá los flujos afectados.

## Convenciones de código

- TypeScript estricto (`strict`, `noUnusedLocals`); sin `any`; sin dependencias nuevas sin
  justificar en el PR.
- Las reglas de negocio puras viven en `packages/shared` (no duplicar cálculos en componentes).
- La UI de la demo usa CSS Modules por página/componente con tokens en `frontend/src/styles/global.css` (sin librerías de UI).
- Los nombres visibles del negocio y los mensajes de error están en español; el código no.

## Mapa del repositorio

```
specs/
  docs/                 ← descripción del proyecto y requisitos del producto
  modules/              ← backend, base de datos y frontend
  guia/
    hoja-de-ruta.md     ← QUÉ HACER Y EN QUÉ ORDEN (empezar acá)
    decisiones.md       ← bitácora y reglas acordadas con el dueño
    diseno-escritorio.md ← brief de interfaz aprobado
    01…10               ← el contrato detallado (negocio/reglas … pendientes)
  assets/
    capturas/           ← 29 capturas de la demo aprobada
    referencias/        ← fotos del talonario real y la libreta de pesadas
odd/                    ← registro de la demo (historia)
frontend/           ← demo (React + Vite + TS)
packages/shared/        ← reglas puras + tests
```

<!-- fwinit-studio:start -->
## Diseño con fwinit Studio

Cuando el pedido sea crear, revisar o modificar un diseño del editor de fwinit Studio:

1. Usá el MCP `fwinit-studio`. Antes de tocar archivos llamá a `studio_context` para ver los diseños disponibles, los sistemas instalados en el proyecto (`projectSystems` e `installedInProject`), el sistema recomendado (`recommendedSystem`), sus reglas de composición/responsive, `design/system.md` del proyecto y las imágenes de referencia del shell (sidebar de escritorio y navegación móvil) que ya devuelve como bloques `image` para el sistema recomendado/activo: miralas en esa primera llamada, porque verlas ahí cuenta como leídas en la sesión. Si hay un slug, llamá a `read_design` (y a `read_design_file` / `read_design_system_file` si necesitás más detalle).
2. Si el proyecto tiene un sistema de diseño instalado (`design-system/<id>/index.html`, `projectSystems` no vacío), usá ese sistema (`recommendedSystem` o uno de `projectSystems`): nunca elijas el sistema de diseño por criterio estético ni uses uno que no esté instalado en el proyecto.
3. Leé la galería completa del sistema de diseño activo con `read_design_system_gallery` (`design-system/<id>/index.html`, HTML íntegro sin truncar). Es obligatorio: `write_design` rechaza el guardado si el diseño usa un sistema no instalado cuando el proyecto tiene alguno instalado, y hasta que esta sesión lea la galería entera del sistema (con `read_design_system_gallery` o `read_design_system_file` con `index.html`).
4. Mirá las imágenes de referencia del shell del sistema de diseño activo (sidebar de escritorio y navegación móvil): `studio_context` ya las devuelve y alcanza con verlas ahí; `read_design_system_reference` sirve para volver a leerlas (`reference/desktop-shell.png` y `reference/mobile-shell.png`). Es obligatorio: `write_design` rechaza el guardado hasta que esta sesión las haya visto todas (cuando el proyecto las tiene), y verlas en la respuesta de `studio_context` cuenta como vistas.
5. El slug debe existir: si el usuario no tiene el diseño creado, pedile que lo cree en Studio con Nuevo diseño y elija el sistema de diseño (si el proyecto tiene un sistema instalado, que elija ese).
6. Usá únicamente la paleta/tokens y la tipografía del sistema de diseño que devuelve el MCP. En `style` escribí colores con `var(--token)`; no inventes valores ni reemplaces el sistema de diseño.
7. Construí siempre mobile-first y verificá el diseño a 390, 820 y 1440 px.
8. Editá el documento de bloques (`section`, `container`, `heading`, `text`, `button`, `input`, `card`, `image`, `divider`) y sus pantallas (`screens` / `activeScreenId`). Mantené ids únicos.
9. Cuando el contrato de la galería necesita `@media` o JS reales (sidebar sticky, menú hamburguesa con `dialog`, bottom nav + FAB) los bloques no alcanzan: nunca sustituyas el contrato en silencio; guardá el diseño como HTML autocontenido con `document.html` (CSS/JS inline) y `write_design` lo escribe tal cual en `design/<slug>/index.html` con un `design.json` mínimo `{ title, html: true }`.
10. Guardá siempre con `write_design` (valida `design.json` y regenera `styles.css` e `index.html`, salvo en diseños HTML que se guardan verbatim); no escribas esos archivos a mano.
11. Al terminar, respondé breve qué cambiaste y el slug; el Studio abierto recarga el diseño al volver el foco.
<!-- fwinit-studio:end -->
