# 08 — Instalador y despliegue

El dueño decidió (2026-12-28): **el sistema queda solo local por ahora**. La PC del mostrador
instala **únicamente la app de escritorio con SQLite embebido**; no se instala PostgreSQL, ni
API, ni servicios de Windows, ni asistente de servicios. El código del servidor (`api/`) y del
móvil (`apps/mobile/`) se conserva en el repo como camino futuro, sin instalarse.

> **Estado**: el ejecutable/instalador todavía no se puede generar en esta máquina Linux; la
> compilación Windows se hará en GitHub Actions (`windows-latest`) o en una PC Windows. La app
> ya funciona con SQLite local (esquema, seeds, sincronización opcional y respaldo local).

## Destino A — PC del mostrador (Windows 10/11 x64), modo local

Una sola PC (la de la señora) corre **solo la app de escritorio**. Los datos viven en un archivo
SQLite embebido en la carpeta de datos de la app (`%APPDATA%\com.recicladora.mostrador\`,
archivo `recicladora.db`). La app funciona sin internet y sin servidor.

### Qué instala el instalador (`SistemaRecicladora-Setup-x.y.z.exe`)

1. **Aplicación de escritorio** (Tauri NSIS/MSI): acceso directo en el escritorio y en el menú
   de inicio; arranca sola al iniciar sesión.
2. **Base SQLite local**: la app crea el archivo `recicladora.db` en su carpeta de datos, aplica
   el esquema y carga los seeds (13 materiales, precios generales y de sucursal, Tipitapa,
   Cliente común) la primera vez, sin asistente de servicios. No hay migraciones de PostgreSQL ni
   variables de conexión.
3. **Sin servicios de Windows**: no se instala `postgresql-x64-16`, no se instala
   `RecicladoraApi`, no se instala NSSM ni runtime de Node embebido.
4. **Respaldo automático local**: al arrancar la app, si pasaron **≥ 24 horas** desde el último
   respaldo, se hace una copia consistente de la base con `VACUUM INTO`. El archivo se llama
   `sistema-AAAA-MM-DD.db` y se guarda por defecto en la carpeta de respaldos dentro de los datos
   de la app (`%APPDATA%\com.recicladora.mostrador\respaldos\`). Se conservan **30 días**; los
   respaldos vencidos se limpian solos. Nunca se pisa un respaldo existente del mismo día.
   - **Decisión del dueño (2026-12-28)**: los datos y los respaldos viven **dentro del perfil de
     la app** (`%APPDATA%\com.recicladora.mostrador\`), sin elegir rutas al instalar, porque la
     app se instalará en otra computadora con rutas desconocidas.
   - **Sin disco externo ni nube automáticos**: el respaldo es solo en la carpeta local. El dueño
     puede copiar la carpeta de respaldos a un USB cuando quiera (ver «Restauración»).
   - **Dos disparadores**: al abrir la app si pasaron ≥ 24 h (ya implementado) **y** una tarea
     programada de Windows que corre el respaldo a una hora fija (p. ej. 20:00), que registra el
     instalador (Fase 5).
5. **Respaldar ahora** en la barra lateral: muestra la fecha del último respaldo y permite
   lanzar un respaldo manual en cualquier momento. En el navegador (desarrollo) los respaldos no
   están disponibles y la app lo aclara; solo funcionan en la app de escritorio.
6. **Sincronización apagada por defecto**: si `VITE_API_URL` no está definido, la app no intenta
   conectarse a `127.0.0.1:3000` ni muestra avisos de error de red. Si más adelante se configura
   un servidor, el cliente de sincronización funciona como antes.

### Respaldos: cómo funcionan y cómo restaurar

- **Automático**: se ejecuta al abrir la app si pasaron 24 horas o más desde el último respaldo
  exitoso. La fecha del último respaldo queda guardada en la base local (`parametro`) y visible
  en la barra lateral.
- **Manual**: botón **«Respaldar ahora»** en la barra lateral. Si ya existe el respaldo del día,
  no lo sobrescribe y lo informa.
- **Copia fuera de la PC**: no es automática (decisión del dueño). La app deja los respaldos en
  `%APPDATA%\com.recicladora.mostrador\respaldos\` y el dueño puede copiar esa carpeta a un USB
  de vez en cuando: conviene hacerlo, porque un respaldo en el mismo disco no protege de una falla
  del disco. Hay que probar la restauración al menos una vez.

**Restauración** (con la app cerrada):

1. Cerrar la app de escritorio.
2. Hacer una copia de seguridad del `recicladora.db` actual en `%APPDATA%\com.recicladora.mostrador\`
   (por si hace falta volver atrás).
3. Copiar el respaldo elegido (`sistema-AAAA-MM-DD.db`, de la carpeta de respaldos) a `%APPDATA%\com.recicladora.mostrador\recicladora.db`, reemplazando el archivo
   actual.
4. Abrir la app y verificar que aparecen las facturas, el inventario y los clientes esperados.
   Si algo no cuadra, cerrar la app y volver a poner la copia de seguridad del paso 2.

### Ciclo de vida

- **Reinicio de la PC**: la app arranca al iniciar sesión; no hay servicios que esperar. Todo
  está en `recicladora.db`.
- **Corte de luz a mitad de trabajo**: cada operación se guarda en SQLite; lo ya emitido queda
  entero. El borrador de compra está guardado en el `localStorage` de la app en cada cambio.
- **Actualización**: se instala la versión nueva encima (mismo instalador). Conserva la carpeta
  de datos y los respaldos, aplica el esquema pendiente y no vuelve a cargar seeds si ya hay
  datos.
- **Desinstalación**: por defecto quita el programa y los accesos directos. Los datos
  (`%APPDATA%\com.recicladora.mostrador\`) y los respaldos quedan a mano; si se decide borrarlos,
  hacerlo después de copiar la carpeta de respaldos a un USB.

### Acceso remoto y móvil (futuro)

- **No hay acceso remoto por ahora**: no se instala Tailscale, ni VPS, ni túnel, ni HTTPS
  público. La app móvil (`apps/mobile/`) y la API (`api/`) quedan en el repo como base futura.
- **Opción futura servidor + móvil**: cuando se decida habilitar el celular, se podrá instalar
  el servidor (API + PostgreSQL) en la PC del mostrador o en un VPS con Docker Compose, restaurar
  el último respaldo SQLite/exportación correspondiente y configurar el móvil con la URL de la
  API. Ese camino no está instalado en el modo local actual.

### Cómo se construye el .exe (no en esta máquina)

No se puede compilar un instalador Windows desde esta PC Linux: la compilación se hace en
**GitHub Actions** con `windows-latest` (o en una PC Windows). El flujo de release del modo
local:

1. `pnpm install --frozen-lockfile && pnpm -r build` (bundle web del escritorio).
2. `cargo tauri build` en `frontend/src-tauri` (genera el instalador NSIS/MSI de la app sola;
   incluye `vs/runtime` necesarios; requiere WebView2 en Windows 10 — el instalador lo verifica).
3. **Inno Setup / NSIS** (si hace falta) arma el instalador final: app Tauri únicamente. No
   incluye API, Node portable ni PostgreSQL.
4. Se publica como **artefacto del release** (`SistemaRecicladora-Setup-x.y.z.exe`) y se sube
   al Release de GitHub. Firma de código: opcional (evita avisos de SmartScreen cuando haya
   certificado).

En el repo ya hay un `.github/workflows/ci.yml` que corre typecheck y build del escritorio en
cada push. El job de Windows se agrega cuando se empaquete el `.exe`.

## Destino B — VPS (futuro, sin tocar código)

`docker compose up -d` con: `postgres:16` (volumen), `api` (imagen desde `api`), `minio`
(opcional, si hay fotos/PDF en la nube), `caddy`/`nginx` con TLS. Restaurar el último respaldo
del mostrador; configurar el móvil con la URL pública. La PC del mostrador puede quedar
apuntando al VPS (y trabajar offline con su SQLite) o seguir con el servidor local. Nada de esto
se instala en el modo local actual.

## Criterios de aceptación (instalación en la PC del mostrador, modo local)

- En una PC Windows limpia, el `.exe` instala la app sin PostgreSQL/API/servicios y al terminar
  deja la app abierta en Compra.
- La app crea `recicladora.db` con los seeds y funciona sin internet; no intenta conectarse a
  `127.0.0.1:3000`.
- Emitir una factura, reiniciar la PC, abrirla: la factura y el inventario siguen igual.
- La barra lateral muestra el **último respaldo** y el botón **«Respaldar ahora»**; el respaldo
  diario aparece en la carpeta de respaldos con el nombre `sistema-AAAA-MM-DD.db`.
- El respaldo se puede restaurar siguiendo el procedimiento y los datos vuelven como estaban.
- Reinstalar la versión siguiente: los datos y los respaldos no cambian y no se recargan los
  seeds.

## Lo que está hecho / lo que falta

- **Hecho**: app de escritorio con SQLite local (esquema, seeds y repositorio), sync opcional
  apagado por defecto sin `VITE_API_URL`, respaldo local con `VACUUM INTO`, retención de 30 días,
  botón «Respaldar ahora» y fecha del último respaldo, con tests de
  Vitest; repo GitHub privado; CI de typecheck/build del escritorio (Ubuntu).
- **Falta**: `api` (Fastify + Drizzle), empaquetado real de `frontend/src-tauri`, job Windows que
  genere el `.exe` y la prueba manual de instalación/restauración en una PC Windows limpia. Hasta
  entonces no existe un ejecutable para la otra PC.
