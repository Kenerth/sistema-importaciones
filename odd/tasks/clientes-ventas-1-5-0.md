# clientes-ventas-1-5-0 — anticipos editables, préstamos, clientes editables, venta multi-artículo y exportaciones (versión 1.5.0)

Seis mejoras pedidas por el dueño sobre la app de escritorio (sigue siendo local) y subida de
versión a 1.5.0, con un commit por mejora. Contrato: `specs/guia/01-negocio-y-reglas.md`,
`specs/guia/02-modelo-de-datos.md`, `specs/guia/06-impresion-y-documentos.md`,
`specs/guia/decisiones.md`.

## Specs

S1. «agregar boton de editar anticipo o borrarlo»

S2. «agrega en clientes  apartado de préstamo y que de cada factura tenga un botón que diga
abonar a préstamo esto es aparte de anticipo y tiene que poderse editar y borrar de igual manera
que el anticipo»

S3. «poder editar clientes por si puse el nombre mal»

S4. «en venta quiero que se pueda entregar un tipo de factura o algo osea que se puedan poner
varios artículos en venta para poder imprimir o exportar a Excel o pdf para enviárselo al
comprador en el exterior y poder poner varios artículos por que aveces no solo se vende de un
solo material»

S5. «que se puedan imprimir y mandar los precios en pdf o exel de los clientes osea al acceder a
clientes y donde tienen sus precios y anticipos poder marcar que es lo que quiero que vaya en la
impresión si solo precios o precios y anticipos o todo precios anticipos y prestamos»

S6. «que el boton de crismetal vaya arriba de los botones de respaldo e impresora»

S7. «la app sigue siendo local, no agregues más cambios de los que te pido. Y súbelo de versióna
la 1.5.0. Haz commit de acuerdo a cada feature y yo me encargaré de hacer los PR»

## Tasks

- T1 — S1 — **editar y borrar anticipos** (solo `entrega` manual): reglas en `shared`, SQLite y
  store (`actualizarMovimientoAnticipo`, `borrarMovimientoAnticipo`), botones Editar/Borrar en la
  lista de anticipos de Clientes, tests.
- T2 — S2 — **préstamos**: «la empresa le presta dinero al cliente»; deuda = préstamos − abonos
  + reversos; «Abonar a préstamo» en cada factura del cliente; apartado Préstamo con saldo,
  «Dar préstamo» y lista; editar/borrar solo movimientos manuales (`prestamo`); tabla
  `movimiento_prestamo` + columna `comprobante.prestamo_abonado_centavos` con migración
  idempotente; anular compra revierte el abono; tests.
- T3 — S3 — **editar cliente**: `actualizarProveedor` (nombre, teléfono, notas) en SQLite y
  store; botón Editar cliente y modal en Clientes; tests.
- T4 — S4 — **venta con varios artículos** + imprimir/PDF/Excel de la venta emitida desde
  Ventas; tests.
- T5 — S5 — **exportar PDF/Excel de la ficha del cliente seleccionado** con tildes de contenido
  (precios / anticipos / préstamos); tests de los documentos.
- T6 — S6 — **CrisMetal arriba de Respaldo e Impresora** en la barra lateral.
- T7 — S7 — **cierre**: versión 1.5.0 (frontend, Tauri), docs (`decisiones.md`), typecheck,
  tests y build en verde; commits por feature.

## Log

L1 — Pedido del dueño: «agregar boton de editar anticipo o borrarlo / agrega en clientes
apartado de préstamo y que de cada factura tenga un botón que diga abonar a préstamo esto es
aparte de anticipo y tiene que poderse editar y borrar de igual manera que el anticipo / poder
editar clientes por si puse el nombre mal / en venta quiero que se pueda entregar un tipo de
factura o algo osea que se puedan poner varios artículos en venta para poder imprimir o exportar
a Excel o pdf para enviárselo al comprador en el exterior y poder poner varios artículos por que
aveces no solo se vende de un solo material / que se puedan imprimir y mandar los precios en pdf
o exel de los clientes osea al acceder a clientes y donde tienen sus precios y anticipos poder
marcar que es lo que quiero que vaya en la impresión si solo precios o precios y anticipos o
todo precios anticipos y prestamos / que el boton de crismetal vaya arriba de los botones de
respaldo e impresora la app sigue siendo local, no agregues más cambios de los que te pido. Y
súbelo de versióna la 1.5.0. Haz commit de acuerdo a cada feature y yo me encargaré de hacer los
PR»

L2 — Decisiones del dueño (2026-12-31): préstamo = la empresa le presta dinero al cliente (cada
préstamo suma deuda; «Abonar a préstamo» desde una factura la baja); borrar un movimiento lo
elimina de la lista y recalcula el saldo; editar/borrar aplica solo a los movimientos cargados a
mano (entregas de anticipo, préstamos); las aplicaciones de una factura se corrigen anulando la
factura; el PDF/Excel de precios es solo del cliente seleccionado.

L3 — Cierre de código (2026-12-31), rama `feat/clientes-ventas-1.5.0` sobre `3ce8e59`:

- T1 → `d1151d3` feat(desktop): edit and delete manual anticipo movimientos
- T2 → `e91e28a` feat(desktop): add client prestamo account with abonos from facturas
- T3 → `98d8a9e` feat(desktop): allow editing client name, phone and notes
- T4 → `a6ea97a` feat(desktop): sell several items in one venta and print or export it
- T6 → `5990e37` feat(desktop): place CrisMetal button above backup and printer controls
- T5 → `51aa0e9` feat(desktop): export client prices, anticipos and prestamos to PDF and Excel
- T7 → este commit (versión 1.5.0 + docs)

RED observado antes de implementar: `esAnticipoEditable`/`saldoPrestamo`/`abonoPrestamoAplicable`/
`esPrestamoEditable`/`abonadoAPrestamoDeFactura` inexistentes en `shared` (5 tests fallaban);
`repo.actualizarMovimientoAnticipo`/`borrarMovimientoAnticipo`/`saveMovimientoPrestamo`/
`actualizarMovimientoPrestamo`/`borrarMovimientoPrestamo`/`updateProveedor` inexistentes en
SQLite; `./documentoCliente` inexistente en el worker de T5. GREEN: shared 50, api 60,
frontend 94, mobile 22; `pnpm typecheck`, `pnpm test` y `pnpm build` en verde (2026-12-31).
T4 es cambio de UI sobre un dominio que ya soportaba varios artículos: sin RED posible; se
verificó con typecheck y la suite existente. `pnpm test:e2e` no se corrió (requiere el binario
de escritorio levantado).

Revisión nativa (RDD encendido): rango `3ce8e59..5990e37` aprobado por la revisión
`review-76677a4b7469adcf` (lentes risk + reliability, riesgo alto por pedido del dueño de
editar/borrar plata guardada). Hallazgos informativos no bloqueantes: R3-001 un préstamo manual
editado o borrado puede dejar la deuda en negativo (el saldo se recalcula tal cual), R3-002 falta
test de la orquestación del store para abonar desde factura, R3-003 falta test del borrador de
venta multi-artículo. T5 quedó fuera de ese candidato y se revisa en el siguiente.

Slice: ~2.565 líneas cambiadas en 6 commits de feature (uno por pedido del dueño, que abre los
PRs); por encima del corte de ~400 líneas por revisión, aceptado por el pedido explícito de un
commit por mejora.
