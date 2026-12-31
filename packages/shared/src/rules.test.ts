import { describe, expect, it } from 'vitest'
import {
  SUCURSAL_ID,
  aGramos,
  cantidadDeCompraItem,
  cantidadDePesadas,
  cantidadConUnidad,
  codigoDocumento,
  deGramos,
  abonadoAPrestamoDeFactura,
  abonoPrestamoAplicable,
  esAnticipoEditable,
  esPrestamoEditable,
  movimientosPrestamoDe,
  saldoPrestamo,
  gramosCompradosEnRango,
  invertidoEnRango,
  monto,
  limpiarTextoDecimal,
  movimientosDeMaterial,
  netoDePesada,
  numeroDocumento,
  parsearCantidad,
  parsearPrecio,
  precioEfectivo,
  promedioCompraEnRango,
  redondearUnidad,
  saldoAnticipo,
  stockDeMaterial,
  totalCentavos,
} from './index'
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
} from './types'

let contador = 0

function pesada(peso: number, tara: number): Pesada {
  contador += 1
  return { id: `ps-${contador}`, peso, tara }
}

function item(
  materialId: string,
  precioCentavos: number,
  pesadas: Array<[number, number]>,
): CompraItem {
  return {
    materialId,
    precioCentavos,
    pesadas: pesadas.map(([peso, tara]) => pesada(peso, tara)),
  }
}

function compra(
  numero: number,
  items: CompraItem[],
  extra: Partial<ComprobanteCompra> = {},
): ComprobanteCompra {
  return {
    id: `c-${numero}`,
    numero,
    tipo: 'compra',
    fecha: '2026-12-27T10:00:00.000Z',
    proveedorId: 'p-rosa',
    proveedorNombre: 'Rosa Pérez',
    estado: 'vigente',
    items,
    totalCentavos: items.reduce(
      (acc, it) => acc + totalCentavos(cantidadDeCompraItem(it), it.precioCentavos),
      0,
    ),
    ...extra,
  }
}

const COBRE2: Material = { id: 'm-cobre2', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' }

describe('pesadas y totales (R4, R6)', () => {
  it('resta la tara de cada pesada y suma los netos', () => {
    expect(netoDePesada(pesada(85, 6))).toBe(79)
    expect(cantidadDePesadas([pesada(120, 0), pesada(85, 6)])).toBe(199)
    expect(cantidadDePesadas([pesada(60, 2)])).toBe(58)
  })

  it('lleva el libro en gramos y muestra la cantidad con un decimal', () => {
    const c = compra(1, [item('m-cobre2', 1100, [[0.5, 0]])])
    expect(aGramos(0.5, 'lb')).toBe(227)
    expect(stockDeMaterial([c], 'm-cobre2', 'lb')).toBe(0.5)
    expect(movimientosDeMaterial([c], 'm-cobre2', 'lb')[0].cantidad).toBe(0.5)
  })

  it('calcula el total al centavo exacto', () => {
    const cobre = totalCentavos(199, 1100)
    const lata = totalCentavos(58, 210)
    expect(cobre).toBe(218900)
    expect(lata).toBe(12180)
    expect(cobre + lata).toBe(231080)
    expect(monto(231080)).toBe('C$ 2,310.80')
    expect(cantidadConUnidad(199, 'lb')).toBe('199 lb')
  })

  it('normaliza libras a gramos con 1 lb = 453.59237 g', () => {
    expect(aGramos(199, 'lb')).toBe(90265)
    expect(aGramos(1, 'kg')).toBe(1000)
    expect(Math.round(deGramos(90265, 'lb'))).toBe(199)
  })

  it('si la tara supera el peso el neto es 0 (revisar tara)', () => {
    expect(netoDePesada(pesada(50, 60))).toBe(0)
  })

  it('admite pesos y taras con un decimal sin arrastrar artefactos de coma flotante', () => {
    expect(netoDePesada(pesada(0.5, 0))).toBe(0.5)
    expect(netoDePesada(pesada(1.5, 0.5))).toBe(1)
    expect(cantidadDePesadas([pesada(0.5, 0), pesada(0.5, 0), pesada(1.5, 0.5)])).toBe(2)
    expect(cantidadDePesadas([pesada(0.3, 0), pesada(0.4, 0), pesada(0.5, 0)])).toBe(1.2)
  })

  it('calcula el total al centavo con cantidad decimal (half-up)', () => {
    expect(totalCentavos(1.5, 1101)).toBe(1652)
    expect(totalCentavos(0.5, 1100)).toBe(550)
    expect(totalCentavos(2.3, 805)).toBe(1852)
  })

  it('muestra la cantidad con un decimal solo cuando hace falta', () => {
    expect(cantidadConUnidad(0.5, 'lb')).toBe('0.5 lb')
    expect(cantidadConUnidad(199, 'lb')).toBe('199 lb')
    expect(cantidadConUnidad(1250.5, 'lb')).toBe('1,250.5 lb')
  })

  it('limpia y lee el texto de un campo de un decimal', () => {
    expect(limpiarTextoDecimal('12.34')).toBe('12.3')
    expect(limpiarTextoDecimal('0,5')).toBe('0.5')
    expect(limpiarTextoDecimal('abc')).toBe('')
    expect(parsearCantidad('0.5')).toBe(0.5)
    expect(parsearCantidad('')).toBe(0)
    expect(parsearCantidad('1.25')).toBe(1.3)
  })
})

describe('precio efectivo (R2)', () => {
  const precios: Precio[] = [
    { clienteId: 'general', materialId: 'm-cobre2', precioCentavos: 1000 },
    { clienteId: 'general', materialId: 'm-lata', precioCentavos: 200 },
    { clienteId: 'p-rosa', materialId: 'm-cobre2', precioCentavos: 1100 },
    { clienteId: SUCURSAL_ID, materialId: 'm-cobre2', precioCentavos: 850 },
  ]

  it('usa el precio propio del cliente y cae al general si no tiene', () => {
    expect(precioEfectivo(precios, 'general', 'm-cobre2')).toBe(1000)
    expect(precioEfectivo(precios, 'p-rosa', 'm-cobre2')).toBe(1100)
    expect(precioEfectivo(precios, 'p-rosa', 'm-lata')).toBe(200)
    expect(precioEfectivo(precios, 'p-nuevo', 'm-lata')).toBe(200)
  })

  it('la sucursal no hereda la lista general', () => {
    expect(precioEfectivo(precios, SUCURSAL_ID, 'm-cobre2')).toBe(850)
    expect(precioEfectivo(precios, SUCURSAL_ID, 'm-lata')).toBeNull()
  })
})

describe('anticipos (R11, R12)', () => {
  it('saldo del cliente = entregas + reversos − aplicaciones', () => {
    const movs: MovimientoAnticipo[] = [
      {
        id: 'a1',
        clienteId: 'p-rosa',
        fecha: '2026-12-20T10:00:00.000Z',
        tipo: 'entrega',
        montoCentavos: 250000,
      },
      {
        id: 'a2',
        clienteId: 'p-rosa',
        fecha: '2026-12-27T10:00:00.000Z',
        tipo: 'aplicacion',
        montoCentavos: 100000,
        facturaNumero: 7,
      },
    ]
    expect(saldoAnticipo(movs, 'p-rosa')).toBe(150000)
    expect(saldoAnticipo(movs, 'p-otro')).toBe(0)

    const conReverso: MovimientoAnticipo[] = [
      ...movs,
      {
        id: 'a3',
        clienteId: 'p-rosa',
        fecha: '2026-12-27T11:00:00.000Z',
        tipo: 'reverso',
        montoCentavos: 50000,
        facturaNumero: 7,
      },
    ]
    expect(saldoAnticipo(conReverso, 'p-rosa')).toBe(200000)
  })

  it('solo las entregas cargadas a mano se pueden editar o borrar', () => {
    const base = {
      id: 'a1',
      clienteId: 'p-rosa',
      fecha: '2026-12-20T10:00:00.000Z',
      montoCentavos: 250000,
    }
    expect(esAnticipoEditable({ ...base, tipo: 'entrega' })).toBe(true)
    expect(esAnticipoEditable({ ...base, tipo: 'aplicacion', facturaNumero: 7 })).toBe(false)
    expect(esAnticipoEditable({ ...base, tipo: 'reverso', facturaNumero: 7 })).toBe(false)
  })

  it('la sucursal queda a favor cuando compró más de lo que se le entregó (R12)', () => {
    const movs: MovimientoAnticipo[] = [
      { id: 's1', clienteId: SUCURSAL_ID, fecha: '2026-12-26T07:00:00.000Z', tipo: 'entrega', montoCentavos: 400000 },
      { id: 's2', clienteId: SUCURSAL_ID, fecha: '2026-12-27T07:00:00.000Z', tipo: 'entrega', montoCentavos: 200000 },
      { id: 's3', clienteId: SUCURSAL_ID, fecha: '2026-12-26T10:00:00.000Z', tipo: 'aplicacion', montoCentavos: 356000, facturaNumero: 1 },
      { id: 's4', clienteId: SUCURSAL_ID, fecha: '2026-12-27T11:00:00.000Z', tipo: 'aplicacion', montoCentavos: 256000, facturaNumero: 2 },
    ]
    expect(saldoAnticipo(movs, SUCURSAL_ID)).toBe(-12000)
  })
})

describe('préstamos a clientes', () => {
  const base = {
    id: 'l1',
    clienteId: 'p-rosa',
    fecha: '2026-12-20T10:00:00.000Z',
    montoCentavos: 100000,
  }
  const prestamos: MovimientoPrestamo[] = [
    { ...base, tipo: 'prestamo' },
    {
      id: 'l2',
      clienteId: 'p-rosa',
      fecha: '2026-12-21T10:00:00.000Z',
      tipo: 'abono',
      montoCentavos: 40000,
      comprobanteId: 'c-1',
      facturaNumero: 3,
    },
    {
      id: 'l3',
      clienteId: 'p-rosa',
      fecha: '2026-12-22T10:00:00.000Z',
      tipo: 'reverso',
      montoCentavos: 15000,
      comprobanteId: 'c-1',
      facturaNumero: 3,
    },
  ]

  it('deuda = préstamos + reversos − abonos', () => {
    expect(saldoPrestamo(prestamos, 'p-rosa')).toBe(75000)
    expect(saldoPrestamo(prestamos, 'p-otro')).toBe(0)
    expect(movimientosPrestamoDe(prestamos, 'p-rosa').map((m) => m.id)).toEqual(['l3', 'l2', 'l1'])
  })

  it('solo los préstamos cargados a mano se pueden editar o borrar', () => {
    expect(esPrestamoEditable(prestamos[0])).toBe(true)
    expect(esPrestamoEditable(prestamos[1])).toBe(false)
    expect(esPrestamoEditable(prestamos[2])).toBe(false)
  })

  it('abonado de una factura = abonos − reversos de esa factura', () => {
    expect(abonadoAPrestamoDeFactura(prestamos, 'c-1')).toBe(25000)
    expect(abonadoAPrestamoDeFactura(prestamos, 'c-otro')).toBe(0)
  })

  it('una factura abona como mucho su efectivo pendiente y la deuda del cliente', () => {
    const factura = { totalCentavos: 231080, anticipoAplicadoCentavos: 100000 }
    expect(abonoPrestamoAplicable(factura, 0, 900000)).toBe(131080)
    expect(abonoPrestamoAplicable(factura, 0, 50000)).toBe(50000)
    expect(abonoPrestamoAplicable(factura, 31080, 900000)).toBe(100000)
    expect(abonoPrestamoAplicable(factura, 0, 0)).toBe(0)
    expect(abonoPrestamoAplicable(factura, 200000, 900000)).toBe(0)
  })
})

describe('inventario = libro derivado (R7, R8, R13, R16)', () => {
  const c40 = compra(2, [item('m-cobre2', 1000, [[40, 0]])], {
    proveedorId: 'p-fatima',
    proveedorNombre: 'Doña Fátima',
    fecha: '2026-12-06T10:00:00.000Z',
  })
  const c199 = compra(7, [item('m-cobre2', 1100, [[120, 0], [85, 6]])], {
    fecha: '2026-12-27T09:00:00.000Z',
  })
  const anulada = compra(5, [item('m-cobre2', 1050, [[80, 6]])], {
    proveedorId: 'p-maria',
    proveedorNombre: 'María López',
    estado: 'anulada',
    motivoAnulacion: 'Se eligió el proveedor equivocado',
    fecha: '2026-12-25T11:00:00.000Z',
    anuladoEn: '2026-12-25T12:00:00.000Z',
  })
  const deSucursal = compra(1, [item('m-cobre2', 850, [[200, 0], [200, 0]])], {
    proveedorId: SUCURSAL_ID,
    proveedorNombre: 'Tipitapa',
    origen: 'sucursal',
    fecha: '2026-12-26T10:00:00.000Z',
  })
  const venta: Comprobante = {
    id: 'v-1',
    numero: 1,
    tipo: 'venta',
    fecha: '2026-12-26T15:00:00.000Z',
    estado: 'vigente',
    items: [{ materialId: 'm-cobre2', cantidad: 30, precioCentavos: 1400 }],
    totalCentavos: 42000,
  }
  const movimientos = [c40, c199, anulada, deSucursal, venta]

  it('stock = compras vigentes + sucursal − ventas (anulada no cuenta)', () => {
    expect(stockDeMaterial(movimientos, 'm-cobre2', 'lb')).toBe(609)
  })

  it('el estado de cuenta muestra el signo, la referencia y el saldo acumulado', () => {
    const libro = movimientosDeMaterial(movimientos, 'm-cobre2', 'lb')
    expect(libro).toHaveLength(6)
    expect(libro[0].referencia).toBe('Factura 00007')
    expect(libro[0].cantidad).toBe(199)
    expect(libro[0].saldo).toBe(609)

    const sucursal = libro.find((m) => m.clase === 'compra' && m.contraparte === 'Tipitapa')
    expect(sucursal?.referencia).toBe('CrisMetal T-00001')
    expect(sucursal?.cantidad).toBe(400)

    const reversa = libro.find((m) => m.clase === 'anulacion-compra')
    expect(reversa?.cantidad).toBe(-74)
    expect(reversa?.motivo).toBe('Se eligió el proveedor equivocado')

    const salida = libro.find((m) => m.clase === 'venta')
    expect(salida?.cantidad).toBe(-30)
    expect(salida?.referencia).toBe('Venta V-00001')
  })

  it('el inventario inicial suma al stock y queda como movimiento «inicial»', () => {
    const ajustes: MovimientoAjuste[] = [
      {
        id: 'aj-1',
        materialId: 'm-cobre2',
        fecha: '2026-12-27T11:00:00.000Z',
        cantidadGramos: aGramos(50, 'lb'),
        nota: 'conteo en bodega',
      },
    ]
    expect(stockDeMaterial(movimientos, 'm-cobre2', 'lb', ajustes)).toBe(659)
    const libro = movimientosDeMaterial(movimientos, 'm-cobre2', 'lb', ajustes)
    const inicial = libro.find((m) => m.clase === 'inicial')
    expect(inicial?.referencia).toBe('Inventario inicial')
    expect(inicial?.saldo).toBe(659)
  })
})

describe('promedio de compra (R14)', () => {
  const c40 = compra(2, [item('m-cobre2', 1000, [[40, 0]])], {
    proveedorId: 'p-fatima',
    fecha: '2026-12-06T10:00:00.000Z',
  })
  const c199 = compra(7, [item('m-cobre2', 1100, [[120, 0], [85, 6]])], {
    fecha: '2026-12-27T09:00:00.000Z',
  })
  const anulada = compra(5, [item('m-cobre2', 1050, [[80, 6]])], {
    estado: 'anulada',
    fecha: '2026-12-25T11:00:00.000Z',
    anuladoEn: '2026-12-25T12:00:00.000Z',
  })
  const deSucursal = compra(1, [item('m-cobre2', 850, [[200, 0], [200, 0]])], {
    proveedorId: SUCURSAL_ID,
    proveedorNombre: 'Tipitapa',
    origen: 'sucursal',
    fecha: '2026-12-26T10:00:00.000Z',
  })
  const movimientos = [c40, c199, anulada, deSucursal]

  it('pondera por libras y excluye la sucursal y las anuladas', () => {
    const p = promedioCompraEnRango(
      movimientos,
      'm-cobre2',
      'lb',
      '2026-12-01T00:00:00.000Z',
      '2026-12-28T00:00:00.000Z',
    )
    expect(p.cantidad).toBe(239)
    expect(p.invertidoCentavos).toBe(258900)
    expect(p.precioCentavos).toBe(1083)
  })

  it('respeta el rango de fechas', () => {
    const p = promedioCompraEnRango(
      movimientos,
      'm-cobre2',
      'lb',
      '2026-12-01T00:00:00.000Z',
      '2026-12-10T00:00:00.000Z',
    )
    expect(p.cantidad).toBe(40)
    expect(p.precioCentavos).toBe(1000)
  })

  it('sin compras en el lapso devuelve null y 0', () => {
    const p = promedioCompraEnRango(
      movimientos,
      'm-cobre2',
      'lb',
      '2026-11-01T00:00:00.000Z',
      '2026-11-10T00:00:00.000Z',
    )
    expect(p.precioCentavos).toBeNull()
    expect(p.cantidad).toBe(0)
    expect(p.invertidoCentavos).toBe(0)
  })
})

describe('reportes: dinero invertido y materiales comprados (R13)', () => {
  const c40 = compra(2, [item('m-cobre2', 1000, [[40, 0]])], {
    fecha: '2026-12-06T10:00:00.000Z',
  })
  const c199 = compra(7, [item('m-cobre2', 1100, [[120, 0], [85, 6]])], {
    fecha: '2026-12-27T09:00:00.000Z',
  })
  const anulada = compra(5, [item('m-cobre2', 1050, [[80, 6]])], {
    estado: 'anulada',
    fecha: '2026-12-25T11:00:00.000Z',
  })
  const deSucursal = compra(1, [item('m-cobre2', 850, [[200, 0], [200, 0]])], {
    proveedorId: SUCURSAL_ID,
    proveedorNombre: 'Tipitapa',
    origen: 'sucursal',
    fecha: '2026-12-26T10:00:00.000Z',
  })
  const movimientos = [c40, c199, anulada, deSucursal]
  const desde = '2026-12-01T00:00:00.000Z'
  const hasta = '2026-12-28T00:00:00.000Z'

  it('incluye la sucursal y excluye las anuladas', () => {
    expect(invertidoEnRango(movimientos, desde, hasta)).toBe(598900)
    const gramos = gramosCompradosEnRango(movimientos, 'm-cobre2', 'lb', desde, hasta)
    expect(redondearUnidad(gramos, 'lb')).toBe(639)
  })
})

describe('formatos de documentos', () => {
  it('numera las series: empresa, sucursal (T-) y venta (V-)', () => {
    expect(numeroDocumento('compra', 7)).toBe('00007')
    expect(numeroDocumento('compra', 3, 'sucursal')).toBe('T-00003')
    expect(numeroDocumento('venta', 2)).toBe('V-00002')
    expect(codigoDocumento({ tipo: 'compra', numero: 7 })).toBe('Factura 00007')
    expect(codigoDocumento({ tipo: 'compra', numero: 1, origen: 'sucursal' })).toBe('CrisMetal T-00001')
    expect(codigoDocumento({ tipo: 'venta', numero: 2 })).toBe('Venta V-00002')
  })

  it('lee precios escritos por la persona', () => {
    expect(parsearPrecio('11')).toBe(1100)
    expect(parsearPrecio('11.5')).toBe(1150)
    expect(parsearPrecio('11,50')).toBe(1150)
    expect(parsearPrecio('')).toBe(0)
  })

  it('el material de prueba conserva su unidad', () => {
    expect(COBRE2.unidad).toBe('lb')
  })
})
