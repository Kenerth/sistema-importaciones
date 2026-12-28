# desktop-documents — Fase 3 paso 11: PDF y Excel reales en el escritorio

Rama `feat/desktop-documents`. Sustituye la simulación de exportación de la demo. Trabaja solo
en `frontend/src/lib/**`, `frontend/package.json` y (si hace falta) `frontend/src/pages/**`.
Contrato: `specs/guia/06-impresion-y-documentos.md` y `specs/guia/04-escritorio.md`.

## Specs

S1. `specs/guia/06-impresion-y-documentos.md:58-61`: «**PDF** (A4, hoja réplica del talonario):
`pdfmake` con fuentes embebidas, en el dispositivo; nombre `factura-00009.pdf` /
`venta-V-00002.pdf` / `CrisMetal-T-00003.pdf`. En la demo, «Descargar PDF» usa la impresión
del sistema; en producción usa `pdfmake`.»

S2. `specs/guia/06-impresion-y-documentos.md:62-64`: «**Excel**: `ExcelJS` con formato
(encabezado, columnas material/libras/precio/total, totales); nombre `.xlsx` (en la demo es
CSV con BOM como aproximación).»

S3. `specs/guia/04-escritorio.md:56-57`: acciones de la vista previa: «**Descargar PDF**» y
«**Descargar Excel**»; y en el detalle de factura: «**Reimprimir / PDF**» y «**Descargar
Excel**». El nombre del archivo ya sale de `nombreArchivoComprobante`
(`frontend/src/lib/descargas.ts`) — reutilizalo, no lo dupliques.

S4. `specs/guia/01-negocio-y-reglas.md` (reglas no negociables que el documento debe respetar):
«Plata en centavos enteros, pesos enteros», «1 lb = 453.59237 g exacto»,
«Comprobante inmutable». Formato visible en español de Nicaragua (`monto`, `fechaHora` de
`@sistema/shared`).

## Tasks

- T1 — S1 — `213f7cf` — generar el PDF de la hoja réplica (talonario) con `pdfmake` y descargarlo con el nombre de la spec.
- T2 — S2 — `213f7cf` — generar el Excel real con `ExcelJS` (encabezado, columnas material/libras/precio/total, totales) y descargarlo `.xlsx`.
- T3 — S3 — `0a6e15f` — conectar «Descargar PDF» / «Descargar Excel» de la vista previa y del detalle de factura a los generadores reales, conservando la impresión del sistema donde la spec la pide.
- T4 — S4 — `8a4c429` — respetar centavos/pesos enteros y el formato nicaragüense; documentar las dependencias nuevas en el PR.

## Log

L1 — Pedido del dueño (2026-12-28): que las sesiones abiertas avancen en paralelo en las demás
tareas mientras esta sesión toma los validadores compartidos y la capa SQLite/Tauri.
Carril `desktop-documents` = Fase 3 paso 11 de `specs/guia/hoja-de-ruta.md`.

Notas de arranque: el estado sigue siendo el mock en memoria (`frontend/src/context/store.tsx`,
`frontend/src/data/mock.ts`): otro carril lo va a reemplazar por SQLite, así que **no toques
`store.tsx`, `data/mock.ts` ni `src-tauri/`**. Dependencias nuevas permitidas y justificadas:
`pdfmake` y `exceljs` en `frontend/package.json` (corré `pnpm install` y decilo en el reporte).
Ojo: la rama `feat/desktop-documents` no debe tocar el `package.json` de la raíz.

Commits: `213f7cf` (generadores PDF/Excel + descargas), `0a6e15f` (cableado en vista previa y facturas), `8a4c429` (tests). Verificación: shared 39 + api 53 + frontend 28 tests; typecheck y build en 0. Pendiente: click-through manual en Tauri/navegador para confirmar la descarga binaria (los tests cubren nombres, filas y formatos).
