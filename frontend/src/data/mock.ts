import type {
  Comprobante,
  Material,
  MovimientoAjuste,
  MovimientoAnticipo,
  MovimientoPrestamo,
  Precio,
  Proveedor,
} from '@sistema/shared'
import { SUCURSAL_ID } from '@sistema/shared'

export type {
  Comprobante,
  ComprobanteCompra,
  ComprobanteVenta,
  CompraItem,
  Material,
  MovimientoAjuste,
  MovimientoAnticipo,
  MovimientoPrestamo,
  Pesada,
  Precio,
  Proveedor,
  Unidad,
  VentaItem,
} from '@sistema/shared'

export interface AppState {
  materiales: Material[]
  proveedores: Proveedor[]
  precios: Precio[]
  comprobantes: Comprobante[]
  anticipos: MovimientoAnticipo[]
  prestamos: MovimientoPrestamo[]
  ajustes: MovimientoAjuste[]
  nextCompraNumero: number
  nextCompraSucursalNumero: number
  nextVentaNumero: number
}

export const EMPRESA = {
  nombre: 'Empresa Recicladora de Metales',
  linea: 'Recicladora de Materiales No Ferrosos',
  direccion:
    'Km. 9½ Carretera nueva a León, frente a entrada Residencial Satélite Asososca 1c. arriba, Bodegas San Sebastián',
  telefonos: '7869-6894',
  tituloDocumento: 'ORDEN DE COMPRA O REQUISA DE MATERIALES',
}

export const MONEDA = 'NIO'

export const SUCURSAL_CASA_CENTRAL_SEMILLA = {
  id: 'casa-central',
  nombre: 'Casa central',
} as const

export const PROVEEDOR_GENERAL_SEMILLA: Proveedor = {
  id: 'general',
  nombre: 'Cliente común',
  esGeneral: true,
  notas: 'Precios generales',
}

export const PROVEEDOR_SUCURSAL_SEMILLA: Proveedor = {
  id: SUCURSAL_ID,
  nombre: 'Tipitapa',
  esSucursal: true,
  notas: 'Sucursal CrisMetal — no es un cliente',
}

export const MATERIALES_SEMILLA: Material[] = [
  { id: 'm-cobre2', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
  { id: 'm-cobre1', codigo: 'C1', nombre: 'Cobre No. 1', unidad: 'lb' },
  { id: 'm-bronce', codigo: 'BR', nombre: 'Bronce', unidad: 'lb' },
  { id: 'm-lata', codigo: 'LA', nombre: 'Lata', unidad: 'lb' },
  { id: 'm-radiador', codigo: 'RL', nombre: 'Radiador Latón', unidad: 'lb' },
  { id: 'm-condensador', codigo: 'CO', nombre: 'Condensador', unidad: 'lb' },
  { id: 'm-acero', codigo: 'AI', nombre: 'Acero Inoxidable', unidad: 'lb' },
  { id: 'm-aluminio', codigo: 'AM', nombre: 'Aluminio Mixto', unidad: 'lb' },
  { id: 'm-hierro', codigo: 'HI', nombre: 'Hierro', unidad: 'lb' },
  { id: 'm-alambre', codigo: 'AL', nombre: 'Alambre', unidad: 'lb' },
  { id: 'm-bateria', codigo: 'BA', nombre: 'Batería', unidad: 'lb' },
  { id: 'm-hule', codigo: 'HU', nombre: 'Hule', unidad: 'lb' },
  { id: 'm-litografia', codigo: 'LI', nombre: 'Litografía', unidad: 'lb' },
]

/** General price list in centavos per pound. */
export const PRECIOS_GENERALES_SEMILLA: ReadonlyArray<readonly [string, number]> = [
  ['m-cobre2', 1000],
  ['m-cobre1', 1200],
  ['m-bronce', 850],
  ['m-lata', 200],
  ['m-radiador', 550],
  ['m-condensador', 350],
  ['m-acero', 300],
  ['m-aluminio', 250],
  ['m-hierro', 100],
  ['m-alambre', 200],
  ['m-bateria', 150],
  ['m-hule', 50],
  ['m-litografia', 25],
]

/** Branch-specific list for CrisMetal (Tipitapa), in centavos per pound. */
export const PRECIOS_SUCURSAL_SEMILLA: ReadonlyArray<readonly [string, number]> = [
  ['m-cobre2', 850],
  ['m-cobre1', 1000],
  ['m-bronce', 700],
  ['m-lata', 160],
  ['m-radiador', 450],
  ['m-condensador', 300],
  ['m-acero', 250],
  ['m-aluminio', 200],
  ['m-hierro', 80],
  ['m-alambre', 160],
  ['m-bateria', 120],
  ['m-hule', 40],
  ['m-litografia', 20],
]

export const NUMERACION_INICIAL = {
  compraEmpresa: 1,
  compraSucursal: 1,
  venta: 1,
} as const

export interface SemillaSpec02 {
  sucursalCasaCentral: { id: string; nombre: string }
  materiales: Material[]
  proveedores: Proveedor[]
  precios: Precio[]
  numeracion: { compraEmpresa: number; compraSucursal: number; venta: number }
}

/** Spec 02 initial data, used when creating an empty local database. */
export function crearSemillaSpec02(): SemillaSpec02 {
  const precios: Precio[] = [
    ...PRECIOS_GENERALES_SEMILLA.map(([materialId, precioCentavos]) => ({
      clienteId: PROVEEDOR_GENERAL_SEMILLA.id,
      materialId,
      precioCentavos,
    })),
    ...PRECIOS_SUCURSAL_SEMILLA.map(([materialId, precioCentavos]) => ({
      clienteId: PROVEEDOR_SUCURSAL_SEMILLA.id,
      materialId,
      precioCentavos,
    })),
  ]
  return {
    sucursalCasaCentral: { ...SUCURSAL_CASA_CENTRAL_SEMILLA },
    materiales: MATERIALES_SEMILLA.map((m) => ({ ...m })),
    proveedores: [{ ...PROVEEDOR_GENERAL_SEMILLA }, { ...PROVEEDOR_SUCURSAL_SEMILLA }],
    precios,
    numeracion: { ...NUMERACION_INICIAL },
  }
}

/**
 * Seed state for the in-memory view. The demo is no longer the source of truth:
 * real state lives in SQLite and this only serves as a fallback when there is no database.
 */
export function crearEstadoInicial(): AppState {
  const semilla = crearSemillaSpec02()
  return {
    materiales: semilla.materiales,
    proveedores: semilla.proveedores,
    precios: semilla.precios,
    comprobantes: [],
    anticipos: [],
    prestamos: [],
    ajustes: [],
    nextCompraNumero: semilla.numeracion.compraEmpresa,
    nextCompraSucursalNumero: semilla.numeracion.compraSucursal,
    nextVentaNumero: semilla.numeracion.venta,
  }
}
