# 08 — Instalador y despliegue

El dueño decidió (2026-12-28): **el sistema queda solo local por ahora**. La PC del mostrador
instala **únicamente la app de escritorio con SQLite embebido**; no se instala PostgreSQL, ni
API, ni servicios de Windows, ni asistente de servicios. El código del servidor (`api/`) y del
móvil (`apps/mobile/`) se conserva en el repo como camino futuro, sin instalarse.

> **Estado**: el empaquetado NSIS está configurado en `frontend/src-tauri` y el job
> `windows-installer` de GitHub Actions (`windows-latest`) arma el `.exe`; en esta máquina Linux
> no se puede compilar el instalador. La app ya funciona con SQLite local (esquema, seeds,
> sincronización opcional y respaldo local). Falta la prueba manual en una PC Windows limpia.

## Destino A — PC del mostrador (Windows 10/11 x64), modo local

Una sola PC (la de la señora) corre **solo la app de escritorio**. Los datos viven en un archivo
SQLite embebido en la carpeta de datos de la app (`%APPDATA%\com.recicladora.mostrador\`,
archivo `recicladora.db`). La app funciona sin internet y sin servidor.

### Qué instala el instalador (`SistemaRecicladora-Setup-x.y.z.exe`)

1. **Aplicación de escritorio** (Tauri NSIS): acceso directo en el escritorio y en el menú de
   inicio; arranca sola al iniciar sesión (acceso directo en la carpeta Inicio). El instalador
   registra los accesos directos y el arranque automático en su hook NSIS.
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
     programada de Windows que corre `recicladora.exe --backup` todos los días a las 20:00, que
     registra el instalador NSIS y borra al desinstalar. El modo `--backup` corre sin ventana,
     usa `VACUUM INTO`, conserva 30 días los respaldos y nunca pisa el archivo del día.
5. **Respaldar ahora** en la barra lateral: muestra la fecha del último respaldo y permite
   lanzar un respaldo manual en cualquier momento. En el navegador (desarrollo) los respaldos no
   están disponibles y la app lo aclara; solo funcionan en la app de escritorio.
6. **Sincronización apagada por defecto**: si `VITE_API_URL` no está definido, la app no intenta
   conectarse a `127.0.0.1:3000` ni muestra avisos de error de red. Si más adelante se configura
   un servidor, el cliente de sincronización funciona como antes.

### Impresora térmica: red directa PC ↔ impresora

La **3nStar RPT004** del mostrador va por **cable de red directo** a la PC (el cable USB de datos
no se detectó en la PC de pruebas) con IP fija: el autotest de la impresora informa
`192.168.123.100`, máscara `255.255.255.0`, gateway `192.168.123.1` y **DHCP desactivado**.

1. **Adaptador Ethernet de la PC (Windows)**: IP manual `192.168.123.10`, máscara
   `255.255.255.0`, **gateway vacío y DNS vacío**; el cable va de la PC al puerto de red de la
   impresora (sin router). El WiFi puede seguir conectado: la ruta a `192.168.123.0/24` sale por
   el cable.
2. **Comprobación**: `ping 192.168.123.100` responde y
   `Test-NetConnection 192.168.123.100 -Port 9100` da `TcpTestSucceeded : True`.
3. **En la app**: botón **«Impresora»** en el pie de la barra lateral → IP `192.168.123.100`,
   puerto `9100`, ancho `80`, copias `1`; botón **«Probar impresión»**. La app manda los bytes
   ESC/POS por TCP al puerto 9100.

- **Si `impresora_ip` queda vacío**, la app usa el **spooler de Windows** con la impresora
  predeterminada. En Windows 11 esa predeterminada suele ser **Microsoft Print to PDF**: el
  trabajo se guarda como PDF en `Documentos` y el spooler lo acepta como éxito, así que la app
  avisa «enviado» sin que salga papel.
- El aviso de éxito de la app dice por qué camino salió (red o spooler) y con qué destino.

#### Cola TCP/IP de Windows (cuando no se puede cargar la IP en la app)

Es la misma ruta de red (bytes ESC/POS crudos a `192.168.123.100:9100`) pero configurada en
Windows, sin tocar `parametro`: la app manda el trabajo con tipo de dato **RAW** a la impresora
predeterminada y el controlador no interpreta el ESC/POS. Probado en la PC del mostrador
(Windows 11, 2026-12-30) porque la pantalla «Impresora» de la app 1.3.0 no era alcanzable
(pendiente V11 en `10-pendientes.md`).

1. Configuración → **Bluetooth y dispositivos** → **Impresoras y escáneres** → **Agregar
   dispositivo** → esperar y elegir **«La impresora que quiero no está en la lista»** (en algunas
   builds: **Agregar manualmente**).
2. En «Buscar una impresora por medio de otras opciones» elegir **«Agregar una impresora con una
   dirección IP o un nombre de host»** → Siguiente. (No sirve la opción marcada por defecto,
   «Mi impresora es un poco antigua».)
3. Tipo de dispositivo: **Dispositivo TCP/IP**. Nombre de host o dirección IP:
   `192.168.123.100`. Nombre de puerto: se puede dejar igual a la IP (es solo una etiqueta
   interna de Windows). **Desmarcar** «Consultar la impresora y seleccionar automáticamente el
   controlador de impresora que se debe usar» → Siguiente.
4. Sale **«Se requiere información adicional acerca de puertos — El dispositivo no se encuentra
   en la red»**: es normal, la RPT004 no responde SNMP ni WSD. Marcar **Personalizado** →
   **Configuración…** → Protocolo **Raw**, número de puerto **9100**, **desmarcar «SNMP Status
   habilitado»** (si queda marcado, Windows espera una respuesta SNMP que la impresora no da) →
   Aceptar → Siguiente.
5. Controlador: fabricante **Generic** → **Generic / Text Only** → Siguiente.
6. Nombre: `3nStar RPT004` → Siguiente → Finalizar, y marcar **«Establecer como impresora
   predeterminada»** (o después: Impresoras y escáneres → clic en la impresora → Establecer como
   predeterminada).
7. En la app, volver a **Imprimir**: el aviso tiene que decir «(nombre: 3nStar RPT004)» y salir
   el papel. La app lee la predeterminada en el momento de imprimir, así que no hace falta
   reiniciarla.

Requisitos: impresora encendida con papel, cable de red PC ↔ impresora y PC en
`192.168.123.10/24` (paso 2 de acá arriba).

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
**GitHub Actions** con `windows-latest` (o en una PC Windows). El job `windows-installer` de
`.github/workflows/ci.yml` instala pnpm, Node 22 y Rust, corre `pnpm install --frozen-lockfile`
y `pnpm --filter @sistema/frontend exec tauri build` (bundle NSIS), renombra el resultado a
`SistemaRecicladora-Setup-x.y.z.exe`, lo sube como artefacto `windows-installer` y lo publica
como release cuando se empuja un tag `v*`.

El archivo `frontend/src-tauri/installer-hooks.nsh` (`installerHooks` en `tauri.conf.json`) es el
que crea los accesos directos, el arranque al iniciar sesión y la tarea programada diaria de las
20:00; al desinstalar borra la tarea y los accesos directos sin tocar `%APPDATA%`.

Pasos equivalentes en una PC Windows (para probar en local):

1. `pnpm install --frozen-lockfile`.
2. `pnpm --filter @sistema/frontend exec tauri build` (build web + `cargo build` + instalador
   NSIS de la app sola; requiere WebView2 en Windows 10 — el instalador lo verifica).
3. El `.exe` queda en `frontend/src-tauri/target/release/bundle/nsis/`; se copia/renombra como
   `SistemaRecicladora-Setup-x.y.z.exe`. No incluye API, Node portable ni PostgreSQL.
4. Firma de código: opcional (evita avisos de SmartScreen cuando haya certificado).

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
  botón «Respaldar ahora» y fecha del último respaldo, con tests de Vitest; modo sin ventana
  `recicladora.exe --backup` con tests de Rust; empaquetado Tauri NSIS activado con los íconos
  existentes; hook NSIS con accesos directos de escritorio/menú de inicio, arranque al iniciar
  sesión y tarea programada diaria de las 20:00 que se borra al desinstalar; job de CI
  `windows-installer` que arma y sube el `.exe` y lo publica como release con tags `v*`; repo
  GitHub privado; CI de typecheck/build del escritorio (Ubuntu).
- **Falta**: la prueba manual de instalación, respaldo programado y restauración en una PC
  Windows limpia (criterios de aceptación de arriba, V10 en `10-pendientes.md`). Hasta que ese
  job corra en Windows no hay un `.exe` verificado para la otra PC; en Linux solo se verifica
  `cargo check`/tests de Rust, typecheck, tests y build del frontend.
