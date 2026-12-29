# Brief de interfaz — app de escritorio (demo con datos fijos)

Este es el diseño aprobado en conversación con el dueño para la demo. Es la fuente para las
pantallas de `frontend`. Reglas de negocio y requisitos: `specs/guia/decisiones.md` y
`odd/tasks/escritorio-demo.md`.

## 1. Quién la usa y qué necesita

- La operadora es una **persona mayor**, en una PC de mostrador de **1920 × 1080** (debe
  funcionar también en 1366 × 768). No usa atajos, no usa el teclado más que para escribir
  números y nombres.
- Necesita reconocer la pantalla como **el talonario que ya usa**: mismo orden de materiales,
  misma tabla, mismos nombres.
- **Sin login.** La app abre directo en la pantalla de Compra.
- Toda la copia visible en **español de Nicaragua**: "libras", "tara", "proveedor", "C$".
- Nada de arrastrar, nada de doble clic, nada de menús ocultos: cada cosa está a la vista.
- El socio usa el celular (fuera de esta demo); estas pantallas son del mostrador.

## 2. Sistema visual

Colores (usar como tokens CSS `:root`):

| Token | Valor | Uso |
| --- | --- | --- |
| `--paper` | `#f4f1e9` | Fondo general (papel cálido) |
| `--surface` | `#fffdf8` | Tarjetas y mesas |
| `--surface-2` | `#f8f5ee` | Filas alternas, bloques suaves |
| `--ink` | `#1e1b16` | Texto principal |
| `--ink-2` | `#4b463d` | Texto secundario |
| `--ink-3` | `#7a7368` | Ayudas, marcas |
| `--line` | `#d9d3c6` | Bordes |
| `--line-strong` | `#b3aa98` | Bordes de campos |
| `--primary` | `#1c5c3a` | Acción principal (verde) |
| `--primary-ink` | `#ffffff` | Texto sobre primario |
| `--primary-soft` | `#e3f0e7` | Fondo seleccionado |
| `--sidebar` | `#16382a` | Barra lateral |
| `--sidebar-ink` | `#e8efe9` | Texto de la barra |
| `--positivo` | `#0c7a3d` | Ingresos / sumas |
| `--negativo` | `#a3231b` | Egresos / restas / peligro |
| `--danger-soft` | `#fbe9e7` | Fondo de alerta |
| `--warn` | `#b4690e` | Avisos |
| `--warn-soft` | `#fdf3e3` | Fondo de aviso |

Tipografía: pila del sistema (`system-ui, -apple-system, "Segoe UI", Roboto, Arial,
sans-serif`). Base **18 px**; títulos de pantalla **30 px**; títulos de sección **22 px**;
texto de tabla **19–20 px**; totales **26–34 px**; etiquetas **15 px**. Todos los números
llevan `font-variant-numeric: tabular-nums`. Nada de mayúsculas sostenidas en párrafos.

Radios 12 px (tarjetas), 8 px (controles). Sombras suaves. **Foco visible** en todo control
(`outline: 3px solid var(--warn)` o ring oscuro). Transiciones ≤ 120 ms y
`@media (prefers-reduced-motion: reduce)` las apaga. Contraste AA como piso.

Controles altos y cómodos: botones de 56 px de alto mínimo (los primarios también anchos),
campos de 52–56 px, fuente 19–20 px dentro. Un error nunca se avisa solo con color: lleva
texto (`−120 lb`, "anulada", etc.).

## 3. Estructura de la app

- Barra lateral fija de **244 px** (`--sidebar`) con: monograma/ícono SVG de reciclaje,
  nombre corto "Empresa Recicladora de Metales" y los 6 ítems de navegación, con ícono y
  rótulo grande: **Compra**, **Facturas**, **Clientes**, **Inventario**, **Ventas**,
  **Reportes**. El ítem activo se marca con fondo claro y barra izquierda.
- Área de contenido a la derecha con `padding: 28px 36px 120px`, ancho máximo ~1560 px.
- Arriba de cada pantalla: título grande y una línea de contexto. En **Compra**: a la derecha,
  fecha y hora en vivo (`27 diciembre, 2026 · 10:42 a.m.`), y la etiqueta
  "Borrador — el número se asigna al emitir".
- Toast abajo al centro (`store.notify`): píldora oscura, texto claro, dura ~6 s.

Los íconos son SVG inline (trazo simple, 20–24 px). Usar los Implementos ya existentes en
`src/lib/format.ts`, `src/lib/calc.ts`, `src/state/*` y `src/data/mock.ts`; no reescribir la
lógica de negocio en componentes.

## 4. Pantalla Compra (la principal)

Flujo de arriba hacia abajo en una sola pantalla:

1. **Proveedor** (tarjeta). Etiqueta "Proveedor" y un botón grande que abre un **modal** con
   buscador y la lista de proveedores (arriba "Cliente común · precios generales"). Al
   elegir, se llama a `draftConProveedor()` (se recargan precios, se conservan las pesadas).
   Al lado, botón "＋ Nuevo proveedor": modal con **un solo campo: nombre** y la lista de
   precios que quedarán guardados si ya hay pesadas cargadas (los precios de esta factura);
   al crear, se elige ese proveedor en el borrador. `crearProveedor` + `guardarPrecios`.
   Debajo del nombre del proveedor elegido, línea chica: "Precios propios" o "Precios
   generales".
2. **Tabla de materiales** (tarjeta): los 13 materiales en el orden del talonario, como en la
   hoja. Columnas: `#` | **Material** (nombre + precio) | **Libras** | **Total** | (expandir).
   - El **precio** va debajo del nombre: `C$ [ 11.00 ] /lb` — un campo de texto numérico
     editable (`inputMode="decimal"`), ancho ~110 px, alto ~44 px, fuente 20 px. Al tipear se
     actualiza `precioCentavos` de esa fila (solo esta factura). Si difiere de
     `precioListaCentavos`, mostrar una marca chica "precio cambiado en esta factura"
     (ámbar). Sincronizar el texto del campo cuando el proveedor cambia (el campo no está
     enfocado): usar estado local del texto con foco.
   - **Libras**: la cantidad total del material (suma de netos), grande; si no hay pesadas,
     mostrar un botón/área "Agregar pesada" que despliega el editor.
   - **Total** de la fila: `monto(cantidad × precio)`; en 0 mostrar "—".
   - Tocar la fila (o el botón de la flecha) abre/cierra el **editor de pesadas** en la misma
     tabla, debajo de la fila (fila expandida con fondo `--surface-2`): tabla chica con
     columnas `#` | **Peso (lb)** | **Tara (lb)** | **Neto** | (quitar). Cada celda de peso y
     tara es un input numérico entero (`inputMode="numeric"`, 90 px). El neto se muestra
     `= 120 lb` (si la tara es mayor, mostrar en rojo "revisar tara"). Al pie: botón
     "＋ Agregar pesada" y "Suma: **199 lb**". Al desplegar un material sin pesadas, crear
     automáticamente una pesada vacía (peso 0, **tara 0: la tara la escribe la persona**;
     la tara no siempre es la misma, así que no se precarga la de la pesada anterior).
     `draft.abierto` guarda el material abierto (uno a la vez).
   - Un material con pesadas cargadas se marca (punto verde / fondo suave) para verlo de un
     vistazo.
3. **Barra inferior fija** (`position: fixed`, debajo del contenido, fondo `--surface` con
   borde superior): "4 materiales · 9 pesadas" a la izquierda; al centro-derecha
   "**Total a pagar**" + importe grande (`--primary`); botón primario grande
   "**Vista previa →**". Si hay problemas (`problemasDraft`), el botón queda deshabilitado y
   el mensaje aparece al lado (no modal). El borrador se autoguarda con `guardarDraft()` en
   cada cambio y se muestra "Borrador guardado" en chico (sin número de hora fijo).
4. Al entrar por "Corregir" (ver Facturas), mostrar arriba una cinta ámbar:
   "Corrigiendo la factura 00005 — se emite como factura nueva al guardar".

Reglas: pesos con hasta un decimal (p. ej. 0.5); `precioCentavos` 0 = "sin precio" y bloquea la vista
previa con "Falta el precio de X".

## 5. Vista previa y emisión

Tarjeta angosta central (ancho ~820 px), aspecto de **documento**: fondo blanco, borde
fino, tipografía del sistema.

- Encabezado del documento: a la izquierda, cuadro de logo (SVG simple de reciclaje sobre
  verde, 64×64, con la leyenda "Logo" no; solo el símbolo) + **Empresa Recicladora de
  Metales** (negrita, 20 px) + "Recicladora de Materiales No Ferrosos" + dirección + teléfonos
  (datos de `EMPRESA`). A la derecha: `ORDEN DE COMPRA O REQUISA DE MATERIALES` (bold, 15 px,
  alineado a la derecha), `N° 00009` grande (o `BORRADOR` mientras no se emite) y debajo
  fecha y hora.
- Línea `Proveedor: Rosa Pérez` (campo grande).
- Tabla: columnas `MATERIALES` | `LIBRAS` | `PRECIO` | `TOTAL`. Solo los materiales con
  pesadas cargadas, en el orden del talonario. Precio `C$ 11.00` y total a la derecha.
- Renglonera de total: `TOTAL` en grande + importe.
- Debajo: "Pago: efectivo" (texto fijo, sin selector); línea "Firma del proveedor".
- Fuera del documento (arriba o abajo, no se imprime): botones **Volver a editar**,
  **Emitir e imprimir**, **Emitir**, **Descargar PDF**, **Descargar Excel**. "Descargar PDF"
  usa `window.print()` con CSS `@media print` que oculta todo menos el documento (el diálogo
  del navegador permite guardar como PDF). "Descargar Excel" genera y descarga un CSV con
  BOM (`factura-00009.csv`) con las columnas material, libras, precio, total.
- **Emitir**:

  1. Si `preciosCambiados()` tiene entradas, primero un modal:
     "Se cambió el precio de: Cobre No. 2 (C$ 10.00 → C$ 11.00). ¿Guardar este precio para
     Rosa Pérez en las próximas compras?" con botones **Guardar como precio del proveedor**
     (llama `guardarPrecios`) y **Solo esta factura**. Luego emite.
  2. Llama `agregarCompra(...)`: guarda el comprobante con su número propio (5 dígitos),
     agrega los movimientos al inventario (derivados), y limpia el borrador.
  3. Muestra una confirmación en la misma pantalla: "Factura 00009 emitida" + "Se agregó al
     inventario y quedó en el historial", un aviso de impresión simulada ("Se mandó a la
     impresora de voucher (simulado en la demo)") y botones **Ver en Facturas** (navega a
     Facturas con la búsqueda puesta en el número) y **Nueva compra**.

## 6. Facturas (historial)

- Título "Facturas" + campo de búsqueda grande (busca por número, proveedor o material).
- Tabla con todas las compras y ventas, más nuevas primero: N.º (00008 / V-00002), tipo
  (Compra/Venta), fecha, proveedor, total, estado (`Vigente` / `Anulada`). La anulada va con
  la fila atenuada/rayada y la chapa roja "Anulada".
- Al tocar una fila se abre un **panel lateral derecho** (drawer, ~460 px) o modal con el
  detalle: encabezado (número, tipo, fecha, proveedor, estado), renglones (material, libras,
  precio, subtotal), total, notas de anulación (motivo, fecha), "Corrige a la factura
  00005" si corresponde, y botones: **Reimprimir** (abre la vista previa en modo documento
  para `window.print()`), **Descargar PDF**, **Descargar Excel**, **Corregir** y **Anular**
  (solo si está vigente).
  - **Anular**: modal con campo de motivo (obligatorio) y botón rojo "Anular factura". Al
    confirmar: `anularComprobante(id, motivo)` y toast.
  - **Corregir**: modal con motivo obligatorio → `anularComprobante` + `setRoute('compra')`
    con el borrador armado desde esa factura (mismos ítems y pesadas, `corrigeA` = su número,
    precios = los aplicados). Avisar con toast "Corregí la factura 00005: revisá y emití la
    nueva".
- El detalle de una venta muestra los renglones y su total sin botones de corregir/anular.

## 7. Clientes y precios

- Dos columnas: izquierda, lista de proveedores con buscador (arriba "Cliente común" con la
  nota "Precios generales"); derecha, ficha del proveedor elegido.
- Ficha: nombre en grande, datos opcionales (`telefono`, `notas`) y la tabla de precios:
  una fila por material con el **precio vigente** (el propio o el general si no tiene) y una
  chapa "General" cuando el precio es el general, o "Propio" cuando es suyo. Botón
  "**Cambiar precio**" a la derecha de cada fila.
- **Cambiar precio** abre un modal: "Cobre No. 2 para Rosa Pérez", precio actual, campo
  numérico grande con el nuevo valor, y el botón "Guardar nuevo precio" (habilita al
  escribir un valor válido). Debajo, un aviso chico: "Se le dará este precio a Rosa Pérez
  desde ahora. Las facturas ya emitidas no cambian." Al confirmar: `guardarPrecios` + toast +
  la fila se actualiza con una marca chica "actualizado".
- Botón **＋ Nuevo cliente**: modal con nombre (único campo obligatorio) y botones Cancelar/
  Crear.
- "Cliente común" no se puede borrar ni renombrar; su lista es la general.

## 8. Inventario (estado de cuenta)

- Vista inicial: tarjeta "**Todos los materiales**" con la tabla del stock actual: Material |
  En bodega | Movimientos | botón "Ver estado de cuenta". Arriba a la derecha: botones
  **Descargar PDF** (`window.print()` con una hoja simple) y **Descargar imagen** (en la demo
  `notify("Descargado en la demo: imagen del inventario")`). Se listan los 13 materiales
  (también los que tienen 0, atenuados).
- Al elegir un material se abre su **estado de cuenta** (y un botón "← Todos los materiales"):
  - Cabecera: nombre del material y el stock grande (`239 lb`) con el subtítulo
    "≈ 108,409 g en el libro".
  - Filas como **estado de cuenta bancario** (referencia de la captura que pasó el dueño),
    más nuevas primero: a la izquierda en negrita la **referencia** (p. ej. "Factura 00007 ·
    compra a Rosa Pérez" o "Venta V-00002 · salida por venta" o "Anulación de la factura
    00005"); debajo la fecha larga (`27 diciembre, 2026 · 08:40`). A la derecha el monto
    **con signo y color** (`+199 lb` en `--positivo`, `−74 lb` en `--negativo`) y debajo, en
    chico, `Saldo 239 lb`. Los movimientos vienen de `movimientosDeMaterial()`.
    El texto del motivo de anulación va como línea chica adicional si existe.
- En 1366 × 768 debe seguir siendo legible (la tabla del resumen con scroll horizontal si
  hace falta).

## 9. Ventas

- Formulario simple: **Material** (select grande con los 13), **Cantidad (lb)** (entero),
  **Precio por libra** (C$), que arma el total al instante. Debajo, línea "En bodega:
  239 lb". Si la cantidad supera el stock, error en rojo y botón deshabilitado.
- Botón primario **Registrar venta**: `agregarVenta()`, toast "Venta V-00003 registrada: se
  descontaron X lb de <material> del inventario". En la demo no hay cliente ni medio de pago.
- Debajo: "Últimas ventas" con la lista (número, fecha, materiales, total).

## 10. Reportes

- Fila superior con el selector de lapso en botones segmentados: **1 día** | **1 semana** |
  **2 semanas** | **1 mes**.
- Tarjetas KPI del lapso (siempre visible): **Dinero invertido** (`monto`),
  **Materiales comprados** (total en lb y en C$? no: lb), **Ventas** (`monto`),
  **Comprobantes** (cantidad de facturas vigentes del lapso).
- **Material comprado en el lapso** (tabla: Material | Libras compradas | Invertido).
- **Inventario actual** (tabla chica: Material | En bodega).
- **Proveedores que más nos vendieron** (ranking del lapso: puesto, nombre, facturas, total).
- **Precios por proveedor** (matriz): filas = 13 materiales, columnas = proveedores
  (Cliente común, Rosa Pérez, …). Cada celda con el precio efectivo; la celda del **mejor
  precio** de cada fila (el mayor: el que mejor le vende) resaltada en verde con "★ Mejor".
  Arriba de la matriz, un filtro (select) "Ver: todos los materiales / solo con mejor
  precio" no hace falta: en su lugar va una lista al lado o debajo:
  "**Mejor precio por material**": Material | Mejor precio | Proveedor.
  Alternativa al filtro pedida por el dueño: un desplegable "Filtrar por material: todos /
  ..." que deja una sola fila de la matriz. Implementar el desplegable.

Todos los números con `monto()` y `entero()`.

## 11. Ajustes aprobados después de la primera revisión (2026-12-27)

- **Tara manual**: cada pesada nueva (la automática del despliegue y las del botón
  "＋ Agregar pesada") arranca con la tara vacía; nunca se copia la tara de la pesada
  anterior.
- **Anticipos**: en Clientes hay un bloque "Anticipo" con el saldo pendiente de material, el
  botón "Dar anticipo" (monto + nota opcional) y la lista de movimientos (entrega / aplicado
  a la factura NNNNN). En la lista de proveedores se ve "· Anticipo C$ X". En Compra, cuando
  el proveedor elegido tiene anticipo > 0, aparece **entre la tarjeta del proveedor y la
  tabla de materiales** una franja con el saldo, el campo "Pagar con anticipo (C$)", el
  botón "Usar todo" y el resumen (Aplicado / En efectivo / Queda de anticipo). La barra de
  total muestra "Total C$ X − anticipo C$ Y" y debajo el efectivo. La factura imprime
  "Pago: anticipo C$ Y + efectivo C$ Z". Al cambiar de proveedor el anticipo aplicado vuelve
  a 0. El monto se recorta a min(total, saldo) al aplicar y al emitir.
- **Pestañas de compras**: arriba del formulario hay una tira de pestañas tipo navegador con
  el proveedor (o "NNNNN · Proveedor" si ya se emitió, o "Corrige NNNNN · Proveedor"), una
  "×" para cerrar (pide confirmación si hay pesadas sin emitir) y "＋ Nueva compra". Cada
  pestaña guarda su borrador (localStorage) y su anticipo aplicado. Después de emitir, la
  pestaña muestra la confirmación con "Cerrar pestaña". "Corregir" desde Facturas abre una
  pestaña nueva o reutiliza una vacía.
- **Reimpresión**: tras emitir, el botón principal es "Imprimir otra copia" (además de
  "Descargar Excel", "Ver en Facturas" y "Cerrar pestaña"); desde Facturas también se
  reimprime con "Reimprimir / PDF".
- **CrisMetal en el menú**: el ítem CrisMetal va al final de la barra lateral, debajo de
  Reportes y separado con una línea (no dentro de Reportes).

## 12. Comprobaciones antes de dar por cerrado

- `cd frontend && pnpm typecheck && pnpm build` en verde.
- Recorrido manual de Compra: elegir proveedor, cargar dos pesadas en un material (ver
  neto), agregar un segundo material, ver total general, Vista previa, Emitir (con el modal
  de precio cambiado), confirmación y ver la factura en Facturas.
- Anular y Corregir una factura; el inventario refleja el movimiento inverso.
- Ventas: validar stock insuficiente.
- Inventario: estado de cuenta por material + total; Reportes: los 4 lapsos y la matriz.
- Sin errores en consola; sin dependencias nuevas.
