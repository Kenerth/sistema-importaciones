// Tipos de dominio del sistema (compartidos por escritorio, API y movil).

export type Unidad = 'lb' | 'kg'

export interface Material {
  id: string
  codigo: string
  nombre: string
  unidad: Unidad
}

export interface Proveedor {
  id: string
  nombre: string
  esGeneral?: boolean
  /** Verdadero para la sucursal (Tipitapa / CrisMetal): no es un cliente más. */
  esSucursal?: boolean
  telefono?: string
  notas?: string
}

/** Precio vigente de compra. `clienteId === 'general'` es la lista del cliente común. */
export interface Precio {
  clienteId: string
  materialId: string
  precioCentavos: number
}

export interface Pesada {
  id: string
  /** Libras (o la unidad del material) con hasta un decimal (p. ej. 0.5). */
  peso: number
  /** Tara con hasta un decimal (p. ej. 0.5 cuando se destara media libra). */
  tara: number
}

export interface CompraItem {
  materialId: string
  pesadas: Pesada[]
  /** Copia del precio aplicado: el comprobante no mira la lista al mostrarse. */
  precioCentavos: number
}

export interface VentaItem {
  materialId: string
  cantidad: number
  precioCentavos: number
}

/** Movimiento de anticipo de un cliente o de la sucursal. */
export interface MovimientoAnticipo {
  id: string
  clienteId: string
  fecha: string
  /** `reverso` devuelve lo aplicado cuando se anula una factura. */
  tipo: 'entrega' | 'aplicacion' | 'reverso'
  montoCentavos: number
  /** Número de la factura en la que se aplicó (solo en las aplicaciones). */
  facturaNumero?: number
  nota?: string
}

/** Movimiento de préstamo de un cliente: la empresa le presta dinero y él lo abona.
 *  `prestamo` suma deuda; `abono` la baja; `reverso` devuelve lo abonado al anular la factura. */
export interface MovimientoPrestamo {
  id: string
  clienteId: string
  fecha: string
  tipo: 'prestamo' | 'abono' | 'reverso'
  montoCentavos: number
  /** Factura desde la que se abonó (solo abono y reverso). */
  comprobanteId?: string
  facturaNumero?: number
  nota?: string
}

/** Movimiento de inventario que no sale de un comprobante (inventario inicial). */
export interface MovimientoAjuste {
  id: string
  materialId: string
  fecha: string
  cantidadGramos: number
  nota?: string
}

export interface ComprobanteCompra {
  id: string
  numero: number
  tipo: 'compra'
  fecha: string
  proveedorId: string
  proveedorNombre: string
  estado: 'vigente' | 'anulada'
  items: CompraItem[]
  totalCentavos: number
  motivoAnulacion?: string
  anuladoEn?: string
  corrigeA?: number
  reemplazadaPor?: number
  /** Parte del total pagada con el anticipo del cliente (el resto fue en efectivo). */
  anticipoAplicadoCentavos?: number
  /** `sucursal` = compra de la sucursal CrisMetal (serie T-, fuera de los clientes). */
  origen?: 'sucursal'
}

export interface ComprobanteVenta {
  id: string
  numero: number
  tipo: 'venta'
  fecha: string
  estado: 'vigente' | 'anulada'
  items: VentaItem[]
  totalCentavos: number
  motivoAnulacion?: string
  anuladoEn?: string
}

export type Comprobante = ComprobanteCompra | ComprobanteVenta
