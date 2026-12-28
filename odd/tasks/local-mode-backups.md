# local-mode-backups — modo local: sync apagado sin servidor y respaldo del SQLite

Rama `feat/local-mode-backups`. El dueño decidió (2026-12-28) que la instalación del mostrador
sea **solo la app con SQLite embebido**, sin PostgreSQL ni API, y con **respaldos programados**
al disco local (más copia opcional a disco externo). El código del servidor (`api/`) y del móvil
(`apps/mobile`) queda en el repo como camino futuro, sin instalarse. Contrato:
`specs/guia/08-instalador-y-despliegue.md`, `specs/guia/decisiones.md` (entrada del
2026-12-28), `specs/guia/10-pendientes.md` (P9/P10 decididos).

## Specs

S1. `specs/guia/decisiones.md`: «**Sin acceso remoto por ahora**: la API y el escritorio viven
en la PC del mostrador; no se publica nada a internet (ni Tailscale, ni VPS, ni túnel).» y
«**Respaldos**: tarea programada que corre a horas fijas y deja el respaldo en el disco local de
la computadora …, **más** una copia del archivo SQLite del escritorio. Se recomienda copiar
además a un disco externo o USB y probar una restauración».

S2. `specs/guia/08-instalador-y-despliegue.md:36-39`: «**Respaldo automático**: tarea programada
diaria que ejecuta `pg_dump` y deja un `.sql.gz` (o `.zip`) en
`C:\ProgramData\Recicladora\respaldos\`, se conservan 30 días; el asistente permite elegir
además una carpeta sincronizada (Drive/Dropbox) para copia externa.» — en el modo local el
volcado se hace sobre la base SQLite embebida (ver S1).

S3. `specs/guia/04-escritorio.md` y `specs/guia/09-pruebas-y-aceptacion.md`: la interfaz
aprobada y los recorridos E2E existentes no deben romperse; el `StoreApi` síncrono que consumen
las pantallas se mantiene.

S4. `specs/guia/03-api-y-sincronizacion.md`: el sync es opcional para el dispositivo; si no hay
servidor configurado, el dispositivo simplemente trabaja local (sin intentos de red ni avisos de
error que confundan a la operadora).

S5. `specs/guia/09-pruebas-y-aceptacion.md`: «Nada de `float` en los tests: solo enteros»,
«Antes de un cambio grande, el test de la regla se ve **fallar** (RED) y luego pasar (GREEN)» y
`pnpm typecheck` + `pnpm build` en verde.

## Tasks

- T1 — S4 — **sync apagado por defecto**: si `VITE_API_URL` no está definido, el cliente de sync no se usa (sin peticiones a `127.0.0.1:3000`, sin banner de «sin conexión» ni aviso de error): el escritorio trabaja local. Si la variable está definida, todo funciona como hoy. Tests de ambos casos.
- T2 — S1/S2 — **respaldo local de la base**: copia consistente con `VACUUM INTO` del archivo SQLite a una carpeta de respaldos (configurable; por defecto una carpeta dentro de los datos de la app), nombre con fecha `sistema-AAAA-MM-DD.db`, **retención de 30 días** y **segundo destino opcional** (disco externo/USB). El respaldo automático corre al arrancar si pasaron ≥ 24 h del último; nunca pisa un respaldo existente.
- T3 — S1/S2 — **experiencia en la app**: botón **«Respaldar ahora»** y fecha del **último respaldo** visible, con mensaje claro si falla (por ejemplo disco externo desconectado). En Tauri, usar una ruta real del sistema; en navegador, avisar que el respaldo solo está disponible en la app de escritorio.
- T4 — S5 — tests (Vitest) de la lógica: nombre/rotación/limpieza de respaldos vencidos, gating de 24 h, no pisar archivos, y el apagado del sync sin URL. Capturar RED antes de implementar.
- T5 — S2 — actualizar `specs/guia/08-instalador-y-despliegue.md` para que la instalación del mostrador sea **solo la app + SQLite** (sin PostgreSQL, sin API, sin servicios, sin asistente de servicios), con el respaldo local y la restauración documentada; dejar anotado qué queda como opción futura (servidor + móvil).

## Log

L1 — Pedido del dueño (2026-12-28): «dame tu recomendación: ¿es mejor seguir como vamos y dejar
deshabilitado lo que no usaremos o crear otra cosa?» → recomendación aceptada: seguir como
estamos, sin crear nada nuevo, apagando el sync cuando no hay servidor y agregando el respaldo
del SQLite desde la app.

Notas de arranque: `frontend/src/sync/client.ts` resuelve la URL con `resolveApiBaseUrl` y cae a
`http://127.0.0.1:3000`; `frontend/src/db/driver.ts` y `repository.ts` manejan el SQLite local
(drivers Tauri, memoria y node para tests); `frontend/src/context/store.tsx` ya hidrata desde
SQLite. Para `VACUUM INTO` se puede usar el propio driver (`execute`), y si hace falta crear la
carpeta destino, agregar un comando Rust mínimo en `frontend/src-tauri/src/lib.rs` (sin
dependencias npm nuevas si es posible). No toques `api/**`, `apps/mobile/**` ni
`packages/shared/**`.
