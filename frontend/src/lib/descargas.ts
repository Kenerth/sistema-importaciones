import type { Comprobante, Material } from '@/data/mock'
import { cantidadDeCompraItem, materialPorId, numeroDocumento } from '@sistema/shared'

/** Nombre de archivo del comprobante: factura-00009, venta-V-00002 o factura-T-00003. */
export function nombreArchivoComprobante(
  comprobante: Comprobante,
  extension: 'csv' | 'pdf',
): string {
  if (comprobante.tipo === 'venta') {
    return `venta-${numeroDocumento('venta', comprobante.numero)}.${extension}`
  }
  return `factura-${numeroDocumento('compra', comprobante.numero, comprobante.origen)}.${extension}`
}

/** Descarga el comprobante como CSV con BOM (Excel lo abre directo). */
export function descargarComprobanteCsv(
  comprobante: Comprobante,
  materiales: Material[],
  nombreArchivo: string,
): void {
  const filas: string[][] = [['Material', 'Libras', 'Precio', 'Total']]

  if (comprobante.tipo === 'compra') {
    for (const item of comprobante.items) {
      const nombre = materialPorId(materiales, item.materialId)?.nombre ?? item.materialId
      const cantidad = cantidadDeCompraItem(item)
      filas.push([
        nombre,
        String(cantidad),
        (item.precioCentavos / 100).toFixed(2),
        ((cantidad * item.precioCentavos) / 100).toFixed(2),
      ])
    }
  } else {
    for (const item of comprobante.items) {
      const nombre = materialPorId(materiales, item.materialId)?.nombre ?? item.materialId
      filas.push([
        nombre,
        String(item.cantidad),
        (item.precioCentavos / 100).toFixed(2),
        ((item.cantidad * item.precioCentavos) / 100).toFixed(2),
      ])
    }
  }

  filas.push(['TOTAL', '', '', (comprobante.totalCentavos / 100).toFixed(2)])

  const texto = '\uFEFF' + filas.map((f) => f.join(';')).join('\r\n')
  const blob = new Blob([texto], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombreArchivo
  document.body.appendChild(enlace)
  enlace.click()
  document.body.removeChild(enlace)
  URL.revokeObjectURL(url)
}
