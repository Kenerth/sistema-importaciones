import { EMPRESA, type Comprobante, type Material } from '@/data/mock'
import { fechaHora } from '@sistema/shared'
import {
  centavosANumeroExcel,
  descargarBlob,
  filasComprobante,
  nombreArchivoComprobante,
  numeroComprobanteVisible,
  textoPagoComprobante,
  type OpcionesDescarga,
} from './descargas'

type ExcelJsModule = typeof import('exceljs')

async function cargarExcelJs(): Promise<ExcelJsModule> {
  const modulo = await import('exceljs')
  const conDefault = modulo as ExcelJsModule & { default?: ExcelJsModule }
  return conDefault.default ?? modulo
}

function bordeFino() {
  return {
    top: { style: 'thin' as const, color: { argb: 'FF9E9E9E' } },
    left: { style: 'thin' as const, color: { argb: 'FF9E9E9E' } },
    bottom: { style: 'thin' as const, color: { argb: 'FF9E9E9E' } },
    right: { style: 'thin' as const, color: { argb: 'FF9E9E9E' } },
  }
}

function bytesDeBuffer(buffer: ArrayBuffer | ArrayBufferView): Uint8Array<ArrayBuffer> {
  const copia = new Uint8Array(buffer.byteLength)
  copia.set(
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer.buffer as ArrayBuffer, buffer.byteOffset, buffer.byteLength),
  )
  return copia
}

/** Genera el comprobante en Excel (.xlsx) con encabezado, columnas y totales. */
export async function descargarComprobanteExcel(
  comprobante: Comprobante,
  materiales: Material[],
  opciones: OpcionesDescarga = {},
): Promise<void> {
  const ExcelJS = await cargarExcelJs()
  const filas = filasComprobante(comprobante, materiales)
  const proveedor = comprobante.tipo === 'compra' ? comprobante.proveedorNombre : '—'

  const workbook = new ExcelJS.Workbook()
  workbook.creator = EMPRESA.nombre
  workbook.created = new Date(comprobante.fecha)
  const hoja = workbook.addWorksheet('Comprobante')
  hoja.getColumn(1).width = 32
  hoja.getColumn(2).width = 14
  hoja.getColumn(3).width = 16
  hoja.getColumn(4).width = 18

  hoja.addRow([EMPRESA.nombre])
  hoja.mergeCells('A1:D1')
  hoja.getCell('A1').font = { bold: true, size: 14 }

  hoja.addRow([EMPRESA.linea])
  hoja.mergeCells('A2:D2')

  hoja.addRow([EMPRESA.direccion])
  hoja.mergeCells('A3:D3')
  hoja.getCell('A3').alignment = { wrapText: true }

  hoja.addRow([`Cel.: ${EMPRESA.telefonos}`])
  hoja.mergeCells('A4:D4')

  hoja.addRow([])

  hoja.addRow([EMPRESA.tituloDocumento])
  hoja.mergeCells('A6:D6')
  hoja.getCell('A6').font = { bold: true, size: 11 }

  const filaNumero = hoja.addRow([
    'N.º',
    numeroComprobanteVisible(comprobante, opciones.numeroTexto),
    'Fecha',
    fechaHora(comprobante.fecha),
  ])
  filaNumero.getCell(1).font = { bold: true }
  filaNumero.getCell(2).font = { bold: true }
  filaNumero.getCell(3).font = { bold: true }

  const filaProveedor = hoja.addRow(['Proveedor', proveedor, '', ''])
  hoja.mergeCells(filaProveedor.number, 2, filaProveedor.number, 4)
  filaProveedor.getCell(1).font = { bold: true }

  if (comprobante.estado === 'anulada') {
    const filaEstado = hoja.addRow([
      'Estado',
      'ANULADA',
      comprobante.motivoAnulacion ?? '',
      '',
    ])
    hoja.mergeCells(filaEstado.number, 3, filaEstado.number, 4)
    filaEstado.getCell(1).font = { bold: true }
    filaEstado.getCell(2).font = { bold: true, color: { argb: 'FFB42318' } }
  }

  hoja.addRow([])

  const filaEncabezado = hoja.addRow(['Material', 'Libras', 'Precio', 'Total'])
  for (const columna of [1, 2, 3, 4]) {
    const celda = filaEncabezado.getCell(columna)
    celda.font = { bold: true }
    celda.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE7E6E6' },
    }
    celda.border = bordeFino()
    celda.alignment = { horizontal: columna === 1 ? 'left' : 'right' }
  }

  for (const fila of filas) {
    const row = hoja.addRow([
      fila.nombre,
      fila.cantidad,
      centavosANumeroExcel(fila.precioCentavos),
      centavosANumeroExcel(fila.totalCentavos),
    ])
    for (const columna of [1, 2, 3, 4]) {
      row.getCell(columna).border = bordeFino()
    }
    row.getCell(2).alignment = { horizontal: 'right' }
    row.getCell(2).numFmt = '#,##0'
    row.getCell(3).alignment = { horizontal: 'right' }
    row.getCell(3).numFmt = '"C$" #,##0.00'
    row.getCell(4).alignment = { horizontal: 'right' }
    row.getCell(4).numFmt = '"C$" #,##0.00'
  }

  const filaTotal = hoja.addRow([
    'TOTAL',
    '',
    '',
    centavosANumeroExcel(comprobante.totalCentavos),
  ])
  for (const columna of [1, 2, 3, 4]) {
    const celda = filaTotal.getCell(columna)
    celda.font = { bold: true }
    celda.border = bordeFino()
  }
  hoja.mergeCells(filaTotal.number, 1, filaTotal.number, 3)
  filaTotal.getCell(4).alignment = { horizontal: 'right' }
  filaTotal.getCell(4).numFmt = '"C$" #,##0.00'

  const filaPago = hoja.addRow(['Pago', textoPagoComprobante(comprobante), '', ''])
  hoja.mergeCells(filaPago.number, 2, filaPago.number, 4)
  filaPago.getCell(1).font = { bold: true }

  const buffer = await workbook.xlsx.writeBuffer()
  const bytes = bytesDeBuffer(buffer as unknown as ArrayBuffer | ArrayBufferView)
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  descargarBlob(blob, opciones.nombreArchivo ?? nombreArchivoComprobante(comprobante, 'xlsx'))
}
