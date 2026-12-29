# 06 — Impresión térmica, PDF, Excel y adjuntos

## Objetivo

1. Imprimir el comprobante en la **impresora térmica de voucher** del mostrador (ESC/POS).
2. Poder **reimprimir** cuando el cliente pide otra copia (mismo contenido, inmutable).
3. Entregar **PDF** y **Excel** del comprobante (en el dispositivo, sin internet) para enviar
   por WhatsApp o archivar.
4. Guardar **fotos** (comprobante firmado, material) como adjuntos del comprobante.

## Impresora térmica (ESC/POS)

- **Modelo (P1 respondida 2026-12-28)**: **3nStar RPT004**, rollo térmico **80 mm**, **USB +
  red LAN**, cortador automático. Se imprime en ESC/POS estándar: 80 mm = 48 columnas en
  fuente A; 58 mm = 32 columnas con layout ajustado.
- **Se imprime por el lado Rust de Tauri**, nunca desde el WebView: un comando
  `imprimir_comprobante(payload)` que arma los bytes y los manda al transporte configurado.
  - **LAN (TCP raw, puerto 9100)**: es el camino principal de la RPT004 y funciona igual en
    Linux y Windows. `imprimir_comprobante` abre la conexión con timeout corto (3 s por
    defecto) para no colgar la app y devuelve un mensaje claro en español si la impresora no
    responde. El golden test y el test de transporte usan un servidor TCP local falso; no
    requiere impresora física. En la PC del mostrador la RPT004 se conecta por **cable de red
    directo**: impresora `192.168.123.100` (puerto `9100`) y PC `192.168.123.10/24` (ver
    `08-instalador-y-despliegue.md`).
  - **USB / spooler de Windows (`cfg(windows)`)**: si `impresora_ip` está vacío, en Windows se
    envía con `OpenPrinterA`/`StartDocPrinterA`/`WritePrinter` usando tipo de dato `RAW`
    (impresora por `impresora_nombre` o la predeterminada). En Linux ese camino no existe y se
    pide configurar `impresora_ip`. Nada de driver propietario ni del diálogo de impresión.
    Si la pantalla «Impresora» no está accesible en la PC, la salida es armar la cola TCP/IP de
    Windows (Dispositivo TCP/IP + *Generic / Text Only*, nombre `3nStar RPT004`, predeterminada):
    pasos exactos en `08-instalador-y-despliegue.md`.
- **Configuración** (tabla `parametro`, con valores por defecto sanos):
  - `impresora_ip`: IP de la impresora de red; vacío/ausente usa el spooler de Windows.
  - `impresora_puerto`: puerto TCP raw; por defecto `9100`.
  - `impresora_nombre`: nombre en el spooler de Windows; vacío = predeterminada.
  - `impresora_ancho`: `80` (48 columnas) o `58` (32 columnas); por defecto `80`.
  - `impresora_copias`: copias por defecto (1 a 5); por defecto `1`.
  - `impresora_codepage`: `CP850` (por defecto, acentos en español) o `CP1252`.
  - `impresora_timeout_ms`: timeout de conexión/escritura; por defecto `3000`.
- **Pantalla «Impresora»** (v1.3.0): botón en el pie de la barra lateral que abre un diálogo para
  cargar `impresora_ip`, `impresora_puerto`, `impresora_ancho`, `impresora_copias` e
  `impresora_nombre`, guarda en `parametro` y trae **«Probar impresión»** (ticket corto de
  prueba). Antes de esta pantalla esas claves solo se cambiaban por SQL. El aviso de éxito
  informa el camino usado: red (`ip:puerto`) o spooler de Windows (nombre de la impresora).
- **Flujo al emitir**: la emisión **no depende** de la impresora. Primero se guarda el
  comprobante (como siempre); luego se intenta imprimir. En la app Tauri se llama al comando
  Rust y se muestra el estado (imprimiendo / enviado); en el navegador se avisa que la
  impresión térmica solo está disponible en la app de escritorio. Si falla (sin papel,
  apagada): aviso con «Reintentar» y opción «Guardar PDF»; nunca se pierde la factura ni se
  duplica. Mientras imprime, el botón se deshabilita.
- **Reimpresión**: se regenera desde el comprobante guardado (el contenido no cambia) y se
  agrega la marca `COPIA` en negrita (segunda y siguientes). Botón «Imprimir otra copia» tras
  emitir y «Reimprimir / PDF» en Facturas (envían `copia=true` al mismo comando).

### Contenido del ticket (borrador de layout)

El **logo de la empresa** (símbolo de reciclaje de tres flechas, 72 × 72 puntos = 9 mm, mapa de
bits 1 bit por punto) se imprime **arriba a la izquierda** con `GS v 0`; después `ESC j 24`
retrocede una línea para que el nombre quede centrado a su derecha, en columnas que no pisan
el logo (7 columnas libres en la primera línea) y el resto del encabezado siga debajo:

```
        Empresa Recicladora de Metales
      Recicladora de Materiales No Ferrosos
 Km. 9½ Carretera nueva a León, Residencial Satélite
   Asososca 1c. arriba, Bodegas San Sebastián
        Cel.: 7869-6894
------------------------------------------
     ORDEN DE COMPRA O REQUISA DE MATERIALES
      N° 00009           27/12/2026 02:49 p.m.
------------------------------------------
Proveedor: Rosa Pérez
------------------------------------------
Cobre No. 2     199 lb x C$ 11.00  C$ 2,189.00
Lata             58 lb x C$  2.10  C$   121.80
------------------------------------------
TOTAL                              C$ 2,310.80
Pago: anticipo C$ 1,500.00 + efectivo C$ 810.80
------------------------------------------

Firma del comprador: ____________________
```

- Comandos: `ESC @` (init), `ESC t` (codepage: `CP850` con `n=2`, `CP1252` con `n=16`),
  `GS v 0` (logo de 72 × 72 puntos, 9 bytes por fila), `ESC j 24` (retroceso para el
  encabezado junto al logo), `ESC a` (alineación), `ESC E` (negrita), `ESC d` (avance de
  3 líneas) y `GS V 66 0` (corte con avance). El layout se arma en columnas de 48 (80 mm) o
  32 (58 mm): encabezado (nombre en negrita con sangría de `logo + 1` columnas) y título
  centrados, número/fecha, proveedor, renglones con cantidad/unidad/precio/subtotal, total en
  negrita, pago y firma; el texto se codifica a `CP850` para acentos (`é`, `ó`, `á`, `ñ`,
  `½`, `°`).
- La línea de pago es «efectivo» o «anticipo + efectivo» (empresa) o «a cuenta de la
  sucursal» (CrisMetal, número `T-00009`).
- **Prueba**: golden test de bytes en Rust para 80 mm (original y `COPIA`) y 58 mm, más test
  del transporte TCP contra un socket local; la prueba manual con la impresora física (una
  impresión original, una copia, verificar corte y acentos) queda pendiente como **V3** en
  `10-pendientes.md`.

## PDF y Excel

- **PDF** (A4, hoja réplica del talonario): `pdfmake` con fuentes embebidas, generado en el
  dispositivo; lleva el mismo logo de la empresa en el encabezado (y la hoja visible de la app
  también, en lugar del ícono genérico); nombre `factura-00009.pdf` / `venta-V-00002.pdf` /
  `CrisMetal-T-00003.pdf`.
- **Excel**: `ExcelJS` con formato (encabezado, columnas material/libras/precio/total,
  totales); nombre `.xlsx`.
- Ambos archivos se pueden guardar como **adjunto** del comprobante (PDF generado) y
  descargar/compartir desde el móvil (ver 07).

## Adjuntos (fotos y archivos)

- `POST /adjuntos` (multipart) → guarda en storage (disco local en el servidor interno,
  MinIO/S3 en VPS) y registra la fila `adjunto` (mime, tamaño, sha256). Tipos: `foto`
  (comprobante firmado, del material), `pdf`, `excel`.
- Tamaño máximo 10 MB por archivo; jpg/png/webp/pdf.
- En la ficha de la factura se ven y se descargan los adjuntos; en papeleras/limpieza con
  auditoría.

## Criterios de aceptación

- Emitir la factura 00009 e imprimir: sale el ticket con los datos del ejemplo de
  `01-negocio-y-reglas.md` (Cobre No. 2 199 lb → C$ 2,189.00; Lata 58 lb → C$ 121.80;
  total C$ 2,310.80), con corte y acentos correctos.
- Clic en «Imprimir otra copia» imprime de nuevo con la marca `COPIA`.
- Con la impresora apagada: se emite igual, aparece el aviso y al reintentar imprime.
- «Descargar PDF» del comprobante produce un archivo legible con la misma información;
  «Descargar Excel» produce un `.xlsx` que abre en Excel con los totales correctos.
- Subir una foto como adjunto de una factura y verla luego en la ficha.

## Fuera de alcance (por ahora)

- Impresión desde el celular.
- Factura fiscal (no hay RUC).
- Formatos de ticket configurables por el usuario.

## Lo que está hecho

- **Impresión térmica ESC/POS en Rust** (`frontend/src-tauri/src/escpos.rs`): armado de bytes
  desde el payload (importes en centavos enteros y pesos con hasta un decimal), layout de 48 y 32 columnas,
  negrita/alineación, `ESC @`, `ESC t`, `ESC E`, `ESC d`, `GS V` (corte), acentos en `CP850`/
  `CP1252` y marca `COPIA`. Golden tests de bytes en verde.
- **Logo de la empresa** (`frontend/src-tauri/src/logo_empresa.rs` y
  `frontend/src/assets/logo-empresa.png`): símbolo de reciclaje de tres flechas elegido por el
  dueño (2026-12-28); mapa de bits de 72 × 72 puntos para el ticket (`GS v 0` + `ESC j 24` en el
  encabezado) y el mismo PNG en la hoja visible y el PDF.
- **Transporte** (`frontend/src-tauri/src/transport.rs`): TCP raw al puerto 9100 (probado con
  un servidor local falso, copias incluidas) y spooler/USB de Windows detrás de
  `cfg(windows)` (`OpenPrinter`/`StartDocPrinter`/`WritePrinter` RAW). Configuración leída de
  `parametro` con los valores por defecto de arriba.
- **Comando Tauri** `imprimir_comprobante(payload)` (corre en bloque de trabajo aparte, con
  timeout corto y error claro en español si la impresora no responde), registrado en
  `invoke_handler`.
- **Cableado del escritorio**: al emitir primero se guarda el comprobante y después se intenta
  imprimir (solo en Tauri; en navegador se avisa); aviso con «Reintentar» y «Guardar PDF» si
  falla; «Imprimir otra copia» y la reimpresión desde Facturas mandan `copia=true`.
- La hoja visible (réplica del talonario), «Descargar PDF» con `pdfmake`, «Descargar Excel»
  con `ExcelJS` y el formulario de emisión completo.

## Lo que falta

- Prueba manual con la impresora física 3nStar RPT004 (original, copia, corte y acentos): **V3**
  en `10-pendientes.md`; confirmar con el vendedor que hable ESC/POS estándar.
- Compilar y probar el camino USB/spooler de Windows en la PC del mostrador (en Linux solo se
  verifica por compilación condicional).
- Endpoint de adjuntos + storage y la subida de fotos del comprobante firmado.
