# Hoja de ruta — de la demo al sistema real

Orden de trabajo para cualquier persona o asistente que tome el proyecto. Cada tarea tiene su
spec en `docs/specs/`; los criterios de aceptación de esa spec son la definición de terminado.
Marcar el avance acá y abrir un PR por tarea.

## Estado actual

- [x] Demo de escritorio aprobada por el dueño (React + Vite + TS, datos fijos) y 29 capturas.
- [x] Specs 01–10 en `docs/specs/`.
- [x] `packages/shared`: reglas puras + tipos + 18 tests de Vitest (`pnpm test`).
- [x] CI: typecheck + tests + build en cada push/PR.
- [x] Fase 1 paso 1: `apps/api` mínimo (Fastify + Drizzle + PostgreSQL 16, esquema de la
  spec 02, migración versionada, seeds y `GET /api/v1/health`) — rama `feat/api-base`,
  detalle en `odd/tasks/api-base.md`.
- [ ] Todo lo demás (ver abajo).

## Fase 1 — Cimientos del servidor (no depende de más decisiones)

1. **`apps/api` mínimo**: Fastify + Drizzle + PostgreSQL 16 con el esquema de la spec 02
   (tablas, constraints, índices), migraciones versionadas y seeds de la spec 02.
   - Tarea concreta: `packages/shared` ya tiene los tipos y `apps/api` se crea con
     `pnpm-workspace.yaml` (ya incluye `apps/*`).
   - Aceptación: la API arranca, `GET /api/v1/health` responde, las migraciones crean el
     esquema y los seeds insertan los 13 materiales, precios generales y de sucursal,
     "Cliente común" y "Tipitapa" (ver spec 02).
2. **Validaciones Zod en `packages/shared`** para compras, ventas, ajustes y precios
   (reutilizables por API y dispositivos).
3. **API REST (spec 03)**: auth JWT + refresh + roles (`operadora`, `jefe`, `admin`);
   endpoints de catálogo, precios (append), compras (emitir/anular/corregir), ventas,
   ajustes de inventario, anticipos, inventario, promedio, facturas y reportes.
4. **Sincronización (spec 03)**: `POST /sync/push`, `GET /sync/pull`, idempotencia por id,
   tabla `cambio` con `seq`, reserva de rangos de numeración (`C`, `T`, `V`).
5. **Tests de integración** de la API (Vitest + Fastify `inject` + PostgreSQL de prueba):
   los ejemplos de la spec 09 y la matriz de permisos.

## Fase 2 — Escritorio real (specs 04 + 02)

6. **Capa de datos local SQLite** en `apps/desktop` (sustituye a `data/mock.ts` y
   `state/store.tsx`): mismas tablas del dominio + `outbox` + `sync_cursor`.
7. **Conectar las pantallas** a la capa local (las pantallas y el diseño ya existen).
8. **Cliente de sincronización** (push/pull) y consumo de los rangos de número reservados.
9. **Envolver en Tauri 2** (`apps/desktop/src-tauri`): la app abre como ventana de escritorio
   (sin navegador).

## Fase 3 — Impresora y documentos (spec 06)

10. **Impresión térmica ESC/POS** en Rust (`src-tauri`): comando de impresión, ancho 80/58 mm,
    corte, copia/`COPIA`, golden test de bytes. Necesita la impresora física (P1: térmica
    80 mm MAX-POS; confirmar ESC/POS y USB con el vendedor).
11. **PDF con pdfmake** y **Excel con ExcelJS** reales en el escritorio (en la demo son
    impresión del navegador y CSV).
12. **Adjuntos** (foto del comprobante firmado, PDF): endpoint de subida + storage local.

## Fase 4 — App móvil (spec 07)

13. **`apps/mobile` con Expo**: ingreso del socio; clientes y precios (ver/cambiar/agregar);
    inventario y estados de cuenta; facturas (buscar, ver, descargar y compartir PDF/Excel).
    Sin compras ni ventas: el servidor rechaza con 403.

## Fase 5 — Instalador y despliegue (spec 08)

14. **Instalador Windows** (`SistemaRecicladora-Setup-x.y.z.exe`): app de escritorio +
    PostgreSQL como servicio + API como servicio + asistente de primera vez (corre una sola
    vez, `parametro.inicializado = true`) + tarea de respaldo diario.
15. **Job de CI `windows-latest`** que arma el `.exe` (Tauri NSIS + Inno/NSIS final) y lo
    publica como release.
16. **Prueba en una PC Windows limpia** según los criterios de aceptación de la spec 08.

## Fuera de alcance (hasta nueva orden)

- Exportación/embarques; limpieza de material con merma; costo y ganancia por venta;
  facturación fiscal (no hay RUC).
- Preguntas abiertas: `docs/specs/10-pendientes.md` (P1–P10 al dueño/cliente, T1–T10
  técnicos). No asumir respuestas: preguntar o dejarlo anotado.

## Cómo tomar una tarea (checklist)

- [ ] Leer `AGENTS.md`, la spec de la tarea y `docs/decisiones.md`.
- [ ] Rama nueva desde `main` (`feat/…`, `fix/…`).
- [ ] Si cambia una regla: test que falla primero, después el arreglo.
- [ ] `pnpm typecheck && pnpm test && pnpm build` en verde.
- [ ] PR a `main` con criterios de aceptación tildados y lo que quedó sin verificar.
- [ ] Si cambió una regla o se resolvió un pendiente: actualizar `decisiones.md` y la spec.
