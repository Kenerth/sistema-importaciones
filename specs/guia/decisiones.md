# Bitácora de decisiones y requisitos

Registro de todo lo hablado con el dueño del proyecto. Se agrega al final, nunca se reescribe
la historia: lo que se corrige, se agrega como corrección con fecha.

Estado: **diseño en curso, sin código**. Última actualización: 2026-12-27.

---

## 1. El negocio

- Empresa recicladora de metales no ferrosos en Nicaragua.
- **Compra** material a personas (proveedores locales) y **exporta** ese material. No vende
  localmente. El módulo de "ventas" existe solo para control de inventario e ingresos.
- Datos de la empresa que van en el comprobante (del talonario real):
  - Nombre: **Empresa Recicladora de Metales** — *Recicladora de Materiales No Ferrosos*
  - Dirección: Km. 9½ Carretera nueva a León, frente a entrada Residencial Satélite Asososca
    1c. arriba, Bodegas San Sebastián
  - Teléfonos: 7869-6894 / 8119-9237
- **Medidas: libras y kilos, mayormente libras.** El comprobante muestra la unidad tal como se
  ingresó: si se pesó en libras, dice libras; no se convierte para imprimir.
- Moneda: córdobas (NIO) — asumido, pendiente de confirmar.
- La persona que opera el mostrador es una persona mayor: la interfaz tiene que parecerse al
  papel que ya usa, con letra grande, pocos pasos y nada que se pueda tocar sin querer.

## 2. Stack decidido

- **Lenguaje**: TypeScript en todo. Rust solo para el módulo de impresión térmica ESC/POS
  dentro de Tauri. Nada de Electron, nada de Kotlin/WinForms.
- **Escritorio**: Tauri 2 + React + Vite. SQLite local vía `tauri-plugin-sql`.
- **Móvil**: Expo (React Native). Android primero; iOS solo si se pide (requiere Mac y cuenta paga).
- **Backend**: Node 22 + Fastify + Drizzle + PostgreSQL 16. JWT corto + refresh. Roles.
- **Monorepo** pnpm: `frontend`, `api`, `apps/mobile`, `packages/shared` (tipos zod y
  derivaciones compartidas entre dispositivos y servidor).
- **Archivos** (fotos, PDFs): object storage con adaptador — disco local en el servidor
  interno, S3-compatible en el VPS. Nunca BLOB dentro de PostgreSQL.
- **Offline-first en el escritorio**: el mostrador opera contra SQLite local y sincroniza en
  segundo plano. Si se corta internet, se sigue pesando, cobrando e imprimiendo.
- **Despliegue**: primero servidor interno en la LAN; luego VPS chico (~USD 5-7/mes) con
  Docker Compose (Postgres + API + MinIO + `pg_dump` diario). Es el mismo código: solo cambian
  variables de entorno. El móvil entra por túnel (Tailscale) en la etapa interna.
- **Impresora**: impresora térmica de voucher (ESC/POS), 80 mm recomendada. Impresión por el
  lado Rust enviando bytes ESC/POS al spooler de Windows, nunca desde el WebView. Adaptador
  por modelo; el modelo exacto no se conoce todavía.
- **PDF y Excel** se generan en el dispositivo, sin internet (pdfmake / ExcelJS).
- **Sincronización**: IDs UUIDv7 generados en el dispositivo, outbox local + cursor de cambios
  del servidor, idempotente por id. Numeración de comprobantes en rangos reservados por
  dispositivo. Dispositivos: `outbox` y `sync_cursor` locales, no viajan.

## 3. Reglas de negocio acordadas

1. **El comprobante es inmutable y copia el precio aplicado.** No referencia el precio por
   lookup: guarda el precio que se cobró/pagó en ese momento. Cambiar la lista de precios no
   modifica comprobantes anteriores.
2. **Los precios se versionan, nunca se editan.** Tabla `precio` append-only con
   `vigente_desde`: el precio aplicable es la fila más reciente con `vigente_desde` anterior al
   momento del comprobante. Si no hay precio específico del cliente, rige el general
   (`cliente_id` nulo = cliente común). Si no hay ningún precio, el sistema no permite emitir.
3. **El inventario no es un contador: es un libro.** `movimiento_inventario` con cantidad en
   gramos con signo; el stock es `SUM(cantidad_gramos)` por material. Nunca se borra un
   movimiento: se agrega el inverso. Sin contadores mutables no hay conflictos de sync.
4. **Peso y plata en enteros.** Peso normalizado en gramos, importes en centavos. Nunca float.
   Equivalencia exacta: **1 lb = 453.59237 g** (no 454: el 0,09 % en 20 toneladas son 20 kg).
5. **Redondeo del total al centavo, half-up**, calculado sobre la cantidad original en su
   unidad (`libras × precio/libra`).
6. **Cada línea guarda la cantidad original + unidad y una normalizada en gramos.** La
   original es para mostrar e imprimir; la normalizada es solo para el libro de inventario.
7. **Anular, nunca borrar.** Anulación = documento vinculado con motivo + movimientos inversos
   + auditoría.

## 4. Modelo de datos propuesto (v0, aún abierto)

Catálogo:
`sucursal`, `usuario` (rol, activo), `material` (código, nombre, categoría, unidad, activo),
`categoria_material`, `proveedor` (cliente: nombre, documento, teléfono, email, dirección,
observaciones, activo).

Precios:
`precio` (id, cliente_id — nulo = cliente común —, material_id, precio_centavos,
vigente_desde, creado_por, creado_en, motivo).

Documentos:
`comprobante` (id UUIDv7, tipo compra/venta, número, fecha_hora, cliente_id, usuario_id,
dispositivo_id, sucursal_id, estado vigente/anulado, total_centavos, observaciones),
`comprobante_item` (comprobante_id, material_id, nombre_material copia, cantidad + unidad,
cantidad_normalizada_g, pesos: bruto/tara/neto cuando aplique, precio_aplicado, subtotal),
`comprobante_pago` (medio: efectivo/transferencia, monto), `adjunto` (documento_id, tipo,
sha256, mime, clave_storage).

Inventario:
`movimiento_inventario` (fecha_hora, material_id, cantidad_gramos con signo, motivo
compra/venta/ajuste/anonulación/transformación/merma, documento_id, usuario_id, sucursal_id).

Infraestructura:
`dispositivo`, `secuencia_comprobante`, `auditoria` (append-only), `parametro`.

Local de cada dispositivo: `outbox`, `sync_cursor`.

## 5. Requisitos y peticiones del cliente

### 5.1 Comprobante / factura

- Campos: **nombre de la empresa, fecha y hora (si cabe), número de factura, teléfono y
  dirección**, nombre del proveedor, tabla de materiales con libras, precio y total, y total
  general. Firma del proveedor si entra.
- Debe poder **buscarse por número** (p. ej. si hubo un error, buscarla por su número).
- Poder **corregirla o anularla**; el cliente pidió "eliminarla o modificarla" — se propone
  anular con motivo + corregir generando un comprobante nuevo vinculado (ver punto 7 abierto).
- La factura se guarda en el historial al emitirla (y **solo** al emitir, no al abrir el
  formulario). Se puede **reimprimir** igual que el original.
- La factura grabada por cada compra **agrega el material al inventario**.
- Se guarda una **foto** del comprobante firmado (adjunto) además del PDF y Excel.
- **PDF y Excel descargables y enviables** desde el celular (share sheet → WhatsApp).

### 5.2 Materiales (del talonario real, en este orden)

1. Cobre No. 2
2. Cobre No. 1
3. Bronce
4. Lata
5. Radiador Latón
6. Condensador
7. Acero Inoxidable
8. Aluminio Mixto
9. Hierro
10. Alambre
11. Batería
12. Hule
13. Litografía
14. (fila libre en el talonario)

El catálogo arranca con estos nombres y se puede editar/agregar después.

### 5.3 Cómo se ingresa una compra (petición explícita)

- La persona quiere cargar los datos **como lo hace a mano en la libreta**: varias pesadas por
  material (peso — tara = neto), cada una con su tara, y el total del material es la suma de
  las pesadas.
- **No** una fila fija por material con una única pesada: botón "+" para agregar las pesadas
  que hagan falta.
- El precio de cada material se ve y se puede **editar arriba, debajo del nombre del
  material** (no en otra pestaña): así ajusta antes de cerrar y ve el total actualizarse.
- Total general visible siempre y **vista previa** de la factura al final, con **imprimir** y
  **descargar** (PDF/Excel).
- (Diseño propuesto en la conversación: ver sección 6.)

### 5.4 Clientes y precios

- Proveedores con **precios predefinidos por material** (lista individual).
- Existe un **cliente común** con precios predefinidos generales, también editables.
- **Botón "Cambiar precio"**: en el momento, el operador puede cambiar el precio de un
  material a un cliente (ej. cobre de C$10 a C$11) y el nuevo precio **queda como el precio de
  ese cliente** para las próximas facturas.
- Un **apartado para buscar un cliente, ver sus precios y cambiarlos**. Esa pantalla la usan
  también los usuarios del celular.
- **Crear cliente desde la factura**: si el cliente es importante, botón para agregarlo en el
  momento y que **los precios usados en esa factura queden guardados** en su lista.
- Se pueden **elegir entre muchos clientes** al hacer una factura, o el cliente común.

### 5.5 App móvil (rol jefe)

- **No puede comprar ni vender.** Solo:
  - ver y **cambiar precios** de los clientes,
  - ver precios de clientes,
  - ver **inventario**,
  - **buscar facturas** de un cliente,
  - descargar/compartir facturas en PDF o Excel.
- El permiso se aplica en el servidor, no solo se oculta en la interfaz.

### 5.6 Ventas (solo control)

- La venta solo requiere material y cantidad y precio (lo pone la persona); **no hay clientes
  compradores** porque el material se exporta.
- Al registrar la venta **se descuenta del inventario** y se registra el monto vendido.
- En el libro de compras se debe ver **cuánto se ha invertido** (monto total).
- **Ganancia por material / costo de lo vendido: queda para después.** Idea anotada: costo
  promedio por material; al vender, congelar el costo en el ítem de venta para poder calcular
  la ganancia del período sin recalcular hacia atrás. No se diseña ahora.

### 5.7 Módulos futuros (anotados, fuera del MVP)

- **Limpieza de material**: un trabajador retira una cantidad de material sucio, lo limpia y
  lo vuelve a ingresar pesado, declarando la basura retirada (merma). El valor debe dar
  prácticamente igual, con umbral de tolerancia. La **quema** es un caso aparte (la ceniza no
  se puede pesar). El libro de inventario ya lo soporta (consumo + generación + merma).
- **Exportación**: embarque/venta al exterior, probablemente en otra moneda.
- **Ganancia y costo** (ver 5.6).
- Reportes.

## 6. Diseño de la pantalla de compra (propuesta a confirmar)

Un solo formulario, sin pestañas ni asistentes, parecido al talonario:

1. **Encabezado**: proveedor (buscador grande; "Cliente común" por defecto), fecha y hora,
   número de factura.
2. **Tabla de materiales**: filas como en el talonario (material | libras | precio | total).
   - El **precio** editable va debajo del nombre del material (con botón "Cambiar precio" para
     actualizar la lista del cliente).
   - Al tocar un material, se despliegan sus **pesadas**: `peso` | `tara` | `= neto`, con
     botón "+" para agregar otra y "×" para quitar. La suma de las pesadas es la cantidad del
     material. La tara se precarga con el último valor usado para ese material.
   - La cantidad total del material se muestra en la fila (la fila resumen es la del
     talonario).
3. **Total general** grande y fijo abajo, y botón "Vista previa".
4. **Vista previa** (solo lectura): réplica de la factura → *Emitir e imprimir* / *Emitir* /
   *Descargar PDF* / *Descargar Excel*. **Emitir** es lo único que asigna número definitivo,
   descuenta/incrementa inventario y guarda en el historial.
5. La factura en edición se **guarda como borrador** automáticamente: si se cierra la app o se
   va la luz a mitad de carga, no se pierde el trabajo.

## 7. Preguntas abiertas

- [x] **Resuelto 2026-12-27** — Moneda: córdoba (NIO). Balanza sin decimales: las cantidades
      son enteras (ver sección 10).
- [x] **Resuelto 2026-12-27** — Numeración propia, formato del talonario (5 dígitos, desde
      00001).
- [x] **Resuelto 2026-12-27** — Semántica del precio editado dentro de la factura: tipear en el
      campo cambia **solo esa factura**; al emitir, si el precio de la factura difiere del de la
      lista del cliente, el sistema **pregunta** si quiere guardarlo como precio del cliente
      para las próximas (opción elegida: "preguntar al emitir"). El botón "Cambiar precio"
      (pantalla de cliente) actualiza la lista directo, sin preguntar.
- [x] **Resuelto 2026-12-27** — "Eliminar o modificar factura": se acepta **anular con motivo
      + comprobante de corrección vinculado**; nada se borra. El botón visible para la operadora
      se llama "Corregir" y hace las dos cosas por ella.
- [x] **Resuelto 2026-12-27** — Modelo de cliente: `proveedor` único (sin tipo). Solo el nombre
      es obligatorio; sin cédula, sin RUC, sin crédito.
- [x] **Resuelto 2026-12-27** — Datos de la empresa: logo y título editables (se cambian más
      adelante); sin RUC.
- [ ] Peticiones del cliente que falten por contar (el dueño dijo "hay otras peticiones pero
      por el momento avancemos con lo que te dije").

---

## 10. Respuestas ronda 2 (2026-12-27)

- **Moneda**: córdoba (NIO). Formato de importe con prefijo `C$` y dos decimales (como en la
  captura de estado de cuenta que mostró: `C$3,435.78`).
- **Balanza / pesos**: la balanza no marca decimales. **Los pesos son enteros**: 120 libras
  son 120. Igual en kilos. La normalización a gramos se redondea a gramo entero.
- **Numeración**: serie propia con el formato del talonario (5 dígitos: 00001 en adelante).
- **Factura**: logo y título editables (los actuales del talonario, se cambiarán luego). Sin RUC.
- **Caja y pagos**: siempre **efectivo**. A clientes grandes a veces se les paga por
  transferencia, pero se decidió que el sistema registre todo como efectivo: sin selector de
  medio de pago en la interfaz. El campo `medio` se conserva en el modelo para el futuro.
- **Usuarios y equipos**: una sola operadora, una sola PC. El **socio** usa el celular: ver y
  cambiar precios, agregar clientes, ver y descargar inventario y facturas. No compra ni vende.
- **Balanza**: la operadora escribe el peso a mano.
- **Clientes**: solo el nombre (nada de cédula, RUC ni datos de facturación). Sin crédito.
- **Inventario**: un solo total por material, sin ubicaciones. Se pide que la vista sea un
  **estado de cuenta** estilo banco (ver captura sondeada): cada fila un movimiento con fecha,
  **código de factura** en lugar del nombre de la transacción, cuánto sumó o restó al
  inventario, con saldo acumulado; verde para ingresos, rojo para egresos. Cada material se
  puede ver por separado, y además hay una vista del total de todos los materiales (ej.
  100 lb de cobre, 30 lb de aluminio) que se puede descargar en PDF o imagen.
- **Reportes** (para el socio):
  - material comprado y dinero invertido en ventanas de **1 día, 1 semana, 2 semanas y 1 mes**;
  - inventario actual de cada material;
  - cliente que más les vendió;
  - lista de precios de todos los clientes por material, filtrable para ver **quién tiene el
    mejor precio** en cada material.
- **Orden de trabajo**: primero el **diseño/frontend de la escritorio** con datos fijos para
  mostrárselo a la señora (que opine y se sienta cómoda); después el backend; después el móvil.

## 8. Referencias

- `specs/assets/referencias/orden-de-compra.jpg` — talonario "Orden de compra o requisa de materiales",
  N° 40178, 13 materiales preimpresos, columnas MATERIALES | LIBRAS | PRECIO | TOTAL.
- `specs/assets/referencias/libreta-pesadas.jpg` — libreta manuscrita: varias pesadas por material,
  con tara restada (-6 lb), y desglose de batería (sólido, sin ácido, aceite).

---

## 9. Bitácora de la conversación

### 2026-12-27

- Creada la carpeta del proyecto en `~/Descargas/sistema_importaciones` con esta bitácora y las
  fotos de referencia.
- Resueltas dos reglas del flujo de factura: corrección por anulación + comprobante vinculado
  (alternativa "preguntar al emitir" para el precio tipeado a mano).
- Aprobado el diseño de la pantalla de compra (sección 6): un solo formulario tipo talonario,
  precio en la fila del material, pesadas desplegables en la misma fila, borrador autoguardado
  y emisión recién en la vista previa.
- Aprobado el módulo de ventas como control de inventario e ingresos; la ganancia queda para
  después (costo congelado en el ítem de venta al momento de vender).
- Falta que el dueño cuente las peticiones que quedaron pendientes del cliente final.

### 2026-12-27 — demo visual de escritorio terminada

- Implementada en `frontend` (React + Vite + TypeScript) con datos fijos en memoria; el
  borrador de compra se autoguarda en `localStorage`.
- Cómo correrla: `pnpm --filter @sistema/frontend dev` (o `cd frontend && pnpm dev`) y abrir
  `http://127.0.0.1:1420`. Pantalla pensada para 1920 × 1080, usable en 1366 × 768.
- Atajos por hash para mostrar una sección directo: `#compra`, `#facturas`, `#clientes`,
  `#inventario`, `#inventario/m-cobre2`, `#ventas`, `#reportes`.
- Capturas de referencia en `specs/assets/capturas/` (01 a 13).
- Verificado: `pnpm typecheck`, `pnpm build` y recorridos con Chromium headless (cargar pesadas
  y ver neto, cambiar precio en la factura y preguntar al emitir, emitir la factura 00009,
  corregir y anular, venta con stock insuficiente, estado de cuenta del material, reportes).
- Decisiones de diseño ya tomadas para la pantalla: precio debajo del nombre del material, panel
  de pesadas desplegable en la misma fila, barra de total fija abajo, hoja réplica del talonario
  en la vista previa, detalle de factura en panel lateral, inventario estilo estado de cuenta
  bancario, reportes con lapso de 1 día / 1 semana / 2 semanas / 1 mes y matriz de precios.
- Próximo paso: mostrarle la demo a la señora y al socio, anotar cambios, y después conectar el
  backend (PostgreSQL + SQLite local) y Tauri con la impresora.

### 2026-12-27 — cambios pedidos después de la primera revisión

- **Tara manual**: cada pesada nueva arranca con la tara vacía; ya no se precarga la de la
  pesada anterior (la tara no siempre es la misma). Se quitó también la precarga de la
  primera pesada.
- **Anticipos**: libro `anticipo` con movimientos `entrega` y `aplicacion` (con factura).
  Clientes: saldo pendiente de material, botón "Dar anticipo" (monto + nota), movimientos y
  saldo visible en la lista de proveedores. Compra: si el proveedor tiene anticipo, se muestra
  entre el proveedor y los materiales, con "Pagar con anticipo (C$)", "Usar todo", y el
  resumen Aplicado / En efectivo / Queda de anticipo; la barra de total y la factura imprimen
  el pago mixto. Lo que no se consume queda como saldo pendiente.
- **Pestañas de compras**: varias compras abiertas a la vez como pestañas de navegador, con
  "＋ Nueva compra" y "×" para cerrar (confirma si hay pesadas sin emitir). Cada pestaña guarda
  su borrador. Después de emitir, "Cerrar pestaña" en la confirmación.
- **Reimpresión**: tras emitir, botón "Imprimir otra copia"; en Facturas sigue "Reimprimir / PDF".
- Límite conocido de la demo: anular una factura no revierte el anticipo aplicado; en el
  backend tiene que registrar el movimiento inverso.
- Capturas nuevas: `specs/assets/capturas/14` a `19`.

### 2026-12-27 — inventario, reportes y sucursal CrisMetal

**Inventario**
- Botón **Agregar material**: nombre, unidad (lb/kg) y precio general opcional; el material
  nuevo aparece en todos lados (compras, clientes, promedios, matriz).
- Botón **Inventario inicial**: material + cantidad (+ nota opcional) para lo que ya está en
  bodega y no entra como compra; queda como movimiento `inicial` («Inventario inicial») en el
  libro, no cuenta como compra ni entra al precio promedio.
- **Precio promedio de compra** por material, con lapso 1 día / 1 semana / 2 semanas / 3 semanas
  / 1 mes: promedio ponderado por libras de lo pagado en compras vigentes de la empresa;
  excluye la sucursal CrisMetal y las facturas anuladas.

**Reportes**
- Lapsos: 1 día, 1 semana, 2 semanas, **3 semanas**, 1 mes; y selector **por mes** (todos los
  meses con datos, del más nuevo al más viejo) que filtran todo el reporte.
- La matriz de precios por cliente **no incluye** a la sucursal; hay un apartado
  **Precios de la sucursal (CrisMetal · Tipitapa)** con el precio de la sucursal y el mejor
  precio de cliente para comparar.
- Al final, tarjeta y botón **CrisMetal** que abre la sección de la sucursal.
- Las compras de la sucursal **sí suman** al dinero invertido, materiales comprados, facturas
  y ranking de proveedores (aparece como «Tipitapa»); solo quedan fuera de la matriz de
  precios y del precio promedio.

**CrisMetal (sucursal · Tipitapa)**
- Sub-acopio de la empresa. Sub-pestañas: **Compra**, **Facturas**, **Inventario**; botón
  «Volver a Reportes». Proveedor fijo **Tipitapa** (no aparece en Clientes ni en la lista de
  proveedores de la empresa). Serie de numeración propia **T-00001**.
- Lista de precios propia de la sucursal (no hereda la general; se edita en la factura con la
  misma pregunta al emitir).
- Lo que compra la sucursal **suma al inventario de la empresa** (un solo libro; en el estado
  de cuenta aparece como «CrisMetal T-00001 · compra a Tipitapa»). Su pestaña Inventario es
  el control propio de la sucursal.
- **Cuenta de la sucursal**: anticipos entregados, total comprado y saldo. Saldo = anticipos
  entregados − total de compras vigentes de la sucursal (respuesta del dueño). Si queda a
  favor de la sucursal se muestra en verde («la empresa le debe a la sucursal»); si queda
  pendiente de material, al revés. Cada compra emitida se aplica entera a la cuenta
  (movimiento `aplicacion`); «Dar anticipo» registra una `entrega`. Anular una factura
  devuelve a la cuenta lo aplicado con un movimiento `reverso` (esto también arregla el
  pendiente que había quedado con los anticipos de clientes).
- La «ganancia» de la sucursal se ve como el saldo **a favor de la sucursal** acumulado (lo
  comprado menos lo entregado), según la respuesta del dueño a la pregunta de ganancia.
- Estado de ejemplo: anticipos C$ 6,000.00; compras T-00001 (C$ 3,560.00) y T-00002
  (C$ 2,560.00); saldo a favor de la sucursal C$ 120.00.

Capturas nuevas: `specs/assets/capturas/20` a `27`.

### 2026-12-27 — CrisMetal pasa al menú lateral

- El botón de CrisMetal ya **no** está dentro de Reportes: es un ítem propio al final de la
  barra lateral, debajo de Reportes (separado con una línea). Abre la sección de la sucursal
  con sus sub-pestañas Compra / Facturas / Inventario y queda marcado como activo.
- Se quitó la tarjeta "Abrir CrisMetal" de Reportes y el botón "Volver a Reportes".

### 2026-12-27 — repositorio en GitHub y especificaciones

- Repo privado creado: `github.com/Kenerth/sistema-importaciones`, ramas `main` y
  `feature/escritorio-demo` publicadas; trabajo de specs en la rama `docs/specs`.
- Specs en `specs/guia/` (01 a 10 + README): negocio y reglas, modelo de datos, API y
  sincronización, escritorio, sucursal CrisMetal, impresión y documentos, móvil, instalador y
  despliegue, pruebas y aceptación, pendientes.
- Confirmado con el dueño: el servidor vive en la PC del mostrador con la app; el instalador
  corre el asistente de configuración **una sola vez** y los datos quedan guardados en disco
  (sobreviven apagones y reinicios).
- El instalador `.exe` para la otra PC queda en la spec 08: se genera en GitHub Actions
  (`windows-latest`) cuando existan `api` y `frontend/src-tauri`; no se puede
  construir desde esta máquina Linux.
- CI agregada (`.github/workflows/ci.yml`): typecheck y build del escritorio en cada push/PR.

### 2026-12-28 — impresora térmica y datos de la empresa (respuestas del dueño)

- **P1 respondida**: la impresora es una **3nStar RPT004**, rollo térmico de 80 mm, USB + red
  LAN, cortador automático, 230 mm/s. Queda por confirmar con el vendedor que hable ESC/POS
  (el listado no lo especifica). El módulo Rust de impresión se diseñó con ancho 80 mm y
  conexión USB como principal, LAN como alternativa.
- **P2 postergada**: datos definitivos de la empresa (logo, título del documento) quedan para
  el final del proyecto, cuando el dueño los pueda confirmar. Mientras tanto siguen los del
  talonario y logo/título editables.

### 2026-12-28 — el sistema queda solo local, con respaldos programados

- **Sin acceso remoto por ahora**: la API y el escritorio viven en la PC del mostrador; no se
  publica nada a internet (ni Tailscale, ni VPS, ni túnel). El acceso desde el teléfono y la app
  móvil (`apps/mobile`, ya escrita y con tests) quedan para el futuro, y el código hecho se
  conserva como base.
- **Respaldos**: tarea programada que corre a horas fijas y deja el respaldo en el disco local de
  la computadora (spec 08: `pg_dump` a `C:\ProgramData\Recicladora\respaldos\`, retención de
  30 días), **más** una copia del archivo SQLite del escritorio. Se recomienda copiar además a un
  disco externo o USB y probar una restauración; el respaldo en el mismo disco no protege de una
  falla del disco.

### 2026-12-28 — cómo queda la instalación local (cuatro respuestas del dueño)

- **Computadoras**: una sola ahora (el mostrador); más adelante podrían ser más, y para eso queda
  el servidor (`api/` + PostgreSQL) y el móvil como camino futuro.
- **Dónde viven los datos y los respaldos**: **dentro del perfil de la app**
  (`%APPDATA%\com.recicladora.mostrador\` y su subcarpeta `respaldos`). No se elige ruta al
  instalar porque el programa se instalará en otra computadora con rutas desconocidas.
- **Cuándo se respalda**: **las dos cosas** — al abrir la app si pasaron ≥ 24 h (implementado) y
  una tarea programada de Windows a hora fija (p. ej. 20:00) que registra el instalador.
- **Copia externa**: **solo carpeta local**; no hay copia automática a disco externo ni nube. El
  dueño copia la carpeta de respaldos a un USB cuando quiera.

### 2026-12-28 — etiqueta de firma del ticket y margen inferior

- El ticket impreso **se lo lleva el proveedor**; la copia de la empresa queda en el sistema. La
  línea de firma pasa de «Firma del proveedor» a **«Firma del comprador»** (la empresa que recibe
  el material y paga), que es la que le sirve al proveedor como constancia.
- El avance antes del corte baja de 6 a **5 líneas**: deja unas dos líneas libres debajo de la
  firma (margen para escribir) sin desperdiciar tanto papel. El espacio de arriba (~15–20 mm) es
  la distancia física entre cabezal y cuchilla de la RPT004 y no se controla desde el programa.
- Teléfonos de la empresa en el ticket: queda solo **7869-6894** (el segundo número, 8119-9237, está deshabilitado).

### 2026-12-28 — logo de la empresa en la factura

- El dueño eligió entre dos ideas el **símbolo de reciclaje de tres flechas sin aro** como logo
  de la empresa.
- Va en el **ticket térmico** arriba a la izquierda, con el nombre de la empresa centrado a su
  derecha (72 × 72 puntos = 9 mm a 203 dpi), y el **mismo logo en la hoja visible** (reemplaza el
  ícono genérico) y en el **PDF** descargado.
- Con eso, **P2** queda abierto solo para el título del documento y los datos definitivos de la
  empresa.

### 2026-12-29 — barra lateral fija, impresora por red directa y PDF en la vista previa

- **Barra lateral**: la de la izquierda queda **siempre visible por defecto** y se oculta con un
  botón de flecha (donde el menú móvil tiene la X); el menú de tres barras queda solo para menos
  de 768 px. En la PC Windows el ancho CSS caía por debajo de 1024 px por la escala de pantalla y
  por eso aparecía el menú desplegable.
- **Ítem activo del menú**: se ve (antes quedaba un hueco) porque el estilo usaba `color-mix()`,
  que ese WebView2 no aplica; pasa a colores planos como la barra de escritorio.
- **Impresora**: la 3nStar RPT004 va por **cable de red directo** (USB no detectado): impresora
  `192.168.123.100` puerto `9100`, PC `192.168.123.10/24` sin gateway ni DNS, DHCP de la
  impresora desactivado. En Windows, si `impresora_ip` está vacío la app manda al spooler de la
  impresora predeterminada (Microsoft Print to PDF → PDF en Documentos con aviso de éxito).
- **Configuración en la app**: pantalla **«Impresora»** en el pie de la barra lateral (IP, puerto,
  ancho, copias, nombre en Windows) con **«Probar impresión»**; el aviso de éxito dice el camino
  usado (red o spooler) y el destino.
- **PDF**: la vista previa también ofrece **«Descargar PDF»** después de emitir.

### 2026-12-29 — pesos con un decimal (media libra al destarar)

- **Peso y tara admiten hasta un decimal** (`0.5`), porque al destarar a veces se destara media
  libra; dos decimales o valores negativos se rechazan en la validación compartida, en los
  campos del escritorio, en SQLite y en PostgreSQL. Reemplaza la regla anterior de pesos enteros.
- `neto = peso − tara` y las cantidades se redondean a un decimal; el subtotal sigue
  redondeando *half-up* al centavo (p. ej. `1.5 lb × C$ 11.01 = C$ 16.52`).
- Las bases existentes se migran solas: SQLite reconstruye `comprobante_item` al abrir la app
  (migración idempotente) y la API tiene su migración Drizzle; los comprobantes viejos no
  cambian.
- Publicado como versión **1.4.0**.

### 2026-12-31 — anticipos editables, préstamos de clientes, venta multi-artículo y exportaciones (1.5.0)

- **Anticipos**: las entregas cargadas a mano se pueden **editar** (monto y nota) y **borrar**;
  borrar elimina el movimiento y el saldo se recalcula. Las aplicaciones hechas desde una
  factura no se editan ni borran: se corrigen anulando la factura.
- **Préstamo de clientes** (aparte del anticipo): es dinero que **la empresa le presta al
  cliente**; cada préstamo suma deuda. Cada factura del cliente tiene **Abonar a préstamo**, que
  baja la deuda como mucho hasta el efectivo pendiente de esa factura (`total − anticipo
  aplicado − ya abonado`) y la deuda actual. Anular la factura devuelve lo abonado con un
  movimiento `reverso`. Los préstamos cargados a mano se editan o borran igual que el anticipo;
  los abonos de factura no.
- **Editar cliente**: nombre, teléfono y notas de un cliente se pueden corregir; sus precios y
  facturas emitidas no cambian.
- **Ventas**: se cargan varios artículos en un borrador y se emite una sola factura de venta;
  al emitir se puede imprimir (ticket térmico) o descargar PDF/Excel para enviarla.
- **Ficha de cliente en PDF/Excel**: con tildes se elige qué incluir — solo precios, precios y
  anticipos, o todo (precios, anticipos y préstamos) — y se descarga del cliente seleccionado.
- **Barra lateral**: el botón de CrisMetal queda arriba de Respaldo local e Impresora.
- La app sigue **local**: `movimiento_prestamo` y los cambios de esquema se aplican en SQLite;
  el espejo en la API queda pendiente hasta habilitar la sincronización remota.
- Versión **1.5.0**.
