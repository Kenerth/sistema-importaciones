# 07 — App móvil (el socio)

**Stack**: Expo (React Native) + TypeScript + `expo-sqlite` + `expo-sharing`, contra la misma
API (`/api/v1`). Android primero; iOS solo si se pide (requiere Mac y cuenta de Apple).
**Rol**: `jefe` (el socio). Usa su correo/contraseña.

## Qué puede hacer (y qué no)

Puede:
- **Ver y cambiar precios** de los clientes (incluye el cliente común y lista de la sucursal
  en modo lectura).
- **Agregar clientes** (nombre; arranca con precios generales).
- **Ver inventario** (total por material y estado de cuenta de cada material).
- **Buscar facturas** por número, proveedor o material; ver el detalle; **descargar PDF/Excel**
  y **compartir** (WhatsApp, etc.).
- Ver el **saldo de anticipo** de cada cliente (solo lectura; no entrega anticipos).

**No puede**:
- Compra ni venta, anulación/corrección, anticipos, inventario inicial ni alta de materiales.
- El servidor rechaza estas acciones aunque la interfaz no las muestre (**403**).

## Pantallas

| Pantalla | Contenido |
| --- | --- |
| **Ingreso** | Correo/usuario y contraseña. Error claro si falla. Cerrar sesión. |
| **Clientes** | Lista con buscador (sin la sucursal). Cada fila: nombre, "Precios propios/generales", saldo de anticipo si tiene. Botón **＋ Nuevo cliente**. |
| **Ficha de cliente** | Nombre, teléfono/notas, **saldo de anticipo** (pendiente de material / a favor / al día) y tabla de precios por material con `Propio`/`General` y **Cambiar precio** (mismo modal: precio actual → nuevo → guardar; aviso "las facturas ya emitidas no cambian", igual que en escritorio). |
| **Inventario** | Tabla de materiales con stock (lb/kg). Al tocar: estado de cuenta del material (filas con referencia y saldo, igual que escritorio). |
| **Facturas** | Buscador por número/proveedor/material. Resultados con número, tipo, fecha, proveedor, total, estado. Detalle con renglones y total. Botones **Descargar PDF**, **Descargar Excel**, **Compartir**. |
| **Ver documento** | Vista previa del comprobante (hoja) adaptada a pantalla. |

## Datos y sin conexión

- **Lecturas**: caché local (SQLite) con la última versión recibida de la API; si no hay red
  se muestra lo cacheado con el aviso «sin conexión, datos de hace X».
- **Escrituras** (cambiar precio, agregar cliente): se encolan en el `outbox` y se envían al
  recuperar red (mismo protocolo que el escritorio). Si falla (p. ej. precio inválido), aviso
  con el error.
- Sincronización al abrir la app y al volver a primer plano; botón «Actualizar».
- Descargas (PDF/Excel): `GET /adjuntos`/generación en servidor o en el móvil; se guarda en
  el almacenamiento de la app y se comparte con `expo-sharing`.

## Seguridad

- Token en almacenamiento seguro (`expo-secure-store`), refresh rotativo; logout borra la
  caché local del usuario.
- HTTPS obligatorio (Tailscale/VPS, ver 08).

## Criterios de aceptación

- Ingresar con el usuario del socio y ver la lista de clientes con sus precios y saldos.
- Cambiar el precio de Cobre No. 2 de Rosa Pérez de C$ 11.00 a C$ 11.50 desde el celular; en
  la PC del mostrador aparece ese precio al elegir a Rosa Pérez (después de sincronizar).
- Crear un cliente nuevo desde el celular (solo el nombre).
- Ver el inventario de Cobre No. 2 (239 lb) y su estado de cuenta.
- Buscar la factura 00007 y compartir su PDF por WhatsApp.
- Intentar (con una llamada manual a la API) crear una compra con el token del socio →
  responde 403.
- Con la app cerrada y sin red, abrirla y ver datos cacheados; al volver la red, se actualiza.

## Lo que está hecho en la demo

**Nada todavía** (la app móvil se hace después del backend). El diseño de referencia es el
del escritorio (`04-escritorio.md`), adaptado a una columna y gestos táctiles.

## Lo que falta

- Proyecto `apps/mobile` con Expo; pantallas de arriba.
- Verificación en qué pantallas del móvil debe verse también la **cuenta de la sucursal**
  (hoy: leer inventario; ¿también facturas de CrisMetal y su saldo? → `10-pendientes.md`).
- Compilación Android (EAS o local) y reparto del APK.
