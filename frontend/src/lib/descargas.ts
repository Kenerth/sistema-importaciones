import type { Comprobante, Material } from '@/data/mock'
import {
  cantidadDeCompraItem,
  materialPorId,
  monto,
  numeroDocumento,
  totalCentavos,
} from '@sistema/shared'

export type ExtensionDescarga = 'pdf' | 'xlsx'

export interface OpcionesDescarga {
  /** Nombre de archivo explícito (p. ej. para un borrador). */
  nombreArchivo?: string
  /** Reemplaza el número visible en el documento (p. ej. "BORRADOR"). */
  numeroTexto?: string
}

/** Nombre de archivo del comprobante: factura-00009, venta-V-00002 o CrisMetal-T-00003. */
export function nombreArchivoComprobante(
  comprobante: Comprobante,
  extension: ExtensionDescarga,
): string {
  if (comprobante.tipo === 'venta') {
    return `venta-${numeroDocumento('venta', comprobante.numero)}.${extension}`
  }
  if (comprobante.origen === 'sucursal') {
    return `CrisMetal-${numeroDocumento('compra', comprobante.numero, 'sucursal')}.${extension}`
  }
  return `factura-${numeroDocumento('compra', comprobante.numero)}.${extension}`
}

/** Número visible en la hoja: "N° 00009", "N° V-00002" o "N° T-00003". */
export function numeroComprobanteVisible(comprobante: Comprobante, override?: string): string {
  if (override) return override
  if (comprobante.tipo === 'venta') return `N° ${numeroDocumento('venta', comprobante.numero)}`
  return `N° ${numeroDocumento('compra', comprobante.numero, comprobante.origen)}`
}

/** Nombre de archivo de una vista previa que todavía no se emite. */
export function nombreArchivoBorrador(
  sucursal: boolean,
  extension: ExtensionDescarga,
): string {
  return `${sucursal ? 'CrisMetal' : 'factura'}-borrador.${extension}`
}

export interface FilaComprobante {
  nombre: string
  cantidad: number
  unidad: string
  precioCentavos: number
  totalCentavos: number
}

/** Filas del comprobante con pesos de hasta un decimal y centavos enteros (sin aritmética flotante). */
export function filasComprobante(
  comprobante: Comprobante,
  materiales: Material[],
): FilaComprobante[] {
  if (comprobante.tipo === 'compra') {
    return comprobante.items.map((item) => {
      const material = materialPorId(materiales, item.materialId)
      const cantidad = cantidadDeCompraItem(item)
      return {
        nombre: material?.nombre ?? item.materialId,
        cantidad,
        unidad: material?.unidad ?? 'lb',
        precioCentavos: item.precioCentavos,
        totalCentavos: totalCentavos(cantidad, item.precioCentavos),
      }
    })
  }
  return comprobante.items.map((item) => {
    const material = materialPorId(materiales, item.materialId)
    return {
      nombre: material?.nombre ?? item.materialId,
      cantidad: item.cantidad,
      unidad: material?.unidad ?? 'lb',
      precioCentavos: item.precioCentavos,
      totalCentavos: totalCentavos(item.cantidad, item.precioCentavos),
    }
  })
}

/** Línea de pago visible del comprobante, en córdobas nicaragüenses. */
export function textoPagoComprobante(comprobante: Comprobante): string {
  if (comprobante.tipo === 'compra') {
    if (comprobante.origen === 'sucursal') return 'a cuenta de la sucursal'
    const anticipo = comprobante.anticipoAplicadoCentavos ?? 0
    if (anticipo > 0) {
      return `anticipo ${monto(anticipo)} + efectivo ${monto(comprobante.totalCentavos - anticipo)}`
    }
  }
  return 'efectivo'
}

/** Convierte centavos enteros al valor numérico de una celda de Excel. */
export function centavosANumeroExcel(centavos: number): number {
  return Math.round(centavos) / 100
}

/** Dispara la descarga de un blob en el navegador/WebView. */
export function descargarBlob(blob: Blob, nombreArchivo: string): void {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombreArchivo
  document.body.appendChild(enlace)
  enlace.click()
  document.body.removeChild(enlace)
  URL.revokeObjectURL(url)
}
