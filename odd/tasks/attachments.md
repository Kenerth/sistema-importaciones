# attachments — Fase 3 paso 12: adjuntos (fotos, PDF, Excel) con storage local

Rama `feat/attachments`. Lado servidor de los adjuntos de la spec 06 y de la fila `/adjuntos`
de la spec 03. Trabaja en `api/**`. Contrato: `specs/guia/06-impresion-y-documentos.md`
(«Adjuntos (fotos y archivos)»), `specs/guia/03-api-y-sincronizacion.md` (tabla de recursos),
`specs/guia/02-modelo-de-datos.md` (tabla `adjunto`), `specs/guia/10-pendientes.md` (T6).

## Specs

S1. `specs/guia/06-impresion-y-documentos.md:71-74`: «`POST /adjuntos` (multipart) → guarda en
storage (disco local en el servidor interno, MinIO/S3 en VPS) y registra la fila `adjunto`
(mime, tamaño, sha256). Tipos: `foto` (comprobante firmado, del material), `pdf`, `excel`.»

S2. «Tamaño máximo 10 MB por archivo; jpg/png/webp/pdf.» y «En la ficha de la factura se ven y
se descargan los adjuntos; en papeleras/limpieza con auditoría.»

S3. `specs/guia/03-api-y-sincronizacion.md` tabla de recursos: «`POST /adjuntos` (multipart),
`GET /adjuntos/:id` | Fotos, PDF, Excel (storage local o S3/MinIO)».

S4. `specs/guia/10-pendientes.md` T6: «`adjunto` en servidor local (disco) vs MinIO: carpeta del
servidor con nombres por uuid + sha256. | Disco local primero.»

S5. La tabla `adjunto` ya existe en `api/src/db/schema.ts`: `id`, `comprobanteId` (NOT NULL, FK a
`comprobante`), `tipo` (`foto` | `pdf` | `excel`), `nombre`, `mime`, `tamano`, `sha256`,
`claveStorage`, `subidoPor`, `subidoEn`. Los CHECK ya validan `tipo` y `tamano >= 0`.

S6. Permisos (`specs/guia/03-api-y-sincronizacion.md`): la operadora y el admin pueden subir;
el rol `jefe` (móvil) **no** sube pero sí ve y descarga (la matriz le permite «Ver facturas y
descargar PDF/Excel»). Todas las rutas llevan `requireRole`.

S7. `specs/guia/09-pruebas-y-aceptacion.md`: «cada endpoint, permisos por rol, idempotencia,
validaciones de servidor» — los criterios de aceptación de la spec 06 incluyen «Subir una foto
como adjunto de una factura y verla luego en la ficha».

## Tasks

- T1 — S1/S2/S4 — `bc46839` — configuración de storage local (`ATTACHMENTS_DIR` por entorno, con un valor por defecto dentro del repo ignorado por git) y servicio que escribe el archivo con nombre por uuid + sha256 y registra la fila `adjunto` en la misma operación.
- T2 — S1/S2/S3 — `bc46839` — `POST /api/v1/adjuntos` (multipart, campo del archivo + `comprobanteId` + `tipo`), validando mime permitido (jpg/png/webp/pdf), tamaño máximo 10 MB y que el comprobante exista, con el sobre de error `{ code, message, detalles? }`.
- T3 — S3 — `bc46839` — `GET /api/v1/adjuntos/:id` (descarga con el mime y el nombre originales) y el listado de adjuntos de un comprobante para la ficha de la factura (por ejemplo `GET /api/v1/adjuntos?comprobanteId=...`).
- T4 — S6 — `bc46839` — permisos por rol en todas las rutas (subir: operadora/admin; listar y descargar: los tres roles) y registro de la fila `cambio` para que el móvil vea los adjuntos nuevos con el pull.
- T5 — S7 — `b1b3334` — tests de integración: subida válida y descarga con el mismo contenido, rechazo por mime no permitido, rechazo por tamaño mayor a 10 MB, comprobante inexistente, permisos (jefe no puede subir → 403) y limpieza del archivo en disco al borrar la fila si se implementa el borrado.

## Log

L1 — Pedido del dueño (2026-12-28): «tienes toda la libertad de hacer push si pasa algo solo vemos
las versiones y recuperamos, pero no me preguntes si debes hacer push y arranca el siguiente paso».
Siguiente paso = endpoint `/adjuntos`, que desbloquea «Descargar PDF/Excel/Compartir» en el móvil y
las fotos del comprobante en el escritorio.

Notas de arranque: `api/package.json` ya usa `@fastify/jwt`, `@node-rs/argon2`, `drizzle-orm`,
`pg`, `zod`; el build es el bundle de `api/scripts/build.mjs` (si agregás `@fastify/multipart`,
verificá que el bundle siga cargando con `node -e "import('./api/dist/app.js')"`). El campo
`comprobanteId` es NOT NULL en el schema: si querés adjuntar a otro entidad, no cambies el
esquema en esta rebanada — mantené comprobante. No toques `frontend/**`, `apps/mobile/**`,
`packages/shared/**` ni el `package.json` de la raíz: el cableado del escritorio y del móvil es la
rebanada siguiente.

Commits: `bc46839` (storage + rutas), `b1b3334` (tests), `8486aa1` (doc). Verificación: api 11 archivos / 59 tests; shared 39 + frontend 28 + mobile 22; typecheck, build y `node -e import('./api/dist/app.js')` en 0. Dependencia nueva: `@fastify/multipart@^10.1.10`. Sin endpoint de borrado (queda para la rebanada de papeleras/auditoría); RED no capturado en este carril.
