# 10 — Pendientes (decisiones abiertas)

Cosas que falta decidir o que el dueño/cliente debe confirmar. Cada una: pregunta concreta,
quién decide y qué se asume mientras tanto. Al resolverse se anota en `specs/guia/decisiones.md` y se
actualiza la spec que corresponda.

## Para el dueño / cliente

| # | Pregunta | Se asume mientras tanto |
| --- | --- | --- |
| P1 | ~~**Modelo de impresora térmica**~~ **Respondida (2026-12-28)**: 3nStar **RPT004**, rollo térmico **80 mm**, conexiones **USB + red LAN**, cortador automático, 230 mm/s. Falta confirmar con el vendedor que sea **ESC/POS** (el listado no lo dice). | Ancho 80 mm en el módulo ESC/POS; USB como conexión principal y LAN como alternativa; falta prueba física. |
| P2 | **Título del documento y datos definitivos de la empresa** (¿sigue "ORDEN DE COMPRA O REQUISA DE MATERIALES"?). El **logo** quedó resuelto el 2026-12-28: símbolo de reciclaje de tres flechas (ver `decisiones.md`); falta el resto de los datos definitivos de la empresa. | Los del talonario (`EMPRESA` en `frontend/src/data/mock.ts`); el logo fijo en `frontend/src/assets/logo-empresa.png`. |
| P3 | **Ganancia de la sucursal**: ¿basta el saldo «a favor» acumulado o quieren verla por día (con corte diario)? | Saldo acumulado (R12). |
| P4 | ¿La **sucursal** la opera la misma señora desde la PC o alguien más (otro dispositivo/usuario)? | Misma app y misma PC. |
| P5 | **App móvil**: ¿el socio necesita ver Reportes también, o solo Clientes/precios, Inventario y Facturas? | Solo lo pedido (07). |
| P6 | ¿El socio debe poder ver la **cuenta de CrisMetal** (saldo a favor) desde el celular? | No por ahora. |
| P7 | ¿Se quiere seguir con **exportación/embarques** y **limpieza de material con merma** en la próxima fase? | Anotados, fuera de esta fase. |
| P8 | ¿La venta necesita **comprador** o queda solo material+precio? | Solo material+precio (R15). |
| P9 | **Respaldos**: ~~¿copiar además a una carpeta sincronizada (Drive/Dropbox) o a un correo?~~ **Decidido (2026-12-28)**: respaldo automático **local**, a horas fijas, al disco de la computadora (retención 30 días); sin nube por ahora. **Respuesta del dueño (2026-12-28)**: datos y respaldos dentro del perfil de la app (`%APPDATA%`), **solo carpeta local** (sin disco externo automático ni nube), con los dos disparadores (al abrir si pasaron 24 h + tarea programada de Windows a hora fija registrada por el instalador). El dueño copia la carpeta a un USB cuando quiera. | Respaldo local desde la app con `VACUUM INTO` sobre SQLite (`sistema-AAAA-MM-DD.db`, retención 30 días). |
| P10 | **Acceso del móvil**: ~~¿Tailscale en la PC o VPS?~~ **Decidido (2026-12-28)**: por ahora el sistema queda **solo local** (app de escritorio con SQLite en la PC del mostrador, sin acceso remoto ni HTTPS público). El móvil y el acceso desde el teléfono quedan para el futuro; `apps/mobile` queda en el repo como base. | Sin acceso remoto por ahora; nada de Tailscale ni VPS obligatorio. |

## Para el equipo técnico

| # | Tema | Propuesta |
| --- | --- | --- |
| T1 | Esquema Drizzle PG + SQLite, migraciones y seeds. | Según 02. |
| T2 | `packages/shared`: mudar `calc.ts` de la demo y escribirlos tests (09). | Primera tarea de código del backend. |
| T3 | Tauri 2 + módulo Rust de impresión (06). | Después de SQLite/sync. |
| T4 | Número de operaciones del outbox por lote y tamaño del rango de numeración (p. ej. 100). | 200 ops / 100 números. |
| T5 | Ventas offline que dejan stock negativo al sincronizar: rechazar la segunda con aviso y ofrecer ajuste manual. | Como en 03. |
| T6 | `adjunto` en servidor local (disco) vs MinIO: carpeta del servidor con nombres por uuid + sha256. | Disco local primero. |
| T7 | Exportación a Excel real (ExcelJS) y PDF (pdfmake) fuera del navegador/Tauri. | En la app Tauri. |
| T8 | Job de GitHub Actions `windows-latest` que arma el `.exe` (08). | Cuando existan `api` y `src-tauri`. |
| T9 | CI actual: solo typecheck/build del escritorio en Ubuntu (`ci.yml`). | Agregar tests al crear `packages/shared`. |
| T10 | Reparar/usar `Sucursal` como organización vs `proveedor.es_sucursal` (dos conceptos). | Mantener ambos: `sucursal` (organización) y proveedor-especial Tipitapa. |

## Pendientes de verificación en la computadora (anotados el 2026-12-28, desde el celular)

Verificaciones manuales que no se pudieron hacer desde el teléfono. Quedan listas para retomar
cuando el dueño esté frente a la PC del mostrador:

- **V1 · Ventana Tauri** (`pnpm --filter @sistema/frontend tauri dev`): abrir la app nativa, emitir
  una compra y reabrir para confirmar que la capa SQLite persiste. Hoy se verificó solo por
  compilación (`cargo check`) y con tests sobre `node:sqlite`. Revisar además si las transacciones
  `BEGIN IMMEDIATE`/`COMMIT` emitidas sobre `plugin-sql` son atómicas; si el pool usa varias
  conexiones, mover la transacción a un comando Rust.
- **V2 · Sync de punta a punta** con la API y PostgreSQL levantados: vincular el dispositivo con el
  código de un solo uso, emitir una compra sin conexión, reconectar y ver el push del `outbox` y el
  pull con cursor. La cobertura actual es con fetch simulado.
- **V3 · Impresión física ESC/POS** (Fase 3): cuando llegue la **3nStar RPT004** (80 mm, USB + LAN),
  confirmar con el vendedor que hable ESC/POS y hacer la prueba de original, copia, corte y acentos;
  más el golden test de bytes en Rust.
- **V4 · `JWT_SECRET` propio** en el entorno de la API (hoy cae a un secreto de desarrollo) al
  levantar el servidor real del mostrador.
- **V5 · Datos de la empresa (P2)**: los confirma el dueño al final; hoy siguen los del talonario.
  El logo ya está definido e integrado (2026-12-28).
- **V6 · Pruebas manuales de la app móvil y del instalador Windows** (Fases 4 y 5), cuando existan.
- **V10 · Instalador Windows en PC limpia**: compilar el `.exe` en el job `windows-latest` (o en una PC Windows), instalarlo en una PC limpia y verificar accesos directos, arranque automático, la tarea programada de respaldo (`schtasks` 20:00 con `recicladora.exe --backup`), que la desinstalación borre tarea y accesos conservando `%APPDATA%`, y que el modo `--backup` headless cree el respaldo.
- **V9 · Respaldo y restauración en Windows**: probar en la app Tauri instalada que el respaldo
  automático de ≥ 24 h y el botón «Respaldar ahora» crean `sistema-AAAA-MM-DD.db`, que no se pisa
  el archivo del día, que la retención limpia los de más de 30 días y que la restauración
  reemplazando `recicladora.db` recupera los datos.
- **V8 · App móvil en teléfono/emulador**: el código de `apps/mobile` (Expo, rol `jefe`) está escrito y con tests de su lógica, pero no se probó en un dispositivo ni se compiló el APK. Falta también «Descargar PDF/Excel/Compartir» (botones deshabilitados con TODO): requiere el endpoint `/adjuntos` que todavía no existe. El saldo de anticipo del móvil se reconstruye desde `/sync/pull` porque no hay `GET /anticipos`.
- **V7 · Descarga real de PDF y Excel**: los tests cubren nombres, filas y formatos, pero no la
  descarga binaria en navegador/Tauri. Hacer un click-through de «Descargar PDF» y «Descargar Excel»
  en la vista previa y en el detalle de factura, y abrir el `.xlsx` en Excel.

- **V11 · Pantalla de impresora inalcanzable en la PC del mostrador** (visto el 2026-12-29 en la
  app 1.3.0 instalada en Windows): el botón «Configurar impresora» vive al final de la barra
  lateral, la barra tiene `overflow-y: auto` pero el scroll está oculto (`scrollbar-width: none`
  en `Sidebar.module.css`) y la vista previa de la factura tapa la barra con su capa, así que el
  dueño no pudo cargar `impresora_ip` ni hacer scroll. Arreglo pendiente: botón «Configurar
  impresora» en el propio aviso de impresión (abre el mismo `ConfiguracionImpresora`) y barra de
  scroll visible en la barra lateral. Mientras tanto, la impresión sale por la cola TCP/IP de
  Windows (Dispositivo TCP/IP `192.168.123.100`, driver Generic / Text Only, nombre
  `3nStar RPT004`, predeterminada) y la app la usa por el camino del spooler.

## Seguimiento de la revisión de v1.4.0 (pesos con un decimal)

Hallazgos **no bloqueantes** del review nativo de `v1.4.0` (2026-12-29), anotados para arreglarlos
en una próxima pasada. El bloqueo R3-001 (redondeo half-up en SQLite/JS vs PostgreSQL) ya se
corrigió en `54f38e8`. Las citas son las afirmaciones originales del revisor.

- **R1-001 · riesgo (aviso) · `frontend/src/db/migrations.ts:21-23`**: «La migración SQLite
  desactiva las claves foráneas antes de una transacción e intenta reactivarlas al final; SQLite no
  permite cambiar `PRAGMA foreign_keys` dentro de una transacción. Si el driver ya tiene una
  transacción activa al invocar `migrate()`, la desactivación puede no surtir efecto, y reconstruir
  y eliminar la tabla referenciada puede afectar comprobantes o dejar referencias inválidas.»
- **R2-001 · legibilidad (aviso) · `frontend/src/db/migrations.ts:14-18`**: «Migration idempotence
  is inferred from whether `sqlite_master.sql` contains the exact substring
  `ROUND(cantidad * precio_centavos)`. This couples a destructive table rebuild to DDL spelling
  rather than a schema version or column metadata: harmless rewording or casing changes can cause
  repeated rebuilds, while an unrelated matching expression could cause it to be skipped. Use an
  explicit migration marker or inspect the actual column and constraints.»
- **R2-002 · legibilidad (aviso) · `frontend/src/db/migrations.ts:24-39`**: «The full
  `comprobante_item` table definition is duplicated from the canonical schema. Future column or
  constraint changes must be applied in both places; if the copies drift, upgraded databases will
  receive a different table definition than fresh installations. Share a versioned table DDL
  builder or DDL fragment.»
- **R2-003 · legibilidad (sugerencia) · `frontend/src/db/repository.ts:459`**: «The fallback
  subtotal is calculated with an inline `Math.round`, duplicating the shared half-up centavo
  policy at the persistence boundary. If the shared money rule changes, this fallback can silently
  diverge. Reuse the shared rounding helper or centralize this calculation so local sync writes
  use the same rule.»
- **R2-004 · legibilidad (sugerencia) · `packages/shared/src/format.ts:24-26`**: «`cantidad`
  reimplements one-decimal normalization with its own `Math.round(n * 10) / 10 || 0` rather than
  reusing the shared `redondearCantidad` helper; the same formula is also open-coded in the input
  and persistence paths. This gives the display layer subtly different normalization behavior,
  such as for non-finite values, and obscures the single source of truth for the rounding
  contract. Normalize through one helper and keep formatting separate.»
- **R2-005 · legibilidad (sugerencia) · `specs/guia/README.md:56`**: «The updated rule still says
  an unqualified “nunca `float`”, even though this change stores decimal weights as SQLite `REAL`
  and transports them as Rust `f64`, while the other documentation now limits the prohibition to
  money. This contradictory guidance can mislead future maintenance; qualify it as never using
  floating point for money.»
- **R3-002 · confiabilidad (aviso) · `packages/shared/src/format.ts:105`**:
  «`limpiarTextoDecimal` elimina todo carácter que no sea dígito o punto, incluido el signo menos:
  escribir `-0.5` en el campo decimal deja `0.5` y lo propaga como peso positivo en lugar de
  rechazarlo como negativo.»

Deuda técnica anotada, no bloqueante: el push de `/sync` acepta número/serie explícitos sin
comprobar que caigan dentro del rango reservado del dispositivo; el rate limit de `/auth` es en
memoria por proceso; el build de `api` no limpia `api/dist` (pueden quedar artefactos viejos de un
`tsc` anterior).

## Cosas que ya quedaron resueltas (para no volver a preguntar)

- Moneda NIO, pesos con hasta un decimal, 1 lb = 453.59237 g, redondeo al centavo, sin RUC, siempre
  efectivo, cliente solo con nombre, numeración serie propia (C/T/V).
- Anular con motivo + corrección vinculada; precio tipeado = solo esa factura, al emitir
  pregunta si se guarda para el proveedor; «Cambiar precio» en Clientes actualiza la lista.
- Anticipos: cliente aplica hasta min(total, saldo); sucursal aplica entero; anular devuelve
  con reverso.
- Inventario inicial sin precio; precio promedio = lo pagado en compras del lapso, excluye
  sucursal y anuladas; CrisMetal suma a reportes/inventario pero no a Clientes/matriz/promedio.
- Modo local en la PC del mostrador (solo app + SQLite, sin PostgreSQL/API/servicios) con
  respaldo local y restauración documentada; servidor + móvil y VPS quedan como opción futura.
