# desktop-e2e — Fase 4 de pruebas: E2E del escritorio con Playwright (spec 09)

Rama `feat/desktop-e2e`. Cierra la deuda de tests del frontend: hoy no hay runner ni un solo
test en `frontend/`. Contrato: `specs/guia/09-pruebas-y-aceptacion.md`. Trabaja en `e2e/**`,
el `package.json` de la raíz, `.github/workflows/ci.yml` y `odd/tasks/desktop-e2e.md`.

## Specs

S1. `specs/guia/09-pruebas-y-aceptacion.md:8`: «| **E2E del escritorio** | Playwright sobre la
app web (dev build) | recorridos por pantalla (ver abajo), con datos fijos o SQlite temporal |».

S2. «Recorridos E2E mínimos (escritorio)»: «1. Compra: proveedor, dos pesadas en un material y
otra en otro, total, vista previa, emitir con precio cambiado (modal y guardar), éxito y ver
en Facturas. 2. Anular y Corregir una factura: motivo obligatorio, estados y movimientos en
inventario. 3. Clientes: cambiar precio (modal), dar anticipo, aplicar ese anticipo en una
compra. 4. Inventario: agregar material, inventario inicial, precio promedio por lapso, estado
de cuenta con movimiento de sucursal. 5. Ventas: bloqueo por stock y venta válida que
descuenta. 6. Reportes: 3 semanas, mes pasado, matriz con estrella única, apartado de
sucursal. 7. CrisMetal: sub-pestañas, proveedor fijo, precios propios, emitir T-, cuenta a
favor, Tipitapa fuera de Clientes/Facturas/Matriz/Promedio.»

S3. `specs/guia/09-pruebas-y-aceptacion.md:22-27`: reglas de oro: «Cada test de regla verifica
**todos** los efectos observables (monto exacto, estado) y los casos que la regla nombra
(ejemplos, bordes, errores)»; «Nada de `float` en los tests: solo enteros»; «Los datos de
prueba no dependen de la fecha real (fechas fijas/relativas controladas)».

S4. `specs/guia/09-pruebas-y-aceptacion.md:33-46`: ejemplos deterministas que los recorridos
deben comprobar: neto **199 lb** y **58 lb** ⇒ total **C$ 2,310.80**; anticipo C$ 1,500 ⇒
efectivo **C$ 810.80**; sucursal a favor **C$ 120.00**; «Pesada con tara > peso ⇒ «Revisar
tara», no suma»; «Venta de 9999 lb con stock 239 ⇒ bloqueada, «No hay suficiente en bodega…»».

S5. `specs/guia/09-pruebas-y-aceptacion.md:56`: «`pnpm typecheck` y `pnpm build` en verde;
tests nuevos en verde» — el runner tiene que poder correr desde la raíz del repo y quedar
enchufado en CI (`.github/workflows/ci.yml`).

## Tasks

- T1 — S1 — armar el arnés: Playwright (devDependency), config con `webServer` que levante `frontend` en `127.0.0.1:1420`, script `pnpm test:e2e` en la raíz.
- T2 — S2 — recorridos 1, 2 y 3 (compra/emisión, anular y corregir, clientes/precios/anticipo).
- T3 — S2 — recorridos 4, 5, 6 y 7 (inventario, ventas, reportes, CrisMetal).
- T4 — S4 — aserciones con los montos exactos de la spec (centavos enteros) y fechas controladas.
- T5 — S5 — CI: job que corra `pnpm test:e2e` (con `playwright install --with-deps chromium`).

## Log

L1 — Pedido del dueño (2026-12-28): que las sesiones abiertas avancen en paralelo en las demás
tareas mientras esta sesión toma los validadores compartidos y la capa SQLite/Tauri.
Carril `desktop-e2e` = el E2E que exige la spec 09.

Notas de arranque: la app es `frontend/` (React + Vite, ruteo por hash `#compra`, `#facturas`,
`#clientes`, `#inventario`, `#ventas`, `#reportes`, `#crismetal`). Otros carriles están
cambiando `frontend/src/pages/**` (ya aplicado en main: `feat/frontend-spec-fixes`) y van a
reemplazar el estado en memoria por SQLite: escribí los selectores por texto visible
(copia en español) y por rol, no por clases CSS ni por detalles internos del store. No toques
`frontend/src/**` salvo permiso explícito: tu superficie es `e2e/**`, `package.json` (raíz),
`.github/workflows/ci.yml` y este documento.

L2 — Cierre (2026-12-28): commits `e2e31cb` (arnés), `3010295` (recorridos 1, 2a, 2b, 3a, 3b),
`c763ebb` (recorridos 4, 5, 6, 7a, 7b), `d533fea` (job de CI).
Verificación: `pnpm test:e2e` → 10 passed (6.5s); `pnpm typecheck`, `pnpm test` (shared 39 + api 53 +
frontend 28) y `pnpm build` en 0. No se modificó código de la app. Fechas controladas con
`page.clock.setFixedTime`; selectores por rol y copia visible. Chromium instalado en la caché local
de Playwright y en CI vía `npx playwright install --with-deps chromium`.
