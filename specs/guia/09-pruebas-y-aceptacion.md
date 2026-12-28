# 09 — Pruebas y aceptación

## Niveles

| Nivel | Herramienta | Qué cubre |
| --- | --- | --- |
| **Unitarias de reglas** | Vitest en `packages/shared` | neto de pesadas, totales al centavo, libras↔gramos, precio efectivo, precio promedio, saldo de anticipo y de sucursal, aplicación/recorte de anticipo, reversos, numeración, secuencias de anulación/corrección |
| **Integración de API** | Vitest + Fastify `inject` + Postgres de prueba (Docker/Testcontainers) | cada endpoint, permisos por rol, idempotencia, validaciones de servidor, sync push/pull |
| **Sincronización** | Test de dos clientes simulados | outbox, reintentos, rangos de número, conflictos (precio duplicado, venta sin stock) |
| **E2E del escritorio** | Playwright sobre la app web (dev build) | recorridos por pantalla (ver abajo), con datos fijos o SQlite temporal |
| **Impresión** | Golden test en Rust + prueba manual | bytes ESC/POS esperados; prueba con la impresora física |
| **Móvil** | Manual (lista de comprobación) | flujos de 07 y permisos (403 del servidor) |
| **Instalador** | Manual sobre VM Windows limpia | criterios de 08 |

## Reglas de oro

- Cada test de regla verifica **todos** los efectos observables (monto exacto, estado) y los
  casos que la regla nombra (ejemplos, bordes, errores). Se prueba por la interfaz pública,
  no por detalles internos.
- Antes de un cambio grande, el test de la regla se ve **fallar** (RED) y luego pasar (GREEN).
- Un cambio en código compartido (precios, cálculo, redondeo) obliga a correr todos los tests
  de `packages/shared` y una verificación diferencial de los flujos tocados.
- Nada de `float` en los tests: solo enteros (centavos/gramos/unidades).
- Los datos de prueba no dependen de la fecha real (fechas fijas/relativas controladas).

## Ejemplos deterministas (base de tests)

Copiados de `01-negocio-y-reglas.md`; cada uno es un test:

- Pesadas `120/0` y `85/6` ⇒ neto **199 lb**; `60/2` ⇒ **58 lb**.
- `199 lb × C$ 11.00 = C$ 2,189.00`; `58 lb × C$ 2.10 = C$ 121.80`; total **C$ 2,310.80**.
- Anticipo cliente C$ 1,500 aplicado ⇒ efectivo **C$ 810.80**; si el anticipo es 3,000, se
  recorta a **C$ 2,310.80** (efectivo 0) y el saldo queda 689.20.
- Promedio Cobre No. 2 = **C$ 10.83** (1,083 centavos) con 239 lb y C$ 2,589.00.
- 199 lb a gramos = **90,265 g** (redondeo entero de 90,264.88…).
- Sucursal: anticipos 6,000 − compras 6,120 = **−120** ⇒ a favor **C$ 120.00**.
- Sucursal: compra T-00003 de C$ 850 ⇒ a favor **C$ 970.00** y stock +100 lb.
- Anular T-00003 ⇒ saldo vuelve a **C$ 120.00** a favor y stock −100 lb.
- Noviembre 2026: invertido C$ 700.00, 70 lb, 1 factura (solo compra 00001).
- Matriz: Cobre No. 2 → mejor precio C$ 11.00 (Rosa Pérez) y no aparece Tipitapa.
- Pesada con tara > peso ⇒ «Revisar tara», no suma.
- Venta de 9999 lb con stock 239 ⇒ bloqueada, «No hay suficiente en bodega…».

## Recorridos E2E mínimos (escritorio)

1. Compra: proveedor, dos pesadas en un material y otra en otro, total, vista previa, emitir
   con precio cambiado (modal y guardar), éxito y ver en Facturas.
2. Anular y Corregir una factura: motivo obligatorio, estados y movimientos en inventario.
3. Clientes: cambiar precio (modal), dar anticipo, aplicar ese anticipo en una compra.
4. Inventario: agregar material, inventario inicial, precio promedio por lapso, estado de
   cuenta con movimiento de sucursal.
5. Ventas: bloqueo por stock y venta válida que descuenta.
6. Reportes: 3 semanas, mes pasado, matriz con estrella única, apartado de sucursal.
7. CrisMetal: sub-pestañas, proveedor fijo, precios propios, emitir T-, cuenta a favor,
   Tipitapa fuera de Clientes/Facturas/Matriz/Promedio.

## Definición de terminado (por spec)

- Criterios de aceptación de la spec, todos verificados con evidencia (test que pasa o
  captura/registro de recorrido manual).
- `pnpm typecheck` y `pnpm build` en verde; tests nuevos en verde.
- Documentación actualizada (esta carpeta de specs o `specs/guia/decisiones.md` si cambia una regla).
- Lo que quede sin verificar se anota en `10-pendientes.md` o en el reporte del trabajo.

## Datos de ejemplo para pruebas (seed)

Los de `02-modelo-de-datos.md` + compras de ejemplo con fechas relativas: 00001…00008,
T-00001/T-00002, V-00001/V-00002, una anulada (00005) y su corrección (00006), anticipos de
Rosa (1,500) y Taller (800), cuenta de sucursal a favor C$ 120.00.

## Estado actual

- `packages/shared` ya existe con las reglas puras (calc + format + tipos) y **18 tests de
  Vitest** que cubren los ejemplos numericos de esta spec: `pnpm test`.
- La demo se verifico con Chromium headless (script CDP) y capturas 01-29; `pnpm typecheck`,
  `pnpm test` y `pnpm build` en verde (tambien en CI).
- Lo que falta: tests de API/sync, E2E automatizado con Playwright y los del modulo Rust de
  impresion (golden test).
