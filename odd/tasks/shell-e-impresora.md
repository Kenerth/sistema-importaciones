# shell-e-impresora — barra lateral fija, nombre del lugar visible, impresora configurable y PDF en la vista previa

Otra versión del escritorio (v1.3.0) sobre `main` en `92a07fd`. El dueño reportó cuatro cosas al
empezar: el nombre de la sección activa desaparece del menú, la barra lateral solo se abre con las
tres barras, en Windows la impresión termina en Documentos sin salir papel y la vista previa no
tiene botón para guardar PDF. Contrato: `specs/guia/04-escritorio.md`,
`specs/guia/06-impresion-y-documentos.md`, `specs/guia/08-instalador-y-despliegue.md`,
`specs/guia/decisiones.md`.

## Specs

S1. Pedido del dueño (2026-12-29): «cuando estoy dentro de clientes inventario o cualquiera de
los otros y vuelvo a la barra donde estan todo esos se borra el nombre del lugar donde estoy como
se ve en esta foto».

S2. Pedido del dueño (2026-12-29): «quiero que la barra de la izquierda donde sale todo como
compra ventas y todo eso siempre este ahi no que tenga que tocar las 3 barras para abrirlo quiero
que por defecto siempre esté ahi y que hagas un botón como de flecha donde esta la x para
ocultarlo pero que el defecto siempre sea que este».

S3. Pedido del dueño (2026-12-29): «en windows no esta imprimiendo sale un anuncio de que se
envio a la carpeta de documentos pero no se imprime y el programa lo dectecta como que se
imprimio».

S4. Pedido del dueño (2026-12-29): «tampoco en la vista previa sale un apartado o boton oara
guardarlo como pdf».

S5. Pedido del dueño (2026-12-29): «dime que podemos hacer ?» → la impresora se configura desde
la app (IP de red), sin editar SQLite a mano.

S6. `specs/guia/06-impresion-y-documentos.md`: «**LAN (TCP raw, puerto 9100)**: es el camino
principal de la RPT004 y funciona igual en Linux y Windows», «`impresora_ip`: IP de la impresora
de red; vacío/ausente usa el spooler de Windows», y los valores del autotest: impresora
`192.168.123.100` (máscara `255.255.255.0`, DHCP desactivado), PC `192.168.123.10/24` sin
gateway ni DNS.

S7. `specs/guia/09-pruebas-y-aceptacion.md`: «Antes de un cambio grande, el test de la regla se
ve **fallar** (RED) y luego pasar (GREEN)»; `pnpm typecheck` + `pnpm test` + `pnpm build` en
verde y los recorridos E2E del escritorio siguen pasando.

## Tasks

- T1 — S1 — **nombre de la sección activa visible en el menú**: el ítem activo del menú
  desplegable se ve (hoy queda un hueco) porque el fondo usa `color-mix()` y el texto queda
  oscuro sobre oscuro; pasar a colores planos con el mismo contraste del `Sidebar`. Test que falle
  antes (RED).
- T2 — S2 — **barra lateral siempre visible por defecto, con botón de flecha para ocultarla**:
  la izquierda se muestra a cualquier ancho (reemplaza las tres barras), se oculta con la flecha
  (donde está la X) y se vuelve a abrir; arranca abierta en cada inicio. Verificar a 1440, 820 y
  390 px.
- T3 — S3/S5 — **configuración de la impresora en la app**: pantalla para cargar `impresora_ip`,
  `impresora_puerto`, `impresora_ancho`, `impresora_copias` (y `impresora_nombre` para Windows)
  en la tabla `parametro`, con probar impresión y ver qué camino usó (red o spooler).
- T4 — S3 — **resultado de impresión honesto**: el aviso distingue red/spooler y no afirma
  «impreso» cuando solo se aceptó el trabajo en el spooler de Windows; si no hay impresora
  configurada, dice cómo configurarla.
- T5 — S4 — **«Descargar PDF» en la vista previa también después de emitir** (hoy solo aparece
  en borrador y en Facturas).
- T6 — S6/S7 — **docs**: documentar en `08-instalador-y-despliegue.md` y
  `06-impresion-y-documentos.md` la red directa PC↔impresora con sus IPs y la nueva pantalla de
  configuración; actualizar `decisiones.md`.
- T7 — S7 — **cierre**: tests (Vitest + Rust), typecheck, build y E2E en verde; versión y tag
  `v1.3.0` (el push del tag es decisión del dueño).

## Log

L1 — Pedido del dueño (2026-12-29): «okey comencemos a trabajar en otra versión del sistema
primero que nada note que cuando estoy dentro de clientes inventario o cualquiera de los otros y
vuelvo a la barra donde estan todo esos se borra el nombre del lugar donde estoy como se ve en
esta foto /tmp/a52191e4-6538-4bb2-8525-10af7583b10e.jpg. luego quiero que la barra de la
izquierda donde sale todo como compra ventas y todo eso siempre este ahi no que tenga que tocar
las 3 barras para abrirlo quiero que por defecto siempre esté ahi y que hagas un botón como de
flecha donde esta la x para ocultarlo pero que el defecto siempre sea que este ahora otra cosa en
windows no esta imprimiendo sale un anuncio de que se envio a la carpeta de documentos pero no se
imprime y el programa lo dectecta como que se imprimio tampoco en la vista previa sale un
apartado o boton oara guardarlo como pdf asi que dime que podemos hacer ?»

L2 — Evidencia del 2026-12-29 (Windows): Ethernet en `192.168.123.10/24` (100/100 Mbps, cable a
la impresora), `ping 192.168.123.100` sin pérdida y
`Test-NetConnection 192.168.123.100 -Port 9100` → `TcpTestSucceeded : True`. La PC no tiene
internet en ese momento; el WiFi se había usado antes solo para descargar el `.exe`.

Notas de arranque: `MobileNav.module.css:163-166` declara `.nav-item.activo` con
`background: color-mix(in srgb, var(--surface) 72%, var(--primary-soft))` y
`color: var(--sidebar)`; el CSS compilado conserva el `color-mix` y en la PC Windows el ítem
activo queda transparente con texto oscuro (hueco visible en la foto). `Sidebar` se oculta bajo
`@media (min-width:1024px)` en `Sidebar.module.css:3-30`; `MobileNav` es el que dibuja las tres
barras y el drawer. En Windows el ancho CSS queda por debajo de 1024 (zoom/escala), por eso sale
el menú desplegable. Impresión: `frontend/src-tauri/src/transport.rs:166-175` y
`:96-152` (spooler Win32 con `GetDefaultPrinterA`, `StartDocPrinterA` RAW, éxito = bytes
escritos). Parámetros leídos por `escpos.rs:117-148`; el seed (`db/seed.ts:87-94`) no carga
ninguno. `VistaPreviaScreen.tsx:274-285` tiene «Descargar PDF» en borrador y `:238-247` tras
emitir solo Excel (falta PDF). No tocar `api/**`, `apps/mobile/**` ni `packages/shared/**`.

L3 — Cierre de código (2026-12-29), commits en `feat/shell-e-impresora` sobre `92a07fd`:

- T1 y T2 → `249e5d3` fix(desktop): keep the active drawer item visible and pin the sidebar open
- T3 y T4 → `166185a` feat(desktop): configure the printer from the app and report the real print path
- T5 → `0d993a1` feat(desktop): offer PDF download after issuing in the preview
- T6 → `1107889` docs(specs): document the direct printer network and the printer screen
- T7 → `e726bb9` chore(release): bump version to 1.3.0

Verificación en verde (2026-12-29): `pnpm typecheck`, `pnpm test` (shared 39, api 59,
frontend 77, mobile 22), `pnpm build`, `pnpm test:e2e` 10/10 y
`cargo test --manifest-path frontend/src-tauri/Cargo.toml --lib` 21/21. No verificable acá:
el `.exe` NSIS y la rama `cfg(windows)` del spooler (solo compilan en Windows).

Slice: 1075 líneas cambiadas en 5 commits — por encima del corte de ~400 líneas por revisión.
Al publicar se elige la forma de entrega: tag `v1.3.0` desde este branch (release directa) o
PR a `main`.
