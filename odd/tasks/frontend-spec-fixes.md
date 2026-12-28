# frontend-spec-fixes — cerrar las desviaciones del escritorio contra la spec 04

Rama `feat/frontend-spec-fixes`. Arreglos chicos y verificables en la UI de `frontend/`; no se
toca la capa de datos, ni `packages/shared`, ni Rust. Contrato: `specs/guia/04-escritorio.md`,
`specs/guia/05-crismetal-sucursal.md`, `specs/guia/06-impresion-y-documentos.md`.

## Specs

S1. `specs/guia/04-escritorio.md:44-45`: «**Vista previa →** (deshabilitado con el primer
problema: «Todavía no hay ninguna pesada cargada», «Falta el…»», y
`specs/guia/01-negocio-y-reglas.md:147`: «Cantidad 0 en todas las pesadas: «Todavía no hay
ninguna pesada cargada» (bloquea Vista …». El botón **no** se habilita con ese problema:
hoy `frontend/src/pages/CompraScreen.tsx` lo exceptúa con `soloFaltaPesada` y deja pasar a una
vista previa con filas inventadas (`FILAS_MOCK`, `ANTICIPO_MOCK`, `esMock` en
`frontend/src/pages/VistaPreviaScreen.tsx`). Se elimina el atajo y los datos mock.

S2. `specs/guia/04-escritorio.md:120-122`: «Fila de lapsos **1 día · 1 semana · 2 semanas ·
3 semanas · 1 mes** y selector **«O por mes»** (todos los meses con datos, del más nuevo al
más viejo; al elegir un mes los botones de lapso quedan inactivos).» Hoy los botones de lapso
siguen activos con un mes elegido (el click borra el mes) y el selector lista meses sin datos.

S3. `specs/guia/04-escritorio.md:78-80`: la tabla de Facturas mezcla Compra/Venta y el panel
de detalle tiene «botones **Reimprimir / PDF**, **Descargar Excel**, **Corregir** y **Anular**
(si vigente)»; `specs/guia/06-impresion-y-documentos.md:62`: nombre `venta-V-00002.pdf`. Hoy
«Reimprimir / PDF» se renderiza solo para compras.

S4. `specs/guia/05-crismetal-sucursal.md:33`: «Desplegable **«Ver movimientos de la cuenta»**:
fecha, tipo (`Anticipo entregado`, …)». Hoy `frontend/src/pages/CrisMetalScreen.tsx` corta la
lista a 8 filas.

## Tasks

- T1 — S1 — inline — commit: `fix(desktop): disable preview without weighings and drop mock preview rows`
- T2 — S2 — inline — commit: `fix(desktop): lock lapse buttons on month and list only months with data`
- T3 — S3 — inline — commit: `fix(desktop): show reprint/PDF action for sales in invoice detail`
- T4 — S4 — inline — commit: `fix(desktop): list full CrisMetal account movements`

## Log

L1 — Pedido del dueño (2026-12-28): «si prepara y abri los carriles para ir trabajando con el
b y c y recuerda ir haciendo comits para que mis compañeros puedan ir viendo los avances».
Carril B = los cuatro arreglos de spec 04 identificados en el diagnóstico del frontend.
