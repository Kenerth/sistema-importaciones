# escpos — Fase 3 paso 10: impresión térmica ESC/POS desde el lado Rust

Rama `feat/escpos`. Implementa el módulo de impresión del comprobante (spec 06) en el lado Rust de
Tauri, con golden test de bytes, transporte configurable y el flujo de emisión/reimpresión del
escritorio. Contrato: `specs/guia/06-impresion-y-documentos.md`,
`specs/guia/10-pendientes.md` (P1 respondida: 3nStar RPT004, 80 mm, USB + LAN),
`specs/guia/09-pruebas-y-aceptacion.md`.

## Specs

S1. `specs/guia/06-impresion-y-documentos.md:15-17`: «**Modelo exacto todavía no definido**; se
asume ESC/POS estándar por USB. Recomendado 80 mm (48 columnas en fuente A); 58 mm (32 columnas)
es soportado con layout ajustado.» — **P1 respondida (2026-12-28)**: la impresora es **3nStar
RPT004**, rollo térmico **80 mm**, **USB + red LAN**, cortador automático.

S2. `specs/guia/06-impresion-y-documentos.md:19-22`: «**Se imprime por el lado Rust de Tauri**,
nunca desde el WebView: un comando `imprimir_comprobante(payload)` que arma los bytes y los manda
al **spooler de Windows** (`OpenPrinter`/`StartDocPrinter`/`WritePrinter` con tipo de dato `RAW`,
o `WriteFile` al puerto si se configura así). Nada de driver propietario ni del diálogo de
impresión.»

S3. «**Configuración** (tabla `parametro`): nombre de la impresora (vacío = predeterminada), ancho
(80/58), copias por defecto (1), codepage.»

S4. «**Flujo al emitir**: la emisión **no depende** de la impresora. Primero se guarda el
comprobante; luego se intenta imprimir. Si falla (sin papel, apagada): aviso con «Reintentar» y
opción «Guardar PDF»; nunca se pierde la factura ni se duplica.»

S5. «**Reimpresión**: se regenera desde el comprobante guardado (el contenido no cambia) y se
agrega la marca `COPIA` (segunda y siguientes). Botón «Imprimir otra copia» tras emitir y
«Reimprimir / PDF» en Facturas.»

S6. «### Contenido del ticket (borrador de layout)»: bloque ASCII de 40 columnas con encabezado de
la empresa, `ORDEN DE COMPRA O REQUISA DE MATERIALES`, número y fecha, `Proveedor: Rosa Pérez`,
renglones `Cobre No. 2     199 lb x C$ 11.00  C$ 2,189.00`, `TOTAL                              C$ 2,310.80`,
`Pago: anticipo C$ 1,500.00 + efectivo C$ 810.80` y `Firma del proveedor: ____`.

S7. «Comandos: `ESC @` (init), `ESC a` (alineación), `ESC E` (negrita), `GS V` (corte), avances de
línea. Codepage para acentos (`CP850`/`CP1252`; verificar en la impresora real).» y «La línea de
pago es «efectivo» o «anticipo + efectivo» (empresa) o «a cuenta de la sucursal» (CrisMetal,
número `T-00009`).»

S8. `specs/guia/06-impresion-y-documentos.md:57`: «**Prueba**: test unitario en Rust con bytes
esperados (golden test) + prueba manual con la impresora física (una impresión original, una
copia, verificar corte y acentos).» y criterios de aceptación: «Emitir la factura 00009 e
imprimir: sale el ticket con los datos del ejemplo de `01-negocio-y-reglas.md` (Cobre No. 2 199 lb
→ C$ 2,189.00; Lata 58 lb → C$ 121.80; total C$ 2,310.80), con corte y acentos correctos.» «Clic
en «Imprimir otra copia» imprime de nuevo con la marca `COPIA`.» «Con la impresora apagada: se
emite igual, aparece el aviso y al reintentar imprime.»

S9. `specs/guia/09-pruebas-y-aceptacion.md`: «Nada de `float` en los tests: solo enteros», «Antes
de un cambio grande, el test de la regla se ve **fallar** (RED) y luego pasar (GREEN)».

## Tasks

- T1 — S6/S7/S8 — módulo Rust `escpos.rs`: arma los bytes del ticket desde un payload (encabezado de empresa, título, número y fecha, proveedor, renglones con cantidad/unidad/precio/subtotal, total, línea de pago, firma), layout de 48 columnas (80 mm) y 32 (58 mm), negrita/alineación, `ESC @`, `GS V` con corte, codepage para acentos (`CP850`) y la marca `COPIA` cuando corresponde. **Golden tests de bytes** escritos antes (RED) y después (GREEN).
- T2 — S2/S3 — transporte: implementación **TCP raw al puerto 9100** (funciona en Linux y Windows: la RPT004 tiene LAN) y el camino USB/spooler de Windows documentado detrás de `cfg(windows)`; configuración leída de `parametro` (ip/puerto o nombre de impresora, ancho 80/58, copias, codepage, con valores por defecto sanos).
- T3 — S2 — comando Tauri `imprimir_comprobante(payload)` que arma los bytes y los envía, devolviendo error con mensaje claro en español si la impresora no responde; nunca cuelga la app.
- T4 — S4/S5 — cableado en el escritorio: al emitir, primero se guarda (como hoy) y **después** se intenta imprimir (solo en Tauri; en navegador se avisa); si falla, aviso con **«Reintentar»** y **«Guardar PDF»**; «Imprimir otra copia» (tras emitir) y «Reimprimir» en Facturas mandan `copia=true` y el ticket sale con `COPIA`.
- T5 — S9 — tests de la lógica de impresión del frontend (estado de la impresión, reintento, copia) y actualización de `specs/guia/06-impresion-y-documentos.md` («Lo que está hecho / lo que falta», configuración y transporte LAN/USB).

## Log

L1 — Pedido del dueño (2026-12-28): «ya estoy en la computadora, dejá todo listo para luego seguir
con lo que nos falta, que es la ventana de Tauri y la impresora, que también ya la tengo». La
impresora física **está** pero no está conectada a esta máquina (no aparece en `lsusb` ni hay CUPS),
así que la prueba física queda como **V3** en `10-pendientes.md`; esta rebanada deja bytes, golden
test, transporte, comando y flujo listos.

Notas de arranque: `frontend/src-tauri/src/` tiene `lib.rs`, `main.rs` y `backup.rs`; los comandos
se registran en `invoke_handler`. El frontend habla con Tauri por `@tauri-apps/api/core` (`invoke`);
hoy la impresión es `window.print()` en `frontend/src/lib/impresion.ts`. Usá el formato de plata
con los helpers de `@sistema/shared` (`monto`, `fechaHora`, `numeroDocumento`) y pasá los importes
como **enteros en centavos** al payload. No toques `api/**`, `apps/mobile/**` ni
`packages/shared/**`.
