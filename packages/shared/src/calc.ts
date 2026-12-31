import type {
  Comprobante,
  ComprobanteCompra,
  CompraItem,
  Material,
  MovimientoAjuste,
  MovimientoAnticipo,
  MovimientoPrestamo,
  Pesada,
  Precio,
  Unidad,
} from './types'
import { codigoDocumento, numeroDocumento } from './format'

/** 1 libra = 453.59237 gramos exactos (no 454). */
export const GRAMOS_POR_LIBRA = 453.59237

/** Id del proveedor-especial que representa a la sucursal (CrisMetal / Tipitapa). */
export const SUCURSAL_ID = 'sucursal'

export function nuevoId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Math.random().toString(36).slice(2, 12)
}

/** Redondea una cantidad en la unidad del material a un decimal (la balanza admite medios). */
export function redondearCantidad(n: number): number {
  const redondeado = Math.round(n * 10) / 10
  return redondeado === 0 ? 0 : redondeado
}

export function netoDePesada(p: Pesada): number {
  return Math.max(0, redondearCantidad(p.peso - p.tara))
}

export function cantidadDePesadas(pesadas: Pesada[]): number {
  return redondearCantidad(pesadas.reduce((acc, p) => acc + netoDePesada(p), 0))
}

export function cantidadDeCompraItem(item: CompraItem): number {
  return cantidadDePesadas(item.pesadas)
}

/** Total en centavos con half-up exacto: opera en décimas enteras (sin float). */
export function totalCentavos(cantidad: number, precioCentavos: number): number {
  const decimas = Math.round(cantidad * 10)
  return Math.floor((decimas * precioCentavos + 5) / 10)
}

export function aGramos(cantidad: number, unidad: Unidad): number {
  return Math.round(unidad === 'lb' ? cantidad * GRAMOS_POR_LIBRA : cantidad * 1000)
}

export function deGramos(gramos: number, unidad: Unidad): number {
  return unidad === 'lb' ? gramos / GRAMOS_POR_LIBRA : gramos / 1000
}

/** Precio que rige para un proveedor y un material: el propio del proveedor si existe,
 *  si no el general. La sucursal no hereda la lista general: tiene la suya.
 *  `null` cuando no hay ninguno. */
export function precioEfectivo(precios: Precio[], proveedorId: string, materialId: string): number | null {
  const propio = precios.find((p) => p.clienteId === proveedorId && p.materialId === materialId)
  if (propio) return propio.precioCentavos
  if (proveedorId === SUCURSAL_ID) return null
  const general = precios.find((p) => p.clienteId === 'general' && p.materialId === materialId)
  return general ? general.precioCentavos : null
}

export function materialPorId(materiales: Material[], id: string): Material | undefined {
  return materiales.find((m) => m.id === id)
}

/** Saldo de anticipo: entregas + reversos (anulaciones) − lo aplicado en facturas.
 *  Positivo = dinero entregado pendiente de material; negativo (en la sucursal) = a favor. */
export function saldoAnticipo(anticipos: MovimientoAnticipo[], clienteId: string): number {
  let saldo = 0
  for (const a of anticipos) {
    if (a.clienteId !== clienteId) continue
    saldo += a.tipo === 'aplicacion' ? -a.montoCentavos : a.montoCentavos
  }
  return saldo
}

export function movimientosAnticipoDe(
  anticipos: MovimientoAnticipo[],
  clienteId: string,
): MovimientoAnticipo[] {
  return anticipos
    .filter((a) => a.clienteId === clienteId)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
}

/** Solo los movimientos cargados a mano (entregas) se pueden editar o borrar;
 *  lo aplicado en una factura se corrige anulando la factura. */
export function esAnticipoEditable(movimiento: MovimientoAnticipo): boolean {
  return movimiento.tipo === 'entrega'
}

/** Deuda del cliente por préstamo: préstamos entregados + reversos (anulaciones) − abonos. */
export function saldoPrestamo(prestamos: MovimientoPrestamo[], clienteId: string): number {
  let saldo = 0
  for (const p of prestamos) {
    if (p.clienteId !== clienteId) continue
    saldo += p.tipo === 'abono' ? -p.montoCentavos : p.montoCentavos
  }
  return saldo
}

export function movimientosPrestamoDe(
  prestamos: MovimientoPrestamo[],
  clienteId: string,
): MovimientoPrestamo[] {
  return prestamos
    .filter((p) => p.clienteId === clienteId)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
}

/** Solo los préstamos cargados a mano se pueden editar o borrar; los abonos de una factura
 *  se corrigen anulando la factura. */
export function esPrestamoEditable(movimiento: MovimientoPrestamo): boolean {
  return movimiento.tipo === 'prestamo'
}

/** Lo abonado a préstamo desde una factura: sus abonos menos los reversos. */
export function abonadoAPrestamoDeFactura(
  prestamos: MovimientoPrestamo[],
  comprobanteId: string,
): number {
  let total = 0
  for (const p of prestamos) {
    if (p.comprobanteId !== comprobanteId) continue
    if (p.tipo === 'abono') total += p.montoCentavos
    else if (p.tipo === 'reverso') total -= p.montoCentavos
  }
  return total
}

/** Lo que una factura puede abonar a préstamo: su efectivo pendiente, sin pasar la deuda. */
export function abonoPrestamoAplicable(
  factura: Pick<ComprobanteCompra, 'totalCentavos' | 'anticipoAplicadoCentavos'>,
  abonado: number,
  deuda: number,
): number {
  const efectivo = factura.totalCentavos - (factura.anticipoAplicadoCentavos ?? 0) - abonado
  return Math.max(0, Math.min(efectivo, deuda))
}

export function nombreMaterial(materiales: Material[], id: string): string {
  return materialPorId(materiales, id)?.nombre ?? id
}

// ---------------------------------------------------------------------------
// Inventario: libro de movimientos derivado de los comprobantes.
// El stock NO es un contador: es la suma del libro.
// ---------------------------------------------------------------------------

export type ClaseMovimiento = 'compra' | 'venta' | 'anulacion-compra' | 'inicial'

export interface MovimientoInventario {
  id: string
  fecha: string
  materialId: string
  /** Firmado, en gramos: es lo que suma o resta el libro. */
  gramos: number
  /** Firmado, en la unidad del material, para mostrar. */
  cantidad: number
  unidad: Unidad
  /** Saldo (en la unidad del material) después de este movimiento. */
  saldo: number
  clase: ClaseMovimiento
  referencia: string
  contraparte: string
  motivo?: string
}

interface EventoLibro {
  fecha: string
  gramos: number
  clase: ClaseMovimiento
  referencia: string
  contraparte: string
  motivo?: string
}

/** Movimientos del material, del más nuevo al más viejo, con saldo acumulado.
 *  `ajustes` son los movimientos que no salen de un comprobante (inventario inicial). */
export function movimientosDeMaterial(
  comprobantes: Comprobante[],
  materialId: string,
  unidad: Unidad,
  ajustes: MovimientoAjuste[] = [],
): MovimientoInventario[] {
  const eventos: EventoLibro[] = []

  for (const ajuste of ajustes) {
    if (ajuste.materialId !== materialId || ajuste.cantidadGramos === 0) continue
    eventos.push({
      fecha: ajuste.fecha,
      gramos: ajuste.cantidadGramos,
      clase: 'inicial',
      referencia: 'Inventario inicial',
      contraparte: '',
      motivo: ajuste.nota,
    })
  }

  for (const c of comprobantes) {
    if (c.tipo === 'compra') {
      for (const item of c.items) {
        if (item.materialId !== materialId) continue
        const cantidad = cantidadDeCompraItem(item)
        if (cantidad <= 0) continue
        const gramos = aGramos(cantidad, unidad)
        eventos.push({
          fecha: c.fecha,
          gramos,
          clase: 'compra',
          referencia: codigoDocumento(c),
          contraparte: c.proveedorNombre,
        })
        if (c.estado === 'anulada') {
          eventos.push({
            fecha: c.anuladoEn ?? c.fecha,
            gramos: -gramos,
            clase: 'anulacion-compra',
            referencia: codigoDocumento(c),
            contraparte: c.proveedorNombre,
            motivo: c.motivoAnulacion,
          })
        }
      }
    } else {
      for (const item of c.items) {
        if (item.materialId !== materialId) continue
        if (item.cantidad <= 0) continue
        eventos.push({
          fecha: c.fecha,
          gramos: -aGramos(item.cantidad, unidad),
          clase: 'venta',
          referencia: codigoDocumento(c),
          contraparte: 'Venta de material',
        })
      }
    }
  }

  eventos.sort((a, b) => a.fecha.localeCompare(b.fecha))

  let saldoGramos = 0
  const movimientos: MovimientoInventario[] = eventos.map((e, i) => {
    saldoGramos += e.gramos
    return {
      id: `${materialId}-${i}`,
      fecha: e.fecha,
      materialId,
      gramos: e.gramos,
      cantidad: redondearCantidad(deGramos(e.gramos, unidad)),
      unidad,
      saldo: redondearCantidad(deGramos(saldoGramos, unidad)),
      clase: e.clase,
      referencia: e.referencia,
      contraparte: e.contraparte,
      motivo: e.motivo,
    }
  })

  return movimientos.reverse()
}

/** Stock actual del material: suma del libro, en la unidad del material. */
export function stockDeMaterial(
  comprobantes: Comprobante[],
  materialId: string,
  unidad: Unidad,
  ajustes: MovimientoAjuste[] = [],
): number {
  const movimientos = movimientosDeMaterial(comprobantes, materialId, unidad, ajustes)
  const gramos = movimientos.reduce((acc, m) => acc + m.gramos, 0)
  return redondearCantidad(deGramos(gramos, unidad))
}

/** Promedio ponderado de lo pagado en compras de la empresa en un rango.
 *  Excluye la sucursal (CrisMetal) y las facturas anuladas. */
export function promedioCompraEnRango(
  comprobantes: Comprobante[],
  materialId: string,
  unidad: Unidad,
  desde: string,
  hasta: string,
): { precioCentavos: number | null; cantidad: number; invertidoCentavos: number } {
  let cantidadTotal = 0
  let invertido = 0
  for (const c of comprobantes) {
    if (c.tipo !== 'compra' || c.estado !== 'vigente' || c.origen === 'sucursal') continue
    if (c.fecha < desde || c.fecha >= hasta) continue
    for (const item of c.items) {
      if (item.materialId !== materialId) continue
      const cantidad = cantidadDeCompraItem(item)
      if (cantidad <= 0) continue
      cantidadTotal += aGramos(cantidad, unidad)
      invertido += totalCentavos(cantidad, item.precioCentavos)
    }
  }
  const cantidad = redondearCantidad(deGramos(cantidadTotal, unidad))
  return {
    precioCentavos: cantidad > 0 ? Math.round(invertido / cantidad) : null,
    cantidad,
    invertidoCentavos: invertido,
  }
}

/** Centavos invertidos en compras vigentes dentro de un rango de fechas [desde, hasta). */
export function invertidoEnRango(comprobantes: Comprobante[], desde: string, hasta: string): number {
  return comprobantes
    .filter((c) => c.tipo === 'compra' && c.estado === 'vigente' && c.fecha >= desde && c.fecha < hasta)
    .reduce((acc, c) => acc + c.totalCentavos, 0)
}

/** Ventas registradas dentro de un rango de fechas [desde, hasta). */
export function ventasEnRango(comprobantes: Comprobante[], desde: string, hasta: string): number {
  return comprobantes
    .filter((c) => c.tipo === 'venta' && c.fecha >= desde && c.fecha < hasta)
    .reduce((acc, c) => acc + c.totalCentavos, 0)
}

/** Gramos comprados (vigentes) de un material dentro de un rango. */
export function gramosCompradosEnRango(
  comprobantes: Comprobante[],
  materialId: string,
  unidad: Unidad,
  desde: string,
  hasta: string,
): number {
  let gramos = 0
  for (const c of comprobantes) {
    if (c.tipo !== 'compra' || c.estado !== 'vigente') continue
    if (c.fecha < desde || c.fecha >= hasta) continue
    for (const item of c.items) {
      if (item.materialId !== materialId) continue
      gramos += aGramos(cantidadDeCompraItem(item), unidad)
    }
  }
  return gramos
}

export function redondearUnidad(gramos: number, unidad: Unidad): number {
  return redondearCantidad(deGramos(gramos, unidad))
}

export function etiquetaVenta(numero: number): string {
  return `Venta ${numeroDocumento('venta', numero)}`
}

