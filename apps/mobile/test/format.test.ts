import { describe, expect, it } from 'vitest'
import {
  formatAnticipoEstado,
  formatEstadoComprobante,
  formatListaPrecios,
  formatOfflineNotice,
  formatOrigenPrecio,
  formatOutboxErrorWarning,
  formatTipoComprobante,
} from '../src/lib/notices'
import {
  filterClientes,
  facturasVisibles,
  filasFactura,
  getBranchProvider,
  getGeneralProvider,
  precioVigente,
  saldoDeCliente,
  tituloMovimiento,
} from '../src/lib/selectors'
import type { FacturaDto, InventarioMovimientoDto, MaterialDto, PrecioDto, ProveedorDto } from '../src/api/types'

const NOW = Date.parse('2026-11-15T12:00:00.000Z')

const PROVIDERS: ProveedorDto[] = [
  { id: 'general', nombre: 'Cliente común', esGeneral: true, esSucursal: false, activo: true },
  { id: 'rosa', nombre: 'Rosa Pérez', esGeneral: false, esSucursal: false, activo: true },
  { id: 'taller', nombre: 'Taller El Progreso', esGeneral: false, esSucursal: false, activo: true },
  { id: 'tipitapa', nombre: 'Tipitapa', esGeneral: false, esSucursal: true, activo: true },
]

const MATERIALS: MaterialDto[] = [
  { id: 'cobre', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
  { id: 'lata', codigo: 'LA', nombre: 'Lata', unidad: 'lb' },
]

const PRICES: PrecioDto[] = [
  { id: 'g-cobre', clienteId: 'general', materialId: 'cobre', precioCentavos: 1000, vigenteDesde: '2026-11-01T00:00:00.000Z' },
  { id: 'g-lata', clienteId: 'general', materialId: 'lata', precioCentavos: 200, vigenteDesde: '2026-11-01T00:00:00.000Z' },
  { id: 'r-cobre-old', clienteId: 'rosa', materialId: 'cobre', precioCentavos: 1100, vigenteDesde: '2026-11-01T00:00:00.000Z' },
  { id: 'r-cobre-new', clienteId: 'rosa', materialId: 'cobre', precioCentavos: 1150, vigenteDesde: '2026-11-10T00:00:00.000Z' },
  { id: 't-cobre', clienteId: 'tipitapa', materialId: 'cobre', precioCentavos: 850, vigenteDesde: '2026-11-01T00:00:00.000Z' },
]

const FACTURAS: FacturaDto[] = [
  {
    id: 'f1',
    tipo: 'compra',
    origen: 'empresa',
    serie: 'C',
    numero: 7,
    numeroDocumento: '00007',
    codigo: 'Factura 00007',
    fecha: '2026-11-10T15:00:00.000Z',
    proveedorId: 'rosa',
    proveedorNombre: 'Rosa Pérez',
    estado: 'vigente',
    totalCentavos: 231080,
    items: [
      {
        materialId: 'cobre',
        nombreMaterial: 'Cobre No. 2',
        unidad: 'lb',
        precioCentavos: 1100,
        cantidad: 199,
        subtotalCentavos: 218900,
      },
    ],
  },
  {
    id: 'f2',
    tipo: 'compra',
    origen: 'sucursal',
    serie: 'T',
    numero: 3,
    numeroDocumento: 'T-00003',
    codigo: 'CrisMetal T-00003',
    fecha: '2026-11-11T15:00:00.000Z',
    proveedorId: 'tipitapa',
    proveedorNombre: 'Tipitapa',
    estado: 'vigente',
    totalCentavos: 85000,
    items: [],
  },
  {
    id: 'f3',
    tipo: 'venta',
    origen: 'empresa',
    serie: 'V',
    numero: 2,
    numeroDocumento: 'V-00002',
    codigo: 'Venta V-00002',
    fecha: '2026-11-12T15:00:00.000Z',
    estado: 'anulada',
    totalCentavos: 12180,
    items: [
      {
        materialId: 'lata',
        nombreMaterial: 'Lata',
        unidad: 'lb',
        precioCentavos: 210,
        cantidad: 58,
        subtotalCentavos: 12180,
      },
    ],
  },
]

describe('notices and state formatting', () => {
  it('formats the exact offline stale-data notice from the last server cache time', () => {
    expect(formatOfflineNotice(null, NOW)).toBe('sin conexión, no hay datos guardados todavía')
    expect(formatOfflineNotice('2026-11-15T11:59:30.000Z', NOW)).toBe(
      'sin conexión, datos de hace menos de un minuto',
    )
    expect(formatOfflineNotice('2026-11-15T11:55:00.000Z', NOW)).toBe(
      'sin conexión, datos de hace 5 minutos',
    )
    expect(formatOfflineNotice('2026-11-15T11:00:00.000Z', NOW)).toBe(
      'sin conexión, datos de hace 1 hora',
    )
    expect(formatOfflineNotice('2026-11-14T10:00:00.000Z', NOW)).toBe(
      'sin conexión, datos de hace 1 día',
    )
    expect(formatOfflineNotice('2026-11-13T10:00:00.000Z', NOW)).toBe(
      'sin conexión, datos de hace 2 días',
    )
  })

  it('formats outbox failure warnings like the desktop protocol', () => {
    expect(formatOutboxErrorWarning([])).toBeNull()
    expect(formatOutboxErrorWarning([' ', ''])).toBeNull()
    expect(formatOutboxErrorWarning(['SIN_PRECIO'])).toBe(
      '1 operación no se pudo sincronizar: SIN_PRECIO',
    )
    expect(formatOutboxErrorWarning(['DATOS_INVALIDOS', 'STOCK_INSUFICIENTE'])).toBe(
      '2 operaciones no se pudieron sincronizar: DATOS_INVALIDOS, STOCK_INSUFICIENTE',
    )
  })

  it('formats advance balance states, price source labels and invoice status copy', () => {
    expect(formatAnticipoEstado(150000)).toBe('pendiente de material')
    expect(formatAnticipoEstado(-12000)).toBe('a favor')
    expect(formatAnticipoEstado(0)).toBe('al día')
    expect(formatOrigenPrecio('propio')).toBe('Propio')
    expect(formatOrigenPrecio('general')).toBe('General')
    expect(formatListaPrecios(PROVIDERS[1]!, PRICES)).toBe('Precios propios')
    expect(formatListaPrecios(PROVIDERS[2]!, PRICES)).toBe('Precios generales')
    expect(formatListaPrecios(PROVIDERS[0]!, PRICES)).toBe('Precios generales')
    expect(formatTipoComprobante('compra')).toBe('Compra')
    expect(formatTipoComprobante('venta')).toBe('Venta')
    expect(formatEstadoComprobante('vigente')).toBe('Vigente')
    expect(formatEstadoComprobante('anulada')).toBe('Anulada')
  })
})

describe('mobile selectors', () => {
  it('filters clients without the branch and resolves own/general prices', () => {
    const general = getGeneralProvider(PROVIDERS)
    const branch = getBranchProvider(PROVIDERS)
    expect(general?.id).toBe('general')
    expect(branch?.id).toBe('tipitapa')

    expect(filterClientes(PROVIDERS, '').map((p) => p.id)).toEqual([
      'general',
      'rosa',
      'taller',
    ])
    expect(filterClientes(PROVIDERS, ' rosa ').map((p) => p.id)).toEqual(['rosa'])
    expect(filterClientes(PROVIDERS, 'tipitapa')).toEqual([])

    const rosa = PROVIDERS[1]!
    const tipitapa = PROVIDERS[3]!
    expect(precioVigente(PRICES, rosa, 'cobre', 'general')).toEqual({
      precioCentavos: 1150,
      origen: 'propio',
    })
    expect(precioVigente(PRICES, rosa, 'lata', 'general')).toEqual({
      precioCentavos: 200,
      origen: 'general',
    })
    expect(precioVigente(PRICES, tipitapa, 'cobre', 'general')).toEqual({
      precioCentavos: 850,
      origen: 'propio',
    })
    // The branch does not inherit the general list.
    expect(precioVigente(PRICES, tipitapa, 'lata', 'general')).toEqual({
      precioCentavos: null,
      origen: null,
    })
  })

  it('computes advance balances from entrega/aplicacion/reverso movements', () => {
    const movimientos = [
      { id: 'm1', clienteId: 'rosa', fecha: '2026-11-01T00:00:00.000Z', tipo: 'entrega' as const, montoCentavos: 150000 },
      { id: 'm2', clienteId: 'rosa', fecha: '2026-11-02T00:00:00.000Z', tipo: 'aplicacion' as const, montoCentavos: 50000 },
      { id: 'm3', clienteId: 'rosa', fecha: '2026-11-03T00:00:00.000Z', tipo: 'reverso' as const, montoCentavos: 20000 },
      { id: 'm4', clienteId: 'taller', fecha: '2026-11-03T00:00:00.000Z', tipo: 'entrega' as const, montoCentavos: 80000 },
    ]
    expect(saldoDeCliente(movimientos, 'rosa')).toBe(120000)
    expect(saldoDeCliente(movimientos, 'taller')).toBe(80000)
    expect(saldoDeCliente(movimientos, 'general')).toBe(0)
  })

  it('searches invoices by number, provider or material and excludes the branch', () => {
    expect(facturasVisibles(FACTURAS, '').map((f) => f.id)).toEqual(['f3', 'f1'])
    expect(facturasVisibles(FACTURAS, '00007').map((f) => f.id)).toEqual(['f1'])
    expect(facturasVisibles(FACTURAS, '7').map((f) => f.id)).toEqual(['f1'])
    expect(facturasVisibles(FACTURAS, 'rosa').map((f) => f.id)).toEqual(['f1'])
    expect(facturasVisibles(FACTURAS, 'cobre').map((f) => f.id)).toEqual(['f1'])
    expect(facturasVisibles(FACTURAS, 'lata').map((f) => f.id)).toEqual(['f3'])
    expect(facturasVisibles(FACTURAS, 'T-00003')).toEqual([])
  })

  it('builds receipt rows and inventory movement titles from cached API data', () => {
    expect(filasFactura(FACTURAS[0]!, MATERIALS)).toEqual([
      {
        nombre: 'Cobre No. 2',
        cantidad: 199,
        unidad: 'lb',
        precioCentavos: 1100,
        subtotalCentavos: 218900,
      },
    ])
    const movimiento: InventarioMovimientoDto = {
      fecha: '2026-11-10T15:00:00.000Z',
      gramos: 5533,
      cantidad: 12,
      unidad: 'lb',
      saldo: 239,
      clase: 'compra',
      referencia: 'Factura 00007',
      contraparte: 'Rosa Pérez',
    }
    expect(tituloMovimiento(movimiento)).toBe('Factura 00007 · compra a Rosa Pérez')
    expect(
      tituloMovimiento({ ...movimiento, clase: 'venta', referencia: 'Venta V-00002', contraparte: '' }),
    ).toBe('Venta V-00002 · salida por venta')
    expect(
      tituloMovimiento({
        ...movimiento,
        clase: 'anulacion-compra',
        referencia: 'Factura 00005',
        contraparte: 'Rosa Pérez',
      }),
    ).toBe('Anulación de la factura 00005 · Rosa Pérez')
  })
})
