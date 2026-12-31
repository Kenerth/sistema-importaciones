import { EMPRESA, type Comprobante, type Material } from '@/data/mock'
import logoEmpresa from '@/assets/logo-empresa.png?inline'
import { cantidad, fechaHora, monto } from '@sistema/shared'
import {
  descargarBlob,
  filasComprobante,
  nombreArchivoComprobante,
  numeroComprobanteVisible,
  textoPagoComprobante,
  type OpcionesDescarga,
} from './descargas'

export type PdfMake = typeof import('pdfmake/build/pdfmake')['default']

let pdfMakePromise: Promise<PdfMake> | null = null
let fontsLoaded = false

/** Carga pdfmake y su sistema de fuentes una sola vez por sesión. */
export async function cargarPdfMake(): Promise<PdfMake> {
  if (!pdfMakePromise) {
    pdfMakePromise = import('pdfmake/build/pdfmake').then(
      async ({ default: pdfMake }) => {
        if (!fontsLoaded) {
          const { default: vfs } = await import('pdfmake/build/vfs_fonts')
          pdfMake.addVirtualFileSystem(vfs)
          fontsLoaded = true
        }
        return pdfMake
      },
    )
  }
  return pdfMakePromise
}

/** Encabezado con el logo y los datos de la empresa; `derecha` apila los datos del documento. */
export function encabezadoEmpresa(
  derecha: Array<Record<string, unknown>>,
): Record<string, unknown> {
  return {
    columns: [
      {
        width: '*',
        columns: [
          { width: 56, image: logoEmpresa, fit: [56, 56] },
          {
            width: '*',
            stack: [
              { text: EMPRESA.nombre, bold: true, fontSize: 12 },
              { text: EMPRESA.linea, fontSize: 8.5 },
              { text: EMPRESA.direccion, fontSize: 8 },
              { text: `Cel.: ${EMPRESA.telefonos}`, fontSize: 8 },
            ],
          },
        ],
        columnGap: 10,
      },
      {
        width: 'auto',
        alignment: 'right',
        stack: derecha,
      },
    ],
    columnGap: 16,
  }
}

export function construirDocDefinition(
  comprobante: Comprobante,
  materiales: Material[],
  opciones: OpcionesDescarga,
): Record<string, unknown> {
  const filas = filasComprobante(comprobante, materiales)
  const proveedor = comprobante.tipo === 'compra' ? comprobante.proveedorNombre : '—'

  const cuerpoTabla: unknown[][] = [
    [
      { text: 'MATERIALES', bold: true },
      { text: 'LIBRAS', bold: true, alignment: 'right' },
      { text: 'PRECIO', bold: true, alignment: 'right' },
      { text: 'TOTAL', bold: true, alignment: 'right' },
    ],
    ...filas.map((fila) => [
      { text: fila.nombre },
      { text: `${cantidad(fila.cantidad)} ${fila.unidad}`, alignment: 'right' },
      { text: monto(fila.precioCentavos), alignment: 'right' },
      { text: monto(fila.totalCentavos), alignment: 'right' },
    ]),
    [
      { text: 'TOTAL', bold: true, colSpan: 3 },
      {},
      {},
      { text: monto(comprobante.totalCentavos), bold: true, alignment: 'right' },
    ],
  ]

  const contenido: Array<Record<string, unknown>> = [
    encabezadoEmpresa([
      { text: EMPRESA.tituloDocumento, bold: true, fontSize: 9 },
      {
        text: numeroComprobanteVisible(comprobante, opciones.numeroTexto),
        bold: true,
        fontSize: 14,
        margin: [0, 2, 0, 2],
      },
      { text: fechaHora(comprobante.fecha), fontSize: 9 },
    ]),
  ]

  if (comprobante.estado === 'anulada') {
    contenido.push({
      text: comprobante.motivoAnulacion
        ? `ANULADA — ${comprobante.motivoAnulacion}`
        : 'ANULADA',
      bold: true,
      color: '#b42318',
      alignment: 'center',
      margin: [0, 8, 0, 0],
    })
  }

  contenido.push(
    {
      text: [
        { text: 'Nombre Proveedor: ' },
        { text: proveedor, bold: true },
      ],
      margin: [0, 12, 0, 8],
    },
    {
      table: {
        headerRows: 1,
        widths: ['*', 'auto', 'auto', 'auto'],
        body: cuerpoTabla,
      },
      layout: 'lightHorizontalLines',
    },
    {
      text: [
        { text: 'Pago: ' },
        { text: textoPagoComprobante(comprobante), bold: true },
      ],
      margin: [0, 10, 0, 0],
    },
    {
      stack: [
        { text: '________________________________', margin: [0, 36, 0, 0] },
        { text: 'Firma del comprador', fontSize: 9 },
      ],
    },
  )

  return {
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 40],
    defaultStyle: { font: 'Roboto', fontSize: 9 },
    content: contenido,
  }
}

/** Genera la hoja A4 réplica del talonario y la descarga como PDF. */
export async function descargarComprobantePdf(
  comprobante: Comprobante,
  materiales: Material[],
  opciones: OpcionesDescarga = {},
): Promise<void> {
  const pdfMake = await cargarPdfMake()
  const docDefinition = construirDocDefinition(comprobante, materiales, opciones)
  const buffer = await pdfMake.createPdf(docDefinition).getBuffer()
  const blob = new Blob([new Uint8Array(buffer)], { type: 'application/pdf' })
  descargarBlob(blob, opciones.nombreArchivo ?? nombreArchivoComprobante(comprobante, 'pdf'))
}
