import { SUCURSAL_ID, totalCentavos, cantidadDeCompraItem } from '../lib/calc'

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
  /** Libras (o la unidad del material), entero: la balanza no marca decimales. */
  peso: number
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

export interface AppState {
  materiales: Material[]
  proveedores: Proveedor[]
  precios: Precio[]
  comprobantes: Comprobante[]
  anticipos: MovimientoAnticipo[]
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
  telefonos: '7869-6894 / 8119-9237',
  tituloDocumento: 'ORDEN DE COMPRA O REQUISA DE MATERIALES',
}

export const MONEDA = 'NIO'

const DIA_MS = 24 * 60 * 60 * 1000
const AHORA = new Date()

function hace(dias: number, horas = 0, minutos = 0): string {
  return new Date(
    AHORA.getTime() - dias * DIA_MS - horas * 60 * 60 * 1000 - minutos * 60 * 1000,
  ).toISOString()
}

function pesadas(lista: Array<[number, number]>, clave: string): Pesada[] {
  return lista.map(([peso, tara], i) => ({ id: `${clave}-${i}`, peso, tara }))
}

function item(materialId: string, precioCentavos: number, lista: Array<[number, number]>, clave: string): CompraItem {
  return { materialId, precioCentavos, pesadas: pesadas(lista, clave) }
}

function totalCompra(items: CompraItem[]): number {
  return items.reduce((acc, it) => acc + totalCentavos(cantidadDeCompraItem(it), it.precioCentavos), 0)
}

function totalVenta(items: VentaItem[]): number {
  return items.reduce((acc, it) => acc + totalCentavos(it.cantidad, it.precioCentavos), 0)
}

export function crearEstadoInicial(): AppState {
  const materiales: Material[] = [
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

  const proveedores: Proveedor[] = [
    { id: 'general', nombre: 'Cliente común', esGeneral: true, notas: 'Precios generales' },
    { id: 'p-rosa', nombre: 'Rosa Pérez', telefono: '7888-1204' },
    { id: 'p-maria', nombre: 'María López', telefono: '8421-7735' },
    { id: 'p-carlos', nombre: 'Carlos Méndez', telefono: '8765-3390' },
    { id: 'p-taller', nombre: 'Taller El Progreso', telefono: '2270-4418' },
    { id: 'p-fatima', nombre: 'Doña Fátima' },
    {
      id: SUCURSAL_ID,
      nombre: 'Tipitapa',
      esSucursal: true,
      notas: 'Sucursal CrisMetal — no es un cliente',
    },
  ]

  // Precios generales (en centavos de córdoba por libra).
  const general: Array<[string, number]> = [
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

  const precios: Precio[] = [
    ...general.map(([materialId, precioCentavos]) => ({ clienteId: 'general', materialId, precioCentavos })),
    // Precios propios de algunos proveedores (mejores que el general).
    { clienteId: 'p-rosa', materialId: 'm-cobre2', precioCentavos: 1100 },
    { clienteId: 'p-rosa', materialId: 'm-cobre1', precioCentavos: 1300 },
    { clienteId: 'p-rosa', materialId: 'm-bronce', precioCentavos: 900 },
    { clienteId: 'p-rosa', materialId: 'm-lata', precioCentavos: 210 },
    { clienteId: 'p-maria', materialId: 'm-cobre2', precioCentavos: 1050 },
    { clienteId: 'p-maria', materialId: 'm-aluminio', precioCentavos: 270 },
    { clienteId: 'p-carlos', materialId: 'm-lata', precioCentavos: 220 },
    { clienteId: 'p-carlos', materialId: 'm-hierro', precioCentavos: 110 },
    { clienteId: 'p-taller', materialId: 'm-cobre1', precioCentavos: 1250 },
    { clienteId: 'p-taller', materialId: 'm-radiador', precioCentavos: 600 },
    { clienteId: 'p-taller', materialId: 'm-bateria', precioCentavos: 170 },
    // Lista propia de la sucursal CrisMetal (Tipitapa): siempre distinta a la de los clientes.
    { clienteId: SUCURSAL_ID, materialId: 'm-cobre2', precioCentavos: 850 },
    { clienteId: SUCURSAL_ID, materialId: 'm-cobre1', precioCentavos: 1000 },
    { clienteId: SUCURSAL_ID, materialId: 'm-bronce', precioCentavos: 700 },
    { clienteId: SUCURSAL_ID, materialId: 'm-lata', precioCentavos: 160 },
    { clienteId: SUCURSAL_ID, materialId: 'm-radiador', precioCentavos: 450 },
    { clienteId: SUCURSAL_ID, materialId: 'm-condensador', precioCentavos: 300 },
    { clienteId: SUCURSAL_ID, materialId: 'm-acero', precioCentavos: 250 },
    { clienteId: SUCURSAL_ID, materialId: 'm-aluminio', precioCentavos: 200 },
    { clienteId: SUCURSAL_ID, materialId: 'm-hierro', precioCentavos: 80 },
    { clienteId: SUCURSAL_ID, materialId: 'm-alambre', precioCentavos: 160 },
    { clienteId: SUCURSAL_ID, materialId: 'm-bateria', precioCentavos: 120 },
    { clienteId: SUCURSAL_ID, materialId: 'm-hule', precioCentavos: 40 },
    { clienteId: SUCURSAL_ID, materialId: 'm-litografia', precioCentavos: 20 },
  ]

  const compra = (
    numero: number,
    fecha: string,
    proveedorId: string,
    proveedorNombre: string,
    items: CompraItem[],
    extra: Partial<ComprobanteCompra> = {},
  ): ComprobanteCompra => ({
    id: `c-${numero}`,
    numero,
    tipo: 'compra',
    fecha,
    proveedorId,
    proveedorNombre,
    estado: 'vigente',
    items,
    totalCentavos: totalCompra(items),
    ...extra,
  })

  const venta = (
    numero: number,
    fecha: string,
    items: VentaItem[],
  ): ComprobanteVenta => ({
    id: `v-${numero}`,
    numero,
    tipo: 'venta',
    fecha,
    estado: 'vigente',
    items,
    totalCentavos: totalVenta(items),
  })

  const comprobantes: Comprobante[] = [
    // --- Hace 28 días ---
    compra(1, hace(28, 3), 'p-rosa', 'Rosa Pérez', [
      item('m-cobre1', 1300, [[50, 0]], 'c1-1'),
      item('m-aluminio', 250, [[20, 0]], 'c1-2'),
    ]),
    // --- Hace 21 días ---
    compra(2, hace(21, 5), 'p-fatima', 'Doña Fátima', [
      item('m-cobre2', 1000, [[40, 0]], 'c2-1'),
      item('m-hule', 50, [[25, 0]], 'c2-2'),
    ]),
    // --- Ventas ---
    venta(1, hace(18, 2), [{ materialId: 'm-cobre1', cantidad: 30, precioCentavos: 1400 }]),
    // --- Hace 12 días ---
    compra(3, hace(12, 6), 'p-taller', 'Taller El Progreso', [
      item('m-cobre1', 1250, [[35, 0]], 'c3-1'),
      item('m-radiador', 600, [[24, 2]], 'c3-2'),
      item('m-bateria', 170, [[42, 2]], 'c3-3'),
    ]),
    // --- Hace 6 días ---
    compra(4, hace(6, 4), 'p-carlos', 'Carlos Méndez', [
      item('m-hierro', 110, [[220, 0]], 'c4-1'),
      item('m-lata', 220, [[90, 2]], 'c4-2'),
    ]),
    // --- Venta de hace 4 días ---
    venta(2, hace(4, 1), [
      { materialId: 'm-cobre1', cantidad: 40, precioCentavos: 1450 },
      { materialId: 'm-aluminio', cantidad: 20, precioCentavos: 280 },
    ]),
    // --- Factura anulada de hace 2 días ---
    compra(
      5,
      hace(2, 2),
      'p-maria',
      'María López',
      [
        item('m-cobre2', 1050, [[80, 6]], 'c5-1'),
        item('m-bronce', 850, [[12, 0]], 'c5-2'),
      ],
      {
        estado: 'anulada',
        motivoAnulacion: 'Se eligió el proveedor equivocado',
        anuladoEn: hace(2, 1, 30),
      },
    ),
    // --- La corrección, de ayer ---
    compra(6, hace(1, 2), 'general', 'Cliente común', [
      item('m-lata', 200, [[46, 2]], 'c6-1'),
      item('m-aluminio', 250, [[30, 0]], 'c6-2'),
    ], { corrigeA: 5 }),
    // --- Hoy temprano ---
    compra(
      7,
      hace(0, 2, 30),
      'p-rosa',
      'Rosa Pérez',
      [
        item('m-cobre2', 1100, [[120, 0], [85, 6]], 'c7-1'),
        item('m-lata', 210, [[60, 2]], 'c7-2'),
      ],
      { anticipoAplicadoCentavos: 100000 },
    ),
    // --- Hace un rato ---
    compra(8, hace(0, 0, 40), 'p-taller', 'Taller El Progreso', [
      item('m-bateria', 170, [[65, 5]], 'c8-1'),
      item('m-cobre1', 1250, [[20, 0]], 'c8-2'),
    ]),
    // --- Sucursal CrisMetal (Tipitapa): serie T- propia y precios de sucursal.
    compra(
      1,
      hace(1, 2),
      SUCURSAL_ID,
      'Tipitapa',
      [item('m-cobre2', 850, [[200, 0], [200, 0]], 's1-1'), item('m-lata', 160, [[110, 10]], 's1-2')],
      { id: 's-1', origen: 'sucursal' },
    ),
    compra(
      2,
      hace(0, 3),
      SUCURSAL_ID,
      'Tipitapa',
      [item('m-cobre1', 1000, [[210, 10]], 's2-1'), item('m-bronce', 700, [[80, 0]], 's2-2')],
      { id: 's-2', origen: 'sucursal' },
    ),
  ]

  return {
    materiales,
    proveedores,
    precios,
    comprobantes,
    anticipos: [
      {
        id: 'a-1',
        clienteId: 'p-rosa',
        fecha: hace(14, 3),
        tipo: 'entrega',
        montoCentavos: 250000,
        nota: 'Adelanto para acopio de cobre',
      },
      {
        id: 'a-2',
        clienteId: 'p-taller',
        fecha: hace(5, 2),
        tipo: 'entrega',
        montoCentavos: 80000,
        nota: 'Anticipo para baterías',
      },
      {
        id: 'a-3',
        clienteId: 'p-rosa',
        fecha: hace(0, 2, 30),
        tipo: 'aplicacion',
        montoCentavos: 100000,
        facturaNumero: 7,
      },
      // Cuenta de la sucursal CrisMetal: anticipos diarios y aplicación de sus compras.
      {
        id: 'a-4',
        clienteId: SUCURSAL_ID,
        fecha: hace(1, 3),
        tipo: 'entrega',
        montoCentavos: 400000,
        nota: 'Anticipo del día',
      },
      {
        id: 'a-5',
        clienteId: SUCURSAL_ID,
        fecha: hace(0, 4),
        tipo: 'entrega',
        montoCentavos: 200000,
        nota: 'Anticipo del día',
      },
      {
        id: 'a-6',
        clienteId: SUCURSAL_ID,
        fecha: hace(1, 2),
        tipo: 'aplicacion',
        montoCentavos: 356000,
        facturaNumero: 1,
      },
      {
        id: 'a-7',
        clienteId: SUCURSAL_ID,
        fecha: hace(0, 3),
        tipo: 'aplicacion',
        montoCentavos: 256000,
        facturaNumero: 2,
      },
    ],
    ajustes: [],
    nextCompraNumero: 9,
    nextCompraSucursalNumero: 3,
    nextVentaNumero: 3,
  }
}
