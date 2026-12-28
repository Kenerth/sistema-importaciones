# Módulo Frontend (escritorio y móvil)

> **Estado:** el escritorio existe como demo funcional (React 19 + Vite + TypeScript) con datos fijos en memoria; las reglas puras viven en el paquete compartido. El cliente móvil está especificado pero no implementado. El envoltorio de escritorio previsto (Tauri + almacenamiento local + sincronización) está planificado.

## Stack

- **Escritorio:** React `^19.3.1`, React DOM `^19.3.1`, TypeScript `^7.1.2` en modo estricto (`strict`, `noUnusedLocals`, `noFallthroughCasesInSwitch`), Vite `^8.4.6` con plugin React `^6.4.0`.
- **Reglas de dominio:** paquete interno compartido `@sistema/shared` sin React, con tipos, cálculos y formatos.
- **Envoltorio previsto:** Tauri 2 + SQLite local, con Rust solo para la impresora ESC/POS.
- **Móvil previsto:** Expo React Native + TypeScript + `expo-sqlite` + `expo-sharing`, Android primero.
- **Comandos reales:** `pnpm --filter @sistema/frontend dev` (Vite en `http://127.0.0.1:1420`, puerto estricto), `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Diseño

Fuente de tokens y brief de diseño aprobado.

### Design tokens (roles semánticos)

| Rol semántico | Variable real | Valor | Uso |
| --- | --- | --- | --- |
| `base` | `--paper` | `#f4f1e9` | Fondo general de la aplicación |
| `surface` | `--surface` | `#fffdf8` | Tarjetas, modales, hojas de factura |
| `surface-elevated` / `surface-alt` | `--surface-2` | `#f8f5ee` | Filas alternas, encabezados de tabla, campos |
| `border` | `--line` | `#d9d3c6` | Bordes suaves de tarjetas y tablas |
| `border-strong` | `--line-strong` | `#b3aa98` | Bordes de campos y separadores marcados |
| `text` | `--ink` | `#1e1b16` | Texto principal |
| `text-secondary` | `--ink-2` | `#4b463d` | Texto secundario |
| `text-muted` | `--ink-3` | `#6f685d` | Ayudas, etiquetas, placeholders |
| `accent` | `--primary` | `#1c5c3a` | Color de marca; botones primarios, estados activos |
| `accent-dark` | `--primary-oscuro` | `#164a2f` | Hover del primario, énfasis |
| `accent-ink` | `--primary-ink` | `#ffffff` | Texto sobre el acento |
| `accent-soft` | `--primary-soft` | `#e3f0e7` | Fondos de éxito/acento suave |
| `sidebar` | `--sidebar` | `#16382a` | Fondo de la barra lateral |
| `sidebar-text` | `--sidebar-ink` | `#e8efe9` | Texto e íconos de la barra lateral |
| `success` | `--positivo` | `#0c7a3d` | Montos positivos, saldo a favor, cantidad cargada |
| `error` | `--negativo` | `#a3231b` | Montos negativos, tara inválida, stock insuficiente |
| `error-soft` | `--danger-soft` | `#fbe9e7` | Fondo de errores y badges negativos |
| `warning` | `--warn` | `#8a5209` | Avisos, anillo de foco, precio cambiado |
| `warning-soft` | `--warn-soft` | `#fdf3e3` | Fondo de avisos y banner de corrección |

> El brief de diseño cita `--warn #b4690e` y `--ink-3 #7a7368`; los valores vigentes en los estilos son `#8a5209` y `#6f685d`.

### Tipografía

- **Font stack:** `system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`.
- **Escala:** base `18px` con line-height `1.4`; títulos de pantalla 30 px, títulos de sección 22 px, tablas 19–20 px, totales 26–34 px, etiquetas 15 px.
- **Números:** `font-variant-numeric: tabular-nums` en cifras, tablas y totales.
- Sin mayúsculas largas ni animaciones decorativas.

### Espaciado, radio y sombras

- **Radios:** `12px` (tarjetas y modales), `8px` (campos, botones).
- **Sombra:** sombra de dos capas rgba.
- **Layout:** sidebar fijo de 244 px; contenido con padding `28px 36px 120px` y ancho máximo ~1560 px.
- **Controles táctiles:** botones ≥ 56 px de alto, campos 52–56 px, texto de control 19–20 px.
- **Transiciones:** ≤ 120 ms y respeto a `prefers-reduced-motion`.
- **Foco:** anillo `3px solid` del color de aviso con offset 2 px.

### Componentes base

`Button` (variantes primario/secundario/fantasma/peligro, tamaños sm/md/lg, `block`), `Badge` (neutro/positivo/negativo/aviso/info), `Modal` (cierre por Escape y clic en overlay, ancho opcional), `PriceInput` (texto local + commit en centavos, normaliza al perder foco), `IntInput` (entero), `Icon` (17 íconos SVG inline), `useReloj` (reloj cada 30 s), `HojaFactura` (hoja imprimible con número o BORRADOR, ítems, total, línea de pago, firma y sello ANULADA).

### Iconografía

SVG inline de 20–24 px, conjunto de 17 íconos definido en el componente `Icon`.

### Modo oscuro

No existe ni está previsto: sin `prefers-color-scheme` en los estilos y explícitamente fuera de alcance.

## Arquitectura y carpetas

- **Capas del escritorio:**
  - **Shell de aplicación:** barra lateral con seis ítems de navegación, ruteo por hash, pestañas de compra y toasts.
  - **Pantallas:** una por flujo (Compra con pestañas, Vista previa, Facturas, Clientes, Inventario, Ventas, Reportes, CrisMetal).
  - **Componentes base:** botones, badges, modal, inputs numéricos y la hoja imprimible del comprobante.
  - **Estado:** contexto React con el estado en memoria y las acciones de negocio (agregar compra, agregar venta, anular, guardar precios, crear proveedor, entregar anticipo, agregar material, registrar inventario inicial); borradores de compra y pestañas persistidos en almacenamiento del navegador; capa de descargas CSV y de impresión del navegador.
  - **Datos semilla:** estado inicial en memoria con 13 materiales, 7 proveedores, 37 precios, 12 comprobantes, 7 movimientos de anticipo y contadores.
  - **Reglas de dominio:** paquete compartido con tipos, cálculos, formatos y pruebas.
- **Estado:** `StoreProvider` con `AppState` en memoria y acciones; `notify` muestra un toast de 6 s; `compra` arma el borrador y valida los faltantes; `anticipoAplicable` acota `min(anticipo, total, saldo)`.
- **Pestañas:** persistencia en almacenamiento local bajo dos claves de versión (empresa y sucursal); se guardan solo `id` y `draft`; al recargar se validan y se reinicia el estado transitorio.
- **Navegación:** rutas por hash `#compra`, `#facturas`, `#clientes`, `#inventario`, `#inventario/<materialId>`, `#ventas`, `#reportes`, `#crismetal`.
- **Estrategia de datos prevista:** almacenamiento local, escritura local + cola de salida, sincronización en segundo plano y rangos de número reservados.
- **Impresión y exportación:** la impresión agrega una clase temporal al cuerpo y llama a la impresión del navegador; la descarga arma un CSV con separador `;` y BOM; previsto PDF real y Excel real en el envoltorio de escritorio.

## Pantallas

### Compra (pestañas de compra)

- **Propósito:** armar la compra por material con pesadas y total.
- **Datos que muestra:** reloj y etiqueta "Borrador — el número se asigna al emitir"; proveedor y tipo de lista (Precios generales / Precios propios); franja de anticipo con Aplicado / En efectivo / Queda; tabla de materiales en orden de talonario con precio editable, cantidad, subtotal y marca ámbar de "precio cambiado en esta factura"; editor de pesadas `# | Peso | Tara | Neto`; pie fijo con `N materiales · N pesadas`, "Borrador guardado" y total o `Total C$ X − anticipo C$ Y → efectivo`.
- **Acciones del usuario:** elegir/crear proveedor, editar precio, expandir material, agregar/borrar pesadas, escribir tara manual (nunca prearmada), "Usar todo" anticipo, "Vista previa →" (deshabilitado si hay problemas), "+ Nueva compra", cerrar pestaña con confirmación "Cerrar y descartar".
- **Navegación:** ruta `#compra`; "Vista previa →" entra a Vista previa; "Corregir" desde Facturas abre una pestaña con ítems y `corrigeA`.
- **Estados:** carga con estado vacío de pesadas y mensajes "Todavía no hay ninguna pesada cargada", "Falta el precio de X", "Revisar tara"; vacío del listado; error de tara en rojo.

### Vista previa y emisión

- **Propósito:** mostrar la hoja réplica del comprobante y emitir.
- **Datos que muestra:** encabezado de empresa, título del documento, `N° 00009` o `BORRADOR`, fecha/hora, proveedor, tabla MATERIALES/LIBRAS/PRECIO/TOTAL, total, línea de pago y firma.
- **Acciones del usuario:** Volver a editar, Descargar PDF, Descargar Excel, Emitir e imprimir, Solo emitir; si hubo precio cambiado, modal con "Solo esta factura" o "Guardar como precio del proveedor"; tras emitir: Imprimir otra copia, Descargar Excel, Ver en Facturas, Cerrar pestaña.
- **Navegación:** desde Compra; "Ver en Facturas" va a `#facturas` con búsqueda precargada del número.
- **Estados:** borrador vs emitida con tarjeta de éxito, número asignado, resumen de pago y aviso de impresión simulada.

### Facturas

- **Propósito:** historial de compras de empresa y ventas, con búsqueda, reimpresión, anulación y corrección.
- **Datos que muestra:** tabla N.º, tipo, fecha, proveedor, total, estado (anulada atenuada y tachada); buscador por número/proveedor/material; panel de detalle con badges, fecha/hora, proveedor, "Corrige a"/"Reemplazada por", motivo y fecha de anulación, línea de pago, ítems y total.
- **Acciones del usuario:** seleccionar fila, Reimprimir/PDF (modal con hoja del comprobante), Descargar Excel (CSV `factura-…`/`venta-…`), Corregir (solo compras vigentes), Anular (modal con motivo obligatorio).
- **Navegación:** ruta `#facturas`; "Corregir" lleva a `#compra` con borrador vinculado; búsqueda por número desde otras pantallas.
- **Estados:** vacío con mensaje; anulada; sin botones de anular/corregir si ya está anulada o el motivo está vacío.

### Clientes

- **Propósito:** lista de clientes (sin la sucursal) y ficha con anticipos y precios.
- **Datos que muestra:** buscador; lista con tipo de precios y `· Anticipo C$`; ficha con nombre, títulos Lista general/Precios propios, teléfono/notas, bloque Anticipo con saldo ("pendiente de material"/"sin anticipo pendiente"), movimientos con fecha, tipo, monto y número de factura, tabla de precios con valor o "Sin precio", badge Propio/General y "actualizado".
- **Acciones del usuario:** elegir cliente, filtrar, "Nuevo cliente" (solo nombre, inicia con precios generales), "Dar anticipo" (monto + nota), "Cambiar precio" (valor nuevo + nota, con aviso de que las facturas ya emitidas no cambian).
- **Navegación:** ruta `#clientes`.
- **Estados:** lista vacía, búsqueda sin resultados, cliente sin precio ("Sin precio"), validación de monto.

### Inventario y estado de cuenta

- **Propósito:** stock por material, promedio ponderado y libro de movimientos.
- **Datos que muestra:** tabla resumen Material | En bodega | Movimientos; bloque de precio promedio por ventana (1d/1w/2w/3w/1m) con material, promedio/lb e invertido; estado de cuenta con nombre, stock grande + "≈ g en el libro" y filas tipo banco con referencia (`Factura 00007 · compra a…`, `Venta V-…`, `CrisMetal T-…`, `Inventario inicial`, `Anulación de la factura…`), fecha, monto con signo y color, saldo y motivo.
- **Acciones del usuario:** Agregar material (nombre, unidad lb/kg, precio general opcional), Inventario inicial (material, cantidad entera, nota opcional), Descargar PDF, Descargar imagen (simulada), cambiar ventana de promedio, ver estado de cuenta de un material.
- **Navegación:** `#inventario` y `#inventario/<materialId>`.
- **Estados:** materiales en cero atenuados; vacío de movimientos; ventana sin compras muestra "—".

### Ventas

- **Propósito:** registrar salidas de inventario cobradas.
- **Datos que muestra:** selector de material, cantidad, precio por unidad, total instantáneo, "En bodega: X lb", error rojo de stock insuficiente, tabla "Últimas ventas" con N.º `V-…`, fecha, materiales, total.
- **Acciones:** "Registrar venta" (deshabilitado si excede o falta dato).
- **Navegación:** ruta `#ventas`.
- **Estados:** sin stock suficiente bloquea; lista vacía con mensaje.

### Reportes

- **Propósito:** resumen por período y comparativos de precios.
- **Datos que muestra:** selector 1d/1w/2w/3w/1m y "O por mes" (mes deshabilita ventanas), título "Últimos X"/"Mes de…", KPIs (Dinero invertido, Materiales comprados lb, Ventas, Facturas del lapso), Material comprado, Inventario actual, ranking de proveedores, matriz de precios con filtro por material y estrella "★ Mejor" solo si el mejor es único, sección de precios de sucursal contra mejor precio de cliente.
- **Acciones:** cambiar período, mes y filtro de material.
- **Navegación:** ruta `#reportes`.
- **Estados:** período sin datos muestra totales en cero; promedio "—".

### CrisMetal (sucursal Tipitapa)

- **Propósito:** sub-acopio con cuenta corriente contra la empresa y sub-pestañas Compra / Facturas / Inventario.
- **Datos que muestra:** tira de cuenta con Anticipos entregados, Comprado por la sucursal y Saldo con etiqueta "A favor de la sucursal" / "Pendiente de material" / "Al día"; tabla colapsable de movimientos de cuenta con fechas y `T-…`; en Compra: proveedor fijo Tipitapa y pestañas propias; en Facturas: solo compras `T-`; en Inventario: tabla Comprado por la sucursal y estado de cuenta.
- **Acciones:** "Dar anticipo", cambiar sub-pestaña, abrir/cerrar movimientos de cuenta, ver estado de cuenta.
- **Navegación:** ítem separado al pie de la barra lateral, ruta `#crismetal`.
- **Estados:** saldo negativo en verde "a favor", positivo "pendiente de material", cero "al día".

### Pantallas móviles (especificadas, no implementadas)

Rol habilitado: solo `jefe` con email/contraseña.

- **Ingreso:** email/usuario + contraseña, error claro, cerrar sesión.
- **Clientes:** lista con búsqueda sin sucursal, precios y saldo de anticipo por fila, "＋ Nuevo cliente".
- **Ficha cliente:** nombre, teléfono, notas, anticipo (pendiente/a favor/al día), tabla de precios Propio/General con modal "Cambiar precio" y la misma advertencia.
- **Inventario:** stock y estado de cuenta.
- **Facturas:** búsqueda, resultados, detalle, Descargar PDF/Excel/Compartir.
- **Ver documento:** vista previa adaptada.

## Calidad

- **Typecheck:** `pnpm typecheck` (compartido + escritorio, `strict` y `noUnusedLocals`).
- **Pruebas:** Vitest en el paquete compartido: 18 pruebas en 7 grupos que cubren pesadas y totales, precio efectivo, anticipos, libro de inventario, promedio, reportes y formatos. No hay pruebas de componentes ni E2E aún.
- **Build:** `pnpm build` ejecuta `tsc --noEmit` y el build de Vite.
- **Integración continua:** GitHub Actions en push a `main` y pull requests: instalación con lockfile congelado, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- **Lint/formateo:** no hay configuración de ESLint/Prettier en el repositorio.
- **Accesibilidad:** foco visible de 3 px, `prefers-reduced-motion`, errores nunca solo por color (texto además de rojo), controles grandes ≥ 56 px y base 18 px.
- **Rendimiento objetivo:** no hay métrica documentada; el brief exige transiciones ≤ 120 ms y ausencia de animaciones decorativas.
- **Verificación visual:** 29 capturas aprobadas de la demo.
