# 08 — Instalador y despliegue

El dueño decidió: **el servidor vive en la PC del mostrador** (junto con la app de escritorio) y
se instala una sola vez. El VPS queda como opción futura, con el mismo código.

> **Estado**: el ejecutable/instalador **no se puede generar todavía** — falta la app real
> (backend + Tauri). Esta spec define exactamente qué tiene que hacer y cómo se construye.
> Hoy la demo corre solo con `pnpm dev` en desarrollo.

## Destino A — PC del mostrador (Windows 10/11 x64), todo en uno

Una sola PC (la de la señora) corre: la app de escritorio (ventana) y el servidor en segundo
plano (API + PostgreSQL). La app se conecta a `http://127.0.0.1:8787/api/v1`.

### Qué instala el instalador (`SistemaRecicladora-Setup-x.y.z.exe`)

1. **Aplicación de escritorio** (Tauri NSIS/MSI): acceso directo en el escritorio y en el
   menú de inicio; arranca sola al iniciar sesión.
2. **PostgreSQL 16** (instalación silenciosa): servicio de Windows `postgresql-x64-16` con
   arranque Automático; **directorio de datos** en `C:\ProgramData\Recicladora\datos\pgdata`
   (fuera de la carpeta del programa, para que las actualizaciones no lo toquen); base
   `recicladora`; usuario de aplicación con contraseña generada y guardada en el archivo de
   configuración del servicio (permisos restringidos).
3. **API** (`apps/api` empaquetada para Windows + runtime de Node embebido en
   `C:\Program Files\Recicladora\servidor\`): servicio de Windows `RecicladoraApi` (vía NSSM
   o wrapper) con arranque Automático; escucha en `127.0.0.1:8787`. Si el celular va a
   entrar por la red local, regla de firewall para el puerto 8787 solo en redes privadas.
4. **Asistente de primera vez** (lo corre el instalador una sola vez, contra la API):
   - aplica migraciones (`drizzle`) y carga los seeds (13 materiales, precios generales y de
     sucursal, Tipitapa, Cliente común);
   - pide crear el **usuario del socio** (correo + contraseña);
   - opcional: nombre de la empresa / logo / título del documento (valores por defecto: los
     del talonario);
   - deja `parametro.inicializado = true`.
   - **No vuelve a correr**: al abrir la app, si `inicializado = true`, entra directo a
     Compra sin preguntar nada más (confirmado con el dueño).
5. **Respaldo automático**: tarea programada diaria que ejecuta `pg_dump` y deja un
   `.sql.gz` (o `.zip`) en `C:\ProgramData\Recicladora\respaldos\`, se conservan 30 días; el
   asistente permite elegir además una carpeta sincronizada (Drive/Dropbox) para copia
   externa.
6. **Servicio de sincronización del móvil** (por ahora: la API expone el puerto; para acceso
   desde afuera se instala **Tailscale** como paso separado, ver abajo).

### Ciclo de vida

- **Reinicio de la PC**: ambos servicios arrancan solos (Automático, con reinicio en fallo) y
  la app abre al iniciar sesión. No se pierde ningún dato (todo está en `pgdata`).
- **Corte de luz a mitad de trabajo**: PostgreSQL es transaccional; lo ya guardado está
  entero. El borrador de compra está guardado en el `localStorage` de la app en cada cambio.
- **Actualización**: se instala la versión nueva encima (mismo instalador). Conserva
  `pgdata` y los respaldos, corre las migraciones pendientes y **no** vuelve a pedir la
  configuración. Si la app no puede conectarse al servidor, muestra el aviso y espera.
- **Desinstalación**: por defecto quita programas y servicios; si preguntan «¿borrar los
  datos?» y se responde que sí, recién ahí se borra `pgdata` (con el respaldo diario a mano).

### Acceso del celular

- **Mismo Wi-Fi / misma red**: `http://<IP-de-la-PC>:8787` (regla de firewall solo en red
  privada). Sirve para probar.
- **Desde afuera** (recomendado): instalar **Tailscale** en la PC y en el celular → el móvil
  usa el nombre de la máquina en la cola de Tailscale, sin abrir puertos al internet y con
  cifrado. Alternativa futura: VPS.
- La app móvil se configura con la URL de la API; nunca hay contraseñas de base en el cliente.

### Cómo se construye el .exe (no en esta máquina)

No se puede compilar un instalador Windows desde esta PC Linux: la compilación se hace en
**GitHub Actions** con `windows-latest` (o en una PC Windows). El flujo de release:

1. `pnpm install --frozen-lockfile && pnpm -r build` (desktop web bundle + API compilada con
   esbuild/tsup).
2. `cargo tauri build` en `apps/desktop/src-tauri` (genera el instalador NSIS/MSI; incluye
   `vs/runtime` necesarios; requiere WebView2 en Windows 10 — el instalador lo verifica).
3. **Inno Setup / NSIS** arma el instalador final: app Tauri + API + Node portable +
   PostgreSQL silencioso + script de asistente inicial + tarea de respaldo + servicios.
4. Se publica como **artefacto del release** (`SistemaRecicladora-Setup-x.y.z.exe`) y se sube
   al Release de GitHub. Firma de código: opcional (evita avisos de SmartScreen cuando haya
   certificado).

En el repo ya hay un `ci.yml` que corre typecheck y build del escritorio en cada push; el job
de Windows se agrega cuando existan `src-tauri` y `apps/api`.

## Destino B — VPS (cuando se decida, sin tocar código)

`docker compose up -d` con: `postgres:16` (volumen), `api` (imagen desde `apps/api`), `minio`
(opcional, si hay fotos/PDF en la nube), `caddy`/`nginx` con TLS. Restaurar el último respaldo
del mostrador; configurar el móvil con la URL pública. La PC del mostrador puede quedar
apuntando al VPS (y trabajar offline con su SQLite) o seguir con el servidor local.

## Criterios de aceptación (instalación en la PC del mostrador)

- En una PC Windows limpia, el `.exe` instala todo sin intervención y al terminar deja la app
  abierta en Compra.
- El asistente corre una sola vez: cerrar la app y volver a abrirla no pide nada; reiniciar
  Windows tampoco.
- Servicios `postgresql-x64-16` y `RecicladoraApi` arrancan solos al reiniciar; la API
  responde en `http://127.0.0.1:8787/api/v1` (healthcheck).
- Emitir una factura, reiniciar la PC, abrirla: la factura y el inventario siguen igual.
- El respaldo diario apareció en `C:\ProgramData\Recicladora\respaldos\`; el instalador
  documenta cómo restaurarlo.
- Reinstalar la versión siguiente: los datos no cambian y el asistente no aparece.

## Lo que está hecho / lo que falta

- **Hecho**: demo web con `pnpm dev`; repo GitHub privado; CI de typecheck/build del
  escritorio (Ubuntu).
- **Falta**: `apps/api`, `apps/desktop/src-tauri`, job Windows que genere el `.exe`, el script
  del instalador y el asistente de primera vez. Hasta entonces no existe un ejecutable para la
  otra PC.
