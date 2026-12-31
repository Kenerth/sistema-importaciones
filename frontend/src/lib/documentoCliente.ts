import { EMPRESA } from '@/data/mock'
import {
  fechaHora,
  monto,
  movimientosAnticipoDe,
  movimientosPrestamoDe,
  numeroDocumento,
  precioEfectivo,
  saldoAnticipo,
  saldoPrestamo,
} from '@sistema/shared'
import type {
  Material,
  MovimientoAnticipo,
  MovimientoPrestamo,
  Precio,
  Proveedor,
} from '@sistema/shared'
import { centavosANumeroExcel, descargarBlob, type ExtensionDescarga } from './descargas'
import { cargarPdfMake, encabezadoEmpresa } from './pdfDocumento'

/** Contenido de la ficha del cliente que se incluye en la impresión. */
export interface OpcionesDocumentoCliente {
  precios: boolean
  anticipos: boolean
  prestamos: boolean
}

export interface FilaPrecioCliente {
  materialId: string
  nombre: string
  unidad: string
  precioCentavos: number | null
  origen: 'propio' | 'general'
}

export interface FilaMovimientoCliente {
  fecha: string
  descripcion: string
  montoCentavos: number
  signo: '+' | '−'
}

export interface SeccionPrecios {
  filas: FilaPrecioCliente[]
}

export interface SeccionAnticipos {
  saldoCentavos: number
  movimientos: FilaMovimientoCliente[]
}

export interface SeccionPrestamos {
  deudaCentavos: number
  movimientos: FilaMovimientoCliente[]
}

export interface DocumentoCliente {
  cliente: Proveedor
  secciones: {
    precios?: SeccionPrecios
    anticipos?: SeccionAnticipos
    prestamos?: SeccionPrestamos
  }
}

export interface DatosDocumentoCliente {
  materiales: Material[]
  precios: Precio[]
  anticipos: MovimientoAnticipo[]
  prestamos: MovimientoPrestamo[]
}

type HojaExcel = import('exceljs').Worksheet

const FORMATO_MONEDA = '"C$" #,##0.00'

/** Slug ascii en minúsculas del nombre del cliente; `cliente` si no queda nada usable. */
function slugCliente(nombre: string): string {
  const slug = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug === '' ? 'cliente' : slug
}

/** Nombre de archivo de la ficha: precios-rosa-perez.pdf / .xlsx. */
export function nombreArchivoCliente(cliente: Proveedor, extension: ExtensionDescarga): string {
  return `precios-${slugCliente(cliente.nombre)}.${extension}`
}

function filaPrecio(
  cliente: Proveedor,
  material: Material,
  precios: Precio[],
): FilaPrecioCliente {
  const esPropio =
    !cliente.esGeneral &&
    precios.some((p) => p.clienteId === cliente.id && p.materialId === material.id)
  return {
    materialId: material.id,
    nombre: material.nombre,
    unidad: material.unidad,
    precioCentavos: precioEfectivo(precios, cliente.id, material.id),
    origen: esPropio ? 'propio' : 'general',
  }
}

function descripcionAnticipo(movimiento: MovimientoAnticipo): string {
  const factura = numeroDocumento('compra', movimiento.facturaNumero ?? 0)
  const base =
    movimiento.tipo === 'entrega'
      ? 'Anticipo entregado'
      : movimiento.tipo === 'reverso'
        ? `Devuelto por anulación de la factura ${factura}`
        : `Aplicado a la factura ${factura}`
  return movimiento.nota ? `${base} · ${movimiento.nota}` : base
}

function descripcionPrestamo(movimiento: MovimientoPrestamo): string {
  const factura = numeroDocumento('compra', movimiento.facturaNumero ?? 0)
  const base =
    movimiento.tipo === 'prestamo'
      ? 'Préstamo entregado'
      : movimiento.tipo === 'reverso'
        ? `Devuelto por anulación de la factura ${factura}`
        : `Abonado desde la factura ${factura}`
  return movimiento.nota ? `${base} · ${movimiento.nota}` : base
}

/** Secciones de la ficha del cliente seleccionado según lo que se marcó para imprimir. */
export function construirDocumentoCliente(
  cliente: Proveedor,
  datos: DatosDocumentoCliente,
  opciones: OpcionesDocumentoCliente,
): DocumentoCliente {
  const secciones: DocumentoCliente['secciones'] = {}

  if (opciones.precios) {
    secciones.precios = {
      filas: datos.materiales.map((m) => filaPrecio(cliente, m, datos.precios)),
    }
  }

  if (opciones.anticipos) {
    secciones.anticipos = {
      saldoCentavos: saldoAnticipo(datos.anticipos, cliente.id),
      movimientos: movimientosAnticipoDe(datos.anticipos, cliente.id).map((mv) => ({
        fecha: mv.fecha,
        descripcion: descripcionAnticipo(mv),
        montoCentavos: mv.montoCentavos,
        signo: mv.tipo === 'aplicacion' ? '−' : '+',
      })),
    }
  }

  if (opciones.prestamos) {
    secciones.prestamos = {
      deudaCentavos: saldoPrestamo(datos.prestamos, cliente.id),
      movimientos: movimientosPrestamoDe(datos.prestamos, cliente.id).map((mv) => ({
        fecha: mv.fecha,
        descripcion: descripcionPrestamo(mv),
        montoCentavos: mv.montoCentavos,
        signo: mv.tipo === 'abono' ? '−' : '+',
      })),
    }
  }

  return { cliente, secciones }
}

function tablaMovimientosPdf(movimientos: FilaMovimientoCliente[]): Record<string, unknown> {
  return {
    table: {
      headerRows: 1,
      widths: ['auto', '*', 'auto'],
      body: [
        [
          { text: 'FECHA', bold: true },
          { text: 'MOVIMIENTO', bold: true },
          { text: 'MONTO', bold: true, alignment: 'right' },
        ],
        ...movimientos.map((mv) => [
          { text: fechaHora(mv.fecha) },
          { text: mv.descripcion },
          { text: `${mv.signo}${monto(mv.montoCentavos)}`, alignment: 'right' },
        ]),
      ],
    },
    layout: 'lightHorizontalLines',
  }
}

function resumenPdf(etiqueta: string, centavos: number): Record<string, unknown> {
  return {
    text: [
      { text: `${etiqueta}: ` },
      { text: monto(centavos), bold: true },
    ],
    margin: [0, 8, 0, 0],
  }
}

/** Hoja A4 con los precios y saldos del cliente seleccionado. */
export function construirDocCliente(
  documento: DocumentoCliente,
  generadoEn: string,
): Record<string, unknown> {
  const cliente = documento.cliente
  const contenido: Array<Record<string, unknown>> = [
    encabezadoEmpresa([
      { text: 'PRECIOS Y SALDOS DEL CLIENTE', bold: true, fontSize: 9 },
      { text: cliente.nombre, bold: true, fontSize: 14, margin: [0, 2, 0, 2] },
      { text: fechaHora(generadoEn), fontSize: 9 },
    ]),
    {
      text: [
        { text: 'Cliente: ' },
        { text: cliente.nombre, bold: true },
      ],
      margin: [0, 12, 0, 0],
    },
  ]

  if (cliente.telefono) {
    contenido.push({ text: `Teléfono: ${cliente.telefono}`, fontSize: 9, margin: [0, 2, 0, 0] })
  }
  if (cliente.notas) {
    contenido.push({ text: cliente.notas, fontSize: 9, margin: [0, 2, 0, 0] })
  }

  const { precios, anticipos, prestamos } = documento.secciones

  if (precios) {
    contenido.push(
      { text: 'Precios', bold: true, fontSize: 11, margin: [0, 14, 0, 6] },
      {
        table: {
          headerRows: 1,
          widths: ['*', 'auto', 'auto', 'auto'],
          body: [
            [
              { text: 'MATERIAL', bold: true },
              { text: 'UNIDAD', bold: true, alignment: 'right' },
              { text: 'PRECIO', bold: true, alignment: 'right' },
              { text: 'ORIGEN', bold: true, alignment: 'right' },
            ],
            ...precios.filas.map((fila) => [
              { text: fila.nombre },
              { text: fila.unidad, alignment: 'right' },
              {
                text: fila.precioCentavos === null ? 'Sin precio' : monto(fila.precioCentavos),
                alignment: 'right',
              },
              { text: fila.origen === 'propio' ? 'Propio' : 'General', alignment: 'right' },
            ]),
          ],
        },
        layout: 'lightHorizontalLines',
      },
    )
  }

  if (anticipos) {
    contenido.push({ text: 'Anticipos', bold: true, fontSize: 11, margin: [0, 14, 0, 6] })
    if (anticipos.movimientos.length > 0) {
      contenido.push(tablaMovimientosPdf(anticipos.movimientos))
    }
    contenido.push(resumenPdf('Saldo de anticipo', anticipos.saldoCentavos))
  }

  if (prestamos) {
    contenido.push({ text: 'Préstamos', bold: true, fontSize: 11, margin: [0, 14, 0, 6] })
    if (prestamos.movimientos.length > 0) {
      contenido.push(tablaMovimientosPdf(prestamos.movimientos))
    }
    contenido.push(resumenPdf('Deuda por préstamo', prestamos.deudaCentavos))
  }

  return {
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 40],
    defaultStyle: { font: 'Roboto', fontSize: 9 },
    content: contenido,
  }
}

/** Genera la ficha del cliente en PDF y la descarga. */
export async function descargarClientePdf(
  cliente: Proveedor,
  datos: DatosDocumentoCliente,
  opciones: OpcionesDocumentoCliente,
): Promise<void> {
  const pdfMake = await cargarPdfMake()
  const documento = construirDocumentoCliente(cliente, datos, opciones)
  const docDefinition = construirDocCliente(documento, new Date().toISOString())
  const buffer = await pdfMake.createPdf(docDefinition).getBuffer()
  const blob = new Blob([new Uint8Array(buffer)], { type: 'application/pdf' })
  descargarBlob(blob, nombreArchivoCliente(cliente, 'pdf'))
}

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

function agregarTituloExcel(hoja: HojaExcel, texto: string) {
  const fila = hoja.addRow([texto])
  hoja.mergeCells(fila.number, 1, fila.number, 4)
  fila.getCell(1).font = { bold: true, size: 11 }
  return fila
}

function agregarEncabezadoExcel(hoja: HojaExcel, columnas: string[]) {
  const fila = hoja.addRow(columnas)
  for (const columna of [1, 2, 3, 4]) {
    const celda = fila.getCell(columna)
    celda.font = { bold: true }
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7E6E6' } }
    celda.border = bordeFino()
    celda.alignment = { horizontal: columna === 1 ? 'left' : 'right' }
  }
  return fila
}

function agregarResumenExcel(hoja: HojaExcel, etiqueta: string, centavos: number) {
  const fila = hoja.addRow([etiqueta, '', '', centavosANumeroExcel(centavos)])
  hoja.mergeCells(fila.number, 1, fila.number, 3)
  for (const columna of [1, 2, 3, 4]) {
    const celda = fila.getCell(columna)
    celda.font = { bold: true }
    celda.border = bordeFino()
  }
  fila.getCell(4).alignment = { horizontal: 'right' }
  fila.getCell(4).numFmt = FORMATO_MONEDA
}

function agregarMovimientosExcel(hoja: HojaExcel, movimientos: FilaMovimientoCliente[]) {
  agregarEncabezadoExcel(hoja, ['Fecha', 'Movimiento', '', 'Monto'])
  hoja.mergeCells(hoja.lastRow!.number, 2, hoja.lastRow!.number, 3)
  for (const mv of movimientos) {
    const montoConSigno = mv.signo === '−' ? -mv.montoCentavos : mv.montoCentavos
    const fila = hoja.addRow([
      fechaHora(mv.fecha),
      mv.descripcion,
      '',
      centavosANumeroExcel(montoConSigno),
    ])
    hoja.mergeCells(fila.number, 2, fila.number, 3)
    for (const columna of [1, 2, 3, 4]) {
      fila.getCell(columna).border = bordeFino()
    }
    fila.getCell(1).alignment = { wrapText: true }
    fila.getCell(2).alignment = { wrapText: true }
    fila.getCell(4).alignment = { horizontal: 'right' }
    fila.getCell(4).numFmt = FORMATO_MONEDA
  }
}

/** Genera la ficha del cliente en Excel (.xlsx) y la descarga. */
export async function descargarClienteExcel(
  cliente: Proveedor,
  datos: DatosDocumentoCliente,
  opciones: OpcionesDocumentoCliente,
): Promise<void> {
  const ExcelJS = await cargarExcelJs()
  const documento = construirDocumentoCliente(cliente, datos, opciones)
  const generadoEn = new Date().toISOString()

  const workbook = new ExcelJS.Workbook()
  workbook.creator = EMPRESA.nombre
  workbook.created = new Date(generadoEn)
  const hoja = workbook.addWorksheet('Cliente')
  hoja.getColumn(1).width = 32
  hoja.getColumn(2).width = 24
  hoja.getColumn(3).width = 18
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

  hoja.addRow(['PRECIOS Y SALDOS DEL CLIENTE'])
  hoja.mergeCells('A6:D6')
  hoja.getCell('A6').font = { bold: true, size: 11 }

  const filaCliente = hoja.addRow(['Cliente', cliente.nombre, '', ''])
  hoja.mergeCells(filaCliente.number, 2, filaCliente.number, 4)
  filaCliente.getCell(1).font = { bold: true }

  if (cliente.telefono) {
    const filaTelefono = hoja.addRow(['Teléfono', cliente.telefono, '', ''])
    hoja.mergeCells(filaTelefono.number, 2, filaTelefono.number, 4)
    filaTelefono.getCell(1).font = { bold: true }
  }
  if (cliente.notas) {
    const filaNotas = hoja.addRow(['Notas', cliente.notas, '', ''])
    hoja.mergeCells(filaNotas.number, 2, filaNotas.number, 4)
    filaNotas.getCell(1).font = { bold: true }
  }

  const { precios, anticipos, prestamos } = documento.secciones

  if (precios) {
    hoja.addRow([])
    agregarTituloExcel(hoja, 'Precios')
    agregarEncabezadoExcel(hoja, ['Material', 'Unidad', 'Precio', 'Origen'])
    for (const filaPrecio of precios.filas) {
      const fila = hoja.addRow([
        filaPrecio.nombre,
        filaPrecio.unidad,
        filaPrecio.precioCentavos === null
          ? 'Sin precio'
          : centavosANumeroExcel(filaPrecio.precioCentavos),
        filaPrecio.origen === 'propio' ? 'Propio' : 'General',
      ])
      for (const columna of [1, 2, 3, 4]) {
        fila.getCell(columna).border = bordeFino()
      }
      fila.getCell(2).alignment = { horizontal: 'right' }
      fila.getCell(3).alignment = { horizontal: 'right' }
      fila.getCell(4).alignment = { horizontal: 'right' }
      if (filaPrecio.precioCentavos !== null) fila.getCell(3).numFmt = FORMATO_MONEDA
    }
  }

  if (anticipos) {
    hoja.addRow([])
    agregarTituloExcel(hoja, 'Anticipos')
    if (anticipos.movimientos.length > 0) {
      agregarMovimientosExcel(hoja, anticipos.movimientos)
    }
    agregarResumenExcel(hoja, 'Saldo de anticipo', anticipos.saldoCentavos)
  }

  if (prestamos) {
    hoja.addRow([])
    agregarTituloExcel(hoja, 'Préstamos')
    if (prestamos.movimientos.length > 0) {
      agregarMovimientosExcel(hoja, prestamos.movimientos)
    }
    agregarResumenExcel(hoja, 'Deuda por préstamo', prestamos.deudaCentavos)
  }

  const buffer = await workbook.xlsx.writeBuffer()
  const bytes = bytesDeBuffer(buffer as unknown as ArrayBuffer | ArrayBufferView)
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  descargarBlob(blob, nombreArchivoCliente(cliente, 'xlsx'))
}
