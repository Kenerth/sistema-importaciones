# 04 — App de escritorio (el mostrador)

**Stack**: Tauri 2 + React 19 + Vite + TypeScript, base local SQLite (reemplaza los datos
fijos de la demo), Rust solo para la impresora. Diseño aprobado: `specs/guia/diseno-escritorio.md`;
evidencia visual: `specs/assets/capturas/`. **La demo actual ya implementa todas las pantallas y
flujos con datos fijos** (sin persistencia de negocio); lo que falta es conectar la base local
+ API (02/03).

## Marco general

- Arranca directo en **Compra** (sin login). La barra lateral tiene: Compra, Facturas,
  Clientes, Inventario, Ventas, Reportes y **CrisMetal** (al fondo, separado).
- La operadora es una persona mayor: letra grande (base 18 px), botones ≥ 56 px, alto
  contraste, foco visible, sin animaciones; un solo formulario por tarea, nada de asistentes.
- Toda la copia en español; importes `C$ 1,234.56`; pesos con hasta un decimal y su unidad.
- Atajos por hash para abrir una sección: `#compra`, `#facturas`, `#clientes`,
  `#inventario`, `#inventario/<materialId>`, `#ventas`, `#reportes`, `#crismetal`.

## Pantalla Compra

1. **Pestañas de compras** (como el navegador) arriba: una por compra abierta; cada una con su
   borrador (proveedor, pesadas, precios, anticipo) guardado aparte. "＋ Nueva compra" crea
   otra. La "×" cierra: si la pestaña tiene pesadas sin emitir pide confirmación («Cerrar y
   descartar»); si está emitida la etiqueta pasa a `00009 · Rosa Pérez`. "Corregir" desde
   Facturas abre una pestaña nueva (o reutiliza una vacía).
2. **Proveedor**: botón grande que abre un buscador con la lista de clientes (**excluye la
   sucursal**; Cliente común primero). Al cambiar de proveedor se recargan los precios de su
   lista (las pesadas quedan) y el anticipo aplicado vuelve a 0. Debajo: "Precios generales"
   o "Precios propios del proveedor". Botón **＋ Nuevo proveedor**: un campo (nombre) y la
   lista de precios que se guardarán (los precios de esta factura).
3. **Franja de anticipo** (solo si el proveedor tiene saldo > 0): saldo pendiente de
   material, campo «Pagar con anticipo (C$)», botón «Usar todo», y el resumen Aplicado / En
   efectivo / Queda de anticipo. El aplicado se recorta a `min(monto, total, saldo)`.
4. **Tabla de materiales**: los materiales activos en el orden del talonario. Por fila:
   número, nombre + **precio editable** (`C$ [11.00] / lb`) con marca ámbar «precio cambiado
   en esta factura» si difiere de la lista del proveedor; **Libras** (suma de netos) y
   **Total**; flecha para abrir/cerrar las **pesadas** en la misma fila.
   - Editor de pesadas: líneas `# | Peso (lb) | Tara (lb) | Neto (quitar)`. **La tara arranca
     vacía en cada pesada** (no se copia la anterior). Neto `= 120 lb`; si tara > peso:
     «Revisar tara» en rojo. «＋ Agregar pesada» (también vacía) y «Suma: 199 lb».
   - Solo un material abierto a la vez (`abierto`).
   - Un material con cantidad se marca con una barra verde a la izquierda.
5. **Barra fija inferior**: `N materiales · N pesadas`, «Borrador guardado», «Total a pagar»
   (o «Total C$ X − anticipo C$ Y → **efectivo**» si hay anticipo aplicado) y **Vista previa →**
   (deshabilitado con el primer problema: «Todavía no hay ninguna pesada cargada», «Falta el
   precio de X»).
6. **Cinta ámbar** cuando la pestaña viene de "Corregir": «Corrigiendo la factura 00005 — se
   emite como factura nueva al guardar».

## Vista previa y emisión

- Hoja réplica del talonario: logo + nombre + línea + dirección + celulares (de `EMPRESA`),
  título, `N° 00009` (o `BORRADOR`), fecha y hora, línea del proveedor, tabla
  MATERIALES / LIBRAS / PRECIO / TOTAL, renglón TOTAL, "Pago: efectivo" (o anticipo +
  efectivo), "Firma del comprador".
- Acciones: **Volver a editar**, **Descargar PDF** (impresión del sistema →
  guardar como PDF), **Descargar Excel**, **Emitir e imprimir** y **Solo emitir**.
- Al emitir:
  1. Si hay precios distintos a la lista del proveedor → modal «Se cambió un precio» con la
     lista `de → a` y las opciones **Guardar como precio del proveedor** o **Solo esta
     factura**.
  2. Asigna número de la serie, guarda el comprobante, mueve el inventario (y la cuenta de
     anticipo si aplica), limpia el borrador de la pestaña.
  3. Tarjeta de éxito: número emitido, resumen del pago, aviso de impresión (simulada en la
     demo) y botones **Imprimir otra copia**, **Descargar Excel**, **Ver en Facturas**,
     **Cerrar pestaña**. Debajo queda la hoja con el número final.

## Facturas

- Buscador (número, proveedor o material) + tabla: N.º, tipo (Compra/Venta), fecha,
  proveedor, total, estado (`Vigente` / `Anulada`). Muestra **solo** compras de empresa y
  ventas (la sucursal tiene su propia lista, ver 05). Las anuladas en gris, número tachado.
- Panel lateral de detalle: chips de estado/tipo, fecha, proveedor, `Corrige a` /
  `Reemplazada por`, motivo de anulación con fecha, línea de pago (anticipo + efectivo o
  «a cuenta de la sucursal»), renglones y total; botones **Reimprimir / PDF**, **Descargar
  Excel**, **Corregir** y **Anular** (si vigente).
- **Anular**: modal con motivo obligatorio → estado anulada, libro revertido, anticipo
  devuelto (`reverso`). **Corregir**: modal con motivo obligatorio → anula y abre una pestaña
  de compra con los mismos datos (y `corrigeA` = número viejo).
- "Ver en Facturas" desde la emisión abre el detalle de ese número.

## Clientes

- Lista de clientes (sin la sucursal) con buscador; cada uno muestra su saldo de anticipo si
  tiene. Ficha: nombre, teléfono/notas, bloque **Anticipo** (saldo, «pendiente de material» o
  «sin anticipo pendiente», botón **Dar anticipo**, movimientos `entrega +` /
  `aplicación −` / `reverso +` con fecha y factura) y la **tabla de precios** (una fila por
  material con precio vigente, chapa `Propio`/`General` y botón **Cambiar precio**).
- **Cambiar precio**: modal con el precio actual, campo grande del nuevo valor y el aviso
  «Se le dará este precio desde ahora. Las facturas ya emitidas no cambian». Actualiza la
  lista (append de precio, R2/R3).
- **Dar anticipo**: monto + nota opcional; suma al saldo.
- **Nuevo cliente**: nombre (única obligación); arranca con los precios generales.

## Inventario

- Cabecera con **＋ Agregar material**, **＋ Inventario inicial**, **Descargar PDF**,
  **Descargar imagen** (los dos últimos simulados/imprimibles en la demo).
- Tabla resumen: material, **En bodega** (stock = libro, incluidos inventario inicial y
  compras de sucursal), movimientos, botón «Ver estado de cuenta».
- **Precio promedio de compra** (R14): selector de lapso 1 día / 1 semana / 2 semanas /
  3 semanas / 1 mes + tabla: material, precio promedio, libras compradas, invertido.
- **Estado de cuenta** de un material: cabecera con nombre y stock grande (+ gramos del
  libro), y lista de movimientos tipo banco (nuevo→viejo): título
  (`Factura 00007 · compra a Rosa Pérez`, `Venta V-00002 · salida por venta`,
  `CrisMetal T-00001 · compra a Tipitapa`, `Inventario inicial` o
  `Anulación de la factura 00005 · María López`), fecha, monto con signo y color (`+199 lb` /
  `−74 lb`), `Saldo 239 lb`, motivo si es anulación.
- **Agregar material**: nombre, unidad (lb/kg), precio general opcional. **Inventario
  inicial**: material, cantidad (entero), nota opcional.

## Ventas

- Formulario: material (select), cantidad en su unidad, precio por unidad → total al instante;
  línea «En bodega: X lb de <material>» (en rojo «No hay suficiente en bodega…»);
  **Registrar venta** deshabilitado si falta algo o no alcanza. Lista «Últimas ventas» con
  N.º (`V-00003`), fecha, materiales y total. Pago efectivo (sin selector).

## Reportes

- Fila de lapsos **1 día · 1 semana · 2 semanas · 3 semanas · 1 mes** y selector **«O por
  mes»** (todos los meses con datos, del más nuevo al más viejo; al elegir un mes los botones
  de lapso quedan inactivos). Debajo: «Últimos X» / «Mes de <mes año>».
- KPIs: Dinero invertido, Materiales comprados (lb), Ventas, Facturas del lapso.
- **Material comprado en el lapso** (material, libras, invertido; incluye sucursal) e
  **Inventario actual** (en bodega; incluye inventario inicial y sucursal).
- **Proveedores que más nos vendieron** (ranking del lapso, incluye a Tipitapa).
- **Precios por proveedor**: matriz filas=materiales, columnas=clientes (sin la sucursal),
  filtro por material, estrella y celda verde en el **mejor precio** (solo si es único; si
  hay empate no se marca).
- **Precios de la sucursal (CrisMetal · Tipitapa)**: precio de sucursal por material y mejor
  precio de cliente al lado (informativo).

## Fuera de alcance del escritorio (por ahora)

- Impresión real (ver 06), login de operadora, modo oscuro, facturación fiscal.

## Lo que está hecho en la demo

Todo lo anterior, con datos fijos en memoria + borradores en `localStorage`. Verificado con
capturas en `specs/assets/capturas/01` a `29` y recorridos automatizados con Chromium headless.

## Lo que falta

1. Reemplazar `data/mock.ts` + `state/store.tsx` por SQLite local (`tauri-plugin-sql`) y la
   cola de sincronización (02/03).
2. Mover `lib/calc.ts` a `packages/shared` (con tests).
3. Envolver en Tauri 2 (`src-tauri`) y agregar el módulo de impresión Rust (06).
4. Excel real (xlsx con ExcelJS) en vez de CSV; PDF con pdfmake embebido.
5. Ajustes visuales que pida la señora tras usar la demo.
