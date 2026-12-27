# 06 — Impresión térmica, PDF, Excel y adjuntos

## Objetivo

1. Imprimir el comprobante en la **impresora térmica de voucher** del mostrador (ESC/POS).
2. Poder **reimprimir** cuando el cliente pide otra copia (mismo contenido, inmutable).
3. Entregar **PDF** y **Excel** del comprobante (en el dispositivo, sin internet) para enviar
   por WhatsApp o archivar.
4. Guardar **fotos** (comprobante firmado, material) como adjuntos del comprobante.

## Impresora térmica (ESC/POS)

- **Modelo exacto todavía no definido**; se asume ESC/POS estándar por USB. Recomendado 80 mm
  (48 columnas en fuente A); 58 mm (32 columnas) es soportado con layout ajustado.
- **Se imprime por el lado Rust de Tauri**, nunca desde el WebView: un comando
  `imprimir_comprobante(payload)` que arma los bytes y los manda al **spooler de Windows**
  (`OpenPrinter`/`StartDocPrinter`/`WritePrinter` con tipo de dato `RAW`, o `WriteFile` al
  puerto si se configura así). Nada de driver propietario ni del diálogo de impresión.
- **Configuración** (tabla `parametro`): nombre de la impresora (vacío = predeterminada),
  ancho (80/58), copias por defecto (1), codepage.
- **Flujo al emitir**: la emisión **no depende** de la impresora. Primero se guarda el
  comprobante; luego se intenta imprimir. Si falla (sin papel, apagada): aviso con «Reintentar»
  y opción «Guardar PDF»; nunca se pierde la factura ni se duplica.
- **Reimpresión**: se regenera desde el comprobante guardado (el contenido no cambia) y se
  agrega la marca `COPIA` (segunda y siguientes). Botón «Imprimir otra copia» tras emitir y
  «Reimprimir / PDF» en Facturas.

### Contenido del ticket (borrador de layout)

```
        Empresa Recicladora de Metales
      Recicladora de Materiales No Ferrosos
 Km. 9½ Carretera nueva a León, Residencial Satélite
   Asososca 1c. arriba, Bodegas San Sebastián
        Cel.: 7869-6894 / 8119-9237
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

Firma del proveedor: ____________________
```

- Comandos: `ESC @` (init), `ESC a` (alineación), `ESC E` (negrita), `GS V` (corte), avances
  de línea. Codepage para acentos (`CP850`/`CP1252`; verificar en la impresora real).
- La línea de pago es «efectivo» o «anticipo + efectivo» (empresa) o «a cuenta de la
  sucursal» (CrisMetal, número `T-00009`).
- **Prueba**: test unitario en Rust con bytes esperados (golden test) + prueba manual con la
  impresora física (una impresión original, una copia, verificar corte y acentos).

## PDF y Excel

- **PDF** (A4, hoja réplica del talonario): `pdfmake` con fuentes embebidas, en el
  dispositivo; nombre `factura-00009.pdf` / `venta-V-00002.pdf` / `CrisMetal-T-00003.pdf`.
  En la demo, «Descargar PDF» usa la impresión del sistema; en producción usa `pdfmake`.
- **Excel**: `ExcelJS` con formato (encabezado, columnas material/libras/precio/total,
  totales); nombre `.xlsx` (en la demo es CSV con BOM como aproximación).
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

## Lo que está hecho en la demo

- La hoja visible (réplica del talonario), el botón «Imprimir / PDF» (con `window.print`) y
  «Descargar Excel» (CSV). La impresión térmica real no existe aún (se muestra aviso
  «simulado»).

## Lo que falta

- `apps/desktop/src-tauri` (Tauri 2) + comando Rust de impresión + golden test.
- `pdfmake` y `ExcelJS` en lugar de print/CSV.
- Endpoint de adjuntos + storage.
