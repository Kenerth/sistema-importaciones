# mobile-app — Fase 4 paso 13: app móvil del socio (Expo, rol `jefe`)

Rama `feat/mobile-app`. Crea `apps/mobile` (ya cubierto por el glob `apps/*` de
`pnpm-workspace.yaml`). Contrato: `specs/guia/07-movil.md`, `specs/guia/03-api-y-sincronizacion.md`
(permisos y sync), `specs/guia/09-pruebas-y-aceptacion.md`.

## Specs

S1. `specs/guia/07-movil.md:3-5`: «**Stack**: Expo (React Native) + TypeScript + `expo-sqlite` +
`expo-sharing`, contra la misma API (`/api/v1`). Android primero; iOS solo si se pide (requiere
Mac y cuenta de Apple). **Rol**: `jefe` (el socio). Usa su correo/contraseña.»

S2. «Puede: **Ver y cambiar precios** de los clientes (incluye el cliente común y lista de la
sucursal en modo lectura). **Agregar clientes** (nombre; arranca con precios generales). **Ver
inventario** (total por material y estado de cuenta de cada material). **Buscar facturas** por
número, proveedor o material; ver el detalle; **descargar PDF/Excel** y **compartir** (WhatsApp,
etc.). Ver el **saldo de anticipo** de cada cliente (solo lectura; no entrega anticipos).»

S3. «**No puede**: Compra ni venta, anulación/corrección, anticipos, inventario inicial ni alta
de materiales. El servidor rechaza estas acciones aunque la interfaz no las muestre (**403**).»

S4. Pantallas: «**Ingreso** (Correo/usuario y contraseña. Error claro si falla. Cerrar sesión.)»,
«**Clientes** (Lista con buscador (sin la sucursal). Cada fila: nombre, "Precios
propios/generales", saldo de anticipo si tiene. Botón **＋ Nuevo cliente**.)», «**Ficha de
cliente** (… tabla de precios por material con `Propio`/`General` y **Cambiar precio** (mismo
modal: precio actual → nuevo → guardar; aviso "las facturas ya emitidas no cambian"…))»,
«**Inventario** (Tabla de materiales con stock (lb/kg). Al tocar: estado de cuenta del material…)»,
«**Facturas** (Buscador por número/proveedor/material… Botones **Descargar PDF**, **Descargar
Excel**, **Compartir**.)», «**Ver documento** (Vista previa del comprobante (hoja) adaptada a
pantalla.)»

S5. «**Lecturas**: caché local (SQLite) con la última versión recibida de la API; si no hay red se
muestra lo cacheado con el aviso «sin conexión, datos de hace X».» y «**Escrituras** (cambiar
precio, agregar cliente): se encolan en el `outbox` y se envían al recuperar red (mismo protocolo
que el escritorio). Si falla (p. ej. precio inválido), aviso con el error.» y «Sincronización al
abrir la app y al volver a primer plano; botón «Actualizar».»

S6. «**Seguridad**: Token en almacenamiento seguro (`expo-secure-store`), refresh rotativo; logout
borra la caché local del usuario.» y «HTTPS obligatorio (Tailscale/VPS, ver 08).»

S7. Criterios de aceptación: «Ingresar con el usuario del socio y ver la lista de clientes con sus
precios y saldos.» «Cambiar el precio de Cobre No. 2 de Rosa Pérez de C$ 11.00 a C$ 11.50 desde el
celular; en la PC del mostrador aparece ese precio al elegir a Rosa Pérez (después de
sincronizar).» «Crear un cliente nuevo desde el celular (solo el nombre).» «Ver el inventario de
Cobre No. 2 (239 lb) y su estado de cuenta.» «Intentar (con una llamada manual a la API) crear una
compra con el token del socio → responde 403.»

## Tasks

- T1 — S1 — `9ccf109` — andamiaje de `apps/mobile` con Expo + TypeScript estricto (package.json propio, app.json, tsconfig, entry, estructura `src/`), integrado al workspace pnpm sin romper la instalación de los otros paquetes.
- T2 — S2/S3/S6 — `9ccf109` — cliente de API del móvil: ingreso con correo/contraseña contra `POST /api/v1/auth/login`, tokens en `expo-secure-store` con refresh, y sólo las lecturas/escrituras permitidas al rol `jefe` (proveedores, precios, inventario, facturas), con el sobre de error `{ code, message }`.
- T3 — S4 — `5ddfdf1` — pantallas: Ingreso, Clientes (con buscador y «＋ Nuevo cliente»), Ficha de cliente (saldo de anticipo y tabla de precios con `Propio`/`General` y modal **Cambiar precio** con el aviso «las facturas ya emitidas no cambian»), Inventario + estado de cuenta del material, Facturas + detalle, Ver documento.
- T4 — S5 — `5ddfdf1` — caché local con `expo-sqlite` (lecturas) + `outbox` para las escrituras del móvil, con sync al abrir / volver a primer plano, botón «Actualizar», aviso «sin conexión, datos de hace X» y aviso de error cuando una operación falla.
- T5 — S5 — `8ac07e3` — tests de la lógica no visual (cliente de API, cola de outbox, formateo de estados y avisos) con Vitest o el runner que elijas, más `pnpm typecheck` y `pnpm build` en verde en todo el monorepo.

## Log

L1 — Pedido del dueño (2026-12-28): «preguntame si es destructivo como borrar algo o reescribir
ramas o cambiar las reglas del negocio o la decisión de prioridad real entre 2 caminos, lo demás es
aceptado y vos dale con la app móvil».

Notas de arranque y límites conocidos de esta rebanada:
- **Descargar PDF/Excel y Compartir** quedan para una rebanada siguiente: la API todavía no expone
  `POST/GET /adjuntos` y el móvil no tiene generador de documentos; la pantalla de Facturas debe
  mostrar los botones con la acción pendiente claramente marcada (`TODO` con el motivo) o
  deshabilitados, sin simular la descarga.
- **La cuenta y facturas de la sucursal** es la pregunta abierta T10/P6 de `10-pendientes.md`:
  mostrar la lista de la sucursal en modo lectura y NO incluirla en Clientes/Facturas/matriz.
- La API ya rechaza con 403 al rol `jefe` en compras/ventas/ajustes/anticipos (cubierto por
  `api/test/permissions.test.ts`), así que el criterio «llamada manual → 403» ya está cubierto
  del lado servidor.
- Verificación en teléfono/emulador NO entra en esta rebanada: queda anotada como pendiente de
  la computadora (V-list en `specs/guia/10-pendientes.md`).
- No toques `api/**`, `packages/shared/**`, `frontend/**` ni el `package.json` de la raíz; sí podés
  tocar `pnpm-workspace.yaml`/`pnpm-lock.yaml` si el workspace lo necesita.

L2 — Implementación (2026-12-28): se creó `apps/mobile` (Expo + React Native + TypeScript estricto,
integrado al workspace pnpm) con cliente API del rol `jefe` (HTTPS fuera de localhost, tokens en
`expo-secure-store` con refresh rotativo, sobre `{ code, message }` y lista blanca de endpoints),
las pantallas de Ingreso, Clientes, Ficha de cliente, Inventario/estado de cuenta, Facturas/detalle
y Ver documento, caché local con `expo-sqlite` + `outbox` con sync al abrir, al volver a primer
plano y con «Actualizar», aviso «sin conexión, datos de hace X» y aviso de error de escritura.
Los botones Descargar PDF/Excel y Compartir quedan visibles pero deshabilitados con TODO hasta que
exista `/adjuntos`. Tests Vitest de lógica no visual (cliente API, outbox/sync, formateo y
selectores) en `apps/mobile/test/`. Queda pendiente la verificación manual en teléfono/emulador
(V6) y la descarga real de adjuntos (V7).

Commits: `9ccf109` (andamiaje + cliente API), `5ddfdf1` (pantallas + caché/outbox), `8ac07e3` (22 tests), `cd51437` (filtros en la raíz). Verificación: shared 39 + api 53 + frontend 28 + mobile 22 tests; typecheck y build en 0. Dependencias nuevas: expo, expo-secure-store, expo-sharing, expo-sqlite, react-native, @sistema/shared. Pendiente: verificación en teléfono/emulador y descarga real de PDF/Excel/Compartir (falta /adjuntos).
