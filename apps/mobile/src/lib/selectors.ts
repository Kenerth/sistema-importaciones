import type { MovimientoAnticipo } from '@sistema/shared'
import { saldoAnticipo, totalCentavos } from '@sistema/shared'
import type {
  FacturaDto,
  InventarioMovimientoDto,
  MaterialDto,
  PrecioDto,
  ProveedorDto,
} from '../api/types'

export type PrecioOrigen = 'propio' | 'general'

export interface PrecioVigente {
  precioCentavos: number | null
  origen: PrecioOrigen | null
}

export interface FilaFactura {
  nombre: string
  cantidad: number
  unidad: string
  precioCentavos: number
  subtotalCentavos: number
}

function fechaPrecio(precio: PrecioDto): string {
  return precio.vigenteDesde ?? precio.creadoEn ?? ''
}

function esMasReciente(candidate: PrecioDto, current: PrecioDto): boolean {
  const byVigente = fechaPrecio(candidate).localeCompare(fechaPrecio(current))
  if (byVigente !== 0) return byVigente > 0
  const byCreado = (candidate.creadoEn ?? '').localeCompare(current.creadoEn ?? '')
  return byCreado >= 0
}

function ultimoPrecio(
  precios: PrecioDto[],
  clienteId: string,
  materialId: string,
): PrecioDto | null {
  let best: PrecioDto | null = null
  for (const precio of precios) {
    if (precio.clienteId !== clienteId || precio.materialId !== materialId) continue
    if (!best || esMasReciente(precio, best)) best = precio
  }
  return best
}

export function getGeneralProvider(proveedores: ProveedorDto[]): ProveedorDto | undefined {
  return proveedores.find((proveedor) => proveedor.esGeneral)
}

export function getBranchProvider(proveedores: ProveedorDto[]): ProveedorDto | undefined {
  return proveedores.find((proveedor) => proveedor.esSucursal)
}

export function filterClientes(proveedores: ProveedorDto[], busqueda: string): ProveedorDto[] {
  const query = busqueda.trim().toLowerCase()
  return proveedores.filter((proveedor) => {
    if (proveedor.esSucursal) return false
    if (query === '') return true
    return proveedor.nombre.toLowerCase().includes(query)
  })
}

/** Effective price for a client, without making the branch inherit the general list. */
export function precioVigente(
  precios: PrecioDto[],
  proveedor: ProveedorDto,
  materialId: string,
  generalId: string,
): PrecioVigente {
  const own = ultimoPrecio(precios, proveedor.id, materialId)
  if (proveedor.esGeneral) {
    return own
      ? { precioCentavos: own.precioCentavos, origen: 'general' }
      : { precioCentavos: null, origen: null }
  }
  if (own) return { precioCentavos: own.precioCentavos, origen: 'propio' }
  if (proveedor.esSucursal) return { precioCentavos: null, origen: null }
  const general = ultimoPrecio(precios, generalId, materialId)
  return general
    ? { precioCentavos: general.precioCentavos, origen: 'general' }
    : { precioCentavos: null, origen: null }
}

export function saldoDeCliente(anticipos: MovimientoAnticipo[], clienteId: string): number {
  return saldoAnticipo(anticipos, clienteId)
}

export function facturasVisibles(facturas: FacturaDto[], busqueda: string): FacturaDto[] {
  const query = busqueda.trim().toLowerCase()
  return facturas
    .filter((factura) => {
      if (factura.tipo === 'compra' && factura.origen === 'sucursal') return false
      if (query === '') return true
      const texto = [
        factura.numeroDocumento ?? '',
        factura.codigo ?? '',
        String(factura.numero),
        factura.tipo === 'compra' ? (factura.proveedorNombre ?? '') : 'venta',
        ...factura.items.map((item) => item.nombreMaterial ?? ''),
      ]
        .join(' ')
        .toLowerCase()
      return texto.includes(query)
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
}

export function filasFactura(factura: FacturaDto, materiales: MaterialDto[]): FilaFactura[] {
  return factura.items.map((item) => {
    const material = materiales.find((candidate) => candidate.id === item.materialId)
    const unidad = item.unidad ?? material?.unidad ?? 'lb'
    const cantidad = item.cantidad
    return {
      nombre: item.nombreMaterial ?? material?.nombre ?? item.materialId,
      cantidad,
      unidad,
      precioCentavos: item.precioCentavos,
      subtotalCentavos: item.subtotalCentavos ?? totalCentavos(cantidad, item.precioCentavos),
    }
  })
}

export function numeroDocumentoFactura(factura: FacturaDto): string {
  if (factura.numeroDocumento) return factura.numeroDocumento
  const relleno = String(factura.numero).padStart(5, '0')
  if (factura.tipo === 'venta') return `V-${relleno}`
  return factura.origen === 'sucursal' ? `T-${relleno}` : relleno
}

export function codigoFactura(factura: FacturaDto): string {
  if (factura.codigo) return factura.codigo
  if (factura.tipo === 'venta') return `Venta ${numeroDocumentoFactura(factura)}`
  if (factura.origen === 'sucursal') return `CrisMetal ${numeroDocumentoFactura(factura)}`
  return `Factura ${numeroDocumentoFactura(factura)}`
}

export function tituloMovimiento(movimiento: InventarioMovimientoDto): string {
  if (movimiento.clase === 'compra') {
    return `${movimiento.referencia} · compra a ${movimiento.contraparte}`
  }
  if (movimiento.clase === 'venta') return `${movimiento.referencia} · salida por venta`
  if (movimiento.clase === 'inicial') {
    return movimiento.motivo ? `Inventario inicial · ${movimiento.motivo}` : 'Inventario inicial'
  }
  const ref = movimiento.referencia.startsWith('Factura ')
    ? movimiento.referencia.replace('Factura ', 'la factura ')
    : movimiento.referencia
  return `Anulación de ${ref} · ${movimiento.contraparte}`
}
