# windows-installer — Fase 5: instalador Windows (.exe NSIS), tarea programada de respaldo y CI

Rama `feat/windows-installer`. Cierra la Fase 5 en código: empaquetado de la app de escritorio con
su SQLite embebido, arranque automático, tarea programada del respaldo y job de CI que arma el
instalador en Windows. Contrato: `specs/guia/08-instalador-y-despliegue.md`,
`specs/guia/hoja-de-ruta.md` (Fase 5), `specs/guia/10-pendientes.md` (P9/P10 decididos),
`specs/guia/decisiones.md` (entradas del 2026-12-28).

## Specs

S1. `specs/guia/08-instalador-y-despliegue.md:11-16`: «Una sola PC (la de la señora) corre **solo
la app de escritorio**. Los datos viven en un archivo SQLite embebido en la carpeta de datos de la
app (`%APPDATA%\com.recicladora.mostrador\`, archivo `recicladora.db`). La app funciona sin
internet y sin servidor.»

S2. «### Qué instala el instalador (`SistemaRecicladora-Setup-x.y.z.exe`)»: «1. **Aplicación de
escritorio** (Tauri NSIS/MSI): acceso directo en el escritorio y en el menú de inicio; arranca
sola al iniciar sesión.» «2. **Base SQLite local**: la app crea el archivo `recicladora.db` en su
carpeta de datos, aplica el esquema y carga los seeds … la primera vez» «3. **Sin servicios de
Windows**: no se instala `postgresql-x64-16`, no se instala `RecicladoraApi`, no se instala NSSM
ni runtime de Node embebido.»

S3. «**Respaldo automático local**: al arrancar la app, si pasaron **≥ 24 horas** desde el último
respaldo, se hace una copia consistente de la base con `VACUUM INTO` …» y «**Dos disparadores**:
al abrir la app si pasaron ≥ 24 h (ya implementado) **y** una tarea programada de Windows que
corre el respaldo a una hora fija (p. ej. 20:00), que registra el instalador (Fase 5).»

S4. `specs/guia/hoja-de-ruta.md` Fase 5 paso 15: «**Job de CI `windows-latest`** que arma el
`.exe` (Tauri NSIS + Inno/NSIS final) y lo publica como release.» y paso 14: «**Instalador
Windows** (`SistemaRecicladora-Setup-x.y.z.exe`): app de escritorio + …».

S5. `specs/guia/decisiones.md`: «**Copia externa**: **solo carpeta local**; no hay copia automática
a disco externo ni nube.» y «los datos y los respaldos viven **dentro del perfil de la app**».

## Tasks

- T1 — S1/S2 — `25b6957` — activar el empaquetado de Tauri: `bundle.active = true`, `targets: ["nsis"]`, `productName` y `identifier` definitivos (`SistemaRecicladora-Setup-x.y.z.exe`), íconos existentes (los placeholder; el logo real es P2), accesos directos de escritorio y menú de inicio, y arranque automático al iniciar sesión (`tauri-plugin-autostart` o acceso directo en la carpeta Inicio).
- T2 — S3 — `25b6957` — **modo respaldo sin ventana**: el ejecutable acepta `--backup` y hace el respaldo (reusando la lógica actual de `VACUUM INTO`, retención 30 días y no pisar el del día) y termina sin abrir la interfaz; con la app abierta y en el uso normal no cambia nada.
- T3 — S3 — `25b6957` — **tarea programada de Windows**: hook del instalador NSIS (`installerHooks`) que registra una tarea diaria a hora fija (20:00) ejecutando `recicladora.exe --backup`, y que la borra al desinstalar. Sin `pg_dump`, sin servicios.
- T4 — S4 — `94d5167` — job de CI `windows-latest` en `.github/workflows/ci.yml`: instala pnpm, Node 22 y Rust, corre `pnpm install --frozen-lockfile` y `tauri build` (NSIS), sube el `.exe` como artefacto y lo publica como release cuando se empuja un tag `v*`.
- T5 — S2 — `d77211e` — actualizar `specs/guia/08-instalador-y-despliegue.md` («Lo que está hecho / lo que falta») y el README con la instalación local, el `.exe` en CI y la prueba manual pendiente en una PC Windows limpia.

## Log

L1 — Pedido del dueño (2026-12-28): «avisame cuánto falta para que esté listo y un pequeño listado
de lo que falta para que la app local ya quede funcionando». Siguiente paso = instalador Windows
(Fase 5).

Notas de arranque y límites de esta máquina: estamos en Linux; **no** se puede compilar el
instalador NSIS acá, así que la verificación local es `cargo check` + typecheck/test/build del
frontend, y el `.exe` se valida en el job `windows-latest` (la prueba manual en una PC limpia
queda como V10 en `10-pendientes.md`). El respaldo actual vive en `frontend/src/db/backup.ts` y
los comandos Rust de carpeta/archivo en `frontend/src-tauri/src/lib.rs`; el arranque de la app está
en `frontend/src/main.tsx`. No toques `api/**`, `apps/mobile/**` ni `packages/shared/**`.

Commits: `25b6957` (bundle NSIS + hooks + `--backup` headless), `94d5167` (job windows-latest), `d77211e` (docs). Verificación en Linux: typecheck, tests (39+59+36+22), build, E2E 10/10, `cargo check` y `cargo test --lib` (2 tests del respaldo headless con RED primero). Dependencias: `sqlx` directa en src-tauri. No verificable acá: el `.exe` NSIS, las comillas de `schtasks` y los atajos → V10.
