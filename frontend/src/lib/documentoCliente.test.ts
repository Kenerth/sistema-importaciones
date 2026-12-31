import { describe, expect, it } from 'vitest'
import type {
  Material,
  MovimientoAnticipo,
  MovimientoPrestamo,
  Precio,
  Proveedor,
} from '@sistema/shared'
import { construirDocumentoCliente, nombreArchivoCliente } from './documentoCliente'

const materiales: Material[] = [
  { id: 'm-cobre2', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
  { id: 'm-lata', codigo: 'LA', nombre: 'Lata', unidad: 'lb' },
  { id: 'm-aluminio', codigo: 'AL', nombre: 'Aluminio', unidad: 'kg' },
]

const cliente: Proveedor = {
  id: 'c-rosa',
  nombre: 'Rosa Pérez',
  telefono: '8888-1111',
}

const precios: Precio[] = [
  { clienteId: 'general', materialId: 'm-cobre2', precioCentavos: 1000 },
  { clienteId: 'general', materialId: 'm-lata', precioCentavos: 210 },
  { clienteId: 'c-rosa', materialId: 'm-cobre2', precioCentavos: 1100 },
]

const anticipos: MovimientoAnticipo[] = [
  {
    id: 'a-1',
    clienteId: 'c-rosa',
    fecha: '2026-12-20T10:00:00.000Z',
    tipo: 'entrega',
    montoCentavos: 50000,
    nota: 'adelanto para acopio',
  },
  {
    id: 'a-2',
    clienteId: 'c-rosa',
    fecha: '2026-12-22T10:00:00.000Z',
    tipo: 'aplicacion',
    montoCentavos: 20000,
    facturaNumero: 7,
  },
  {
    id: 'a-3',
    clienteId: 'c-rosa',
    fecha: '2026-12-23T10:00:00.000Z',
    tipo: 'reverso',
    montoCentavos: 5000,
    facturaNumero: 7,
  },
  {
    id: 'a-otro',
    clienteId: 'c-juan',
    fecha: '2026-12-21T10:00:00.000Z',
    tipo: 'entrega',
    montoCentavos: 99900,
  },
]

const prestamos: MovimientoPrestamo[] = [
  {
    id: 'p-1',
    clienteId: 'c-rosa',
    fecha: '2026-12-18T10:00:00.000Z',
    tipo: 'prestamo',
    montoCentavos: 100000,
    nota: 'para herramienta',
  },
  {
    id: 'p-2',
    clienteId: 'c-rosa',
    fecha: '2026-12-21T10:00:00.000Z',
    tipo: 'abono',
    montoCentavos: 30000,
    facturaNumero: 8,
  },
  {
    id: 'p-3',
    clienteId: 'c-rosa',
    fecha: '2026-12-24T10:00:00.000Z',
    tipo: 'reverso',
    montoCentavos: 5000,
    facturaNumero: 8,
  },
  {
    id: 'p-otro',
    clienteId: 'c-juan',
    fecha: '2026-12-19T10:00:00.000Z',
    tipo: 'prestamo',
    montoCentavos: 77700,
  },
]

const datos = { materiales, precios, anticipos, prestamos }

describe('documento del cliente', () => {
  it('includes only the sections that are checked', () => {
    const soloPrecios = construirDocumentoCliente(cliente, datos, {
      precios: true,
      anticipos: false,
      prestamos: false,
    })
    expect(soloPrecios.secciones.precios?.filas).toHaveLength(3)
    expect(soloPrecios.secciones.anticipos).toBeUndefined()
    expect(soloPrecios.secciones.prestamos).toBeUndefined()

    const soloAnticipos = construirDocumentoCliente(cliente, datos, {
      precios: false,
      anticipos: true,
      prestamos: false,
    })
    expect(soloAnticipos.secciones.precios).toBeUndefined()
    expect(soloAnticipos.secciones.anticipos?.movimientos).toHaveLength(3)
    expect(soloAnticipos.secciones.prestamos).toBeUndefined()

    const soloPrestamos = construirDocumentoCliente(cliente, datos, {
      precios: false,
      anticipos: false,
      prestamos: true,
    })
    expect(soloPrestamos.secciones.precios).toBeUndefined()
    expect(soloPrestamos.secciones.anticipos).toBeUndefined()
    expect(soloPrestamos.secciones.prestamos?.movimientos).toHaveLength(3)

    const todo = construirDocumentoCliente(cliente, datos, {
      precios: true,
      anticipos: true,
      prestamos: true,
    })
    expect(todo.secciones.precios).toBeDefined()
    expect(todo.secciones.anticipos).toBeDefined()
    expect(todo.secciones.prestamos).toBeDefined()
  })

  it('carries the client data on the document', () => {
    const doc = construirDocumentoCliente(cliente, datos, {
      precios: true,
      anticipos: false,
      prestamos: false,
    })
    expect(doc.cliente.nombre).toBe('Rosa Pérez')
    expect(doc.cliente.telefono).toBe('8888-1111')
  })

  it('builds the price rows with the effective price and origin', () => {
    const doc = construirDocumentoCliente(cliente, datos, {
      precios: true,
      anticipos: false,
      prestamos: false,
    })
    expect(doc.secciones.precios?.filas).toEqual([
      {
        materialId: 'm-cobre2',
        nombre: 'Cobre No. 2',
        unidad: 'lb',
        precioCentavos: 1100,
        origen: 'propio',
      },
      {
        materialId: 'm-lata',
        nombre: 'Lata',
        unidad: 'lb',
        precioCentavos: 210,
        origen: 'general',
      },
      {
        materialId: 'm-aluminio',
        nombre: 'Aluminio',
        unidad: 'kg',
        precioCentavos: null,
        origen: 'general',
      },
    ])
  })

  it('marks every price as general for the general price list', () => {
    const general: Proveedor = { id: 'general', nombre: 'Lista general', esGeneral: true }
    const doc = construirDocumentoCliente(general, datos, {
      precios: true,
      anticipos: false,
      prestamos: false,
    })
    expect(doc.secciones.precios?.filas.every((f) => f.origen === 'general')).toBe(true)
    expect(doc.secciones.precios?.filas[0].precioCentavos).toBe(1000)
  })

  it('builds the anticipo section with saldo and movements of the client', () => {
    const doc = construirDocumentoCliente(cliente, datos, {
      precios: false,
      anticipos: true,
      prestamos: false,
    })
    const anticipo = doc.secciones.anticipos
    expect(anticipo?.saldoCentavos).toBe(35000)
    expect(anticipo?.movimientos).toEqual([
      {
        fecha: '2026-12-23T10:00:00.000Z',
        descripcion: 'Devuelto por anulación de la factura 00007',
        montoCentavos: 5000,
        signo: '+',
      },
      {
        fecha: '2026-12-22T10:00:00.000Z',
        descripcion: 'Aplicado a la factura 00007',
        montoCentavos: 20000,
        signo: '−',
      },
      {
        fecha: '2026-12-20T10:00:00.000Z',
        descripcion: 'Anticipo entregado · adelanto para acopio',
        montoCentavos: 50000,
        signo: '+',
      },
    ])
  })

  it('builds the prestamo section with deuda and movements of the client', () => {
    const doc = construirDocumentoCliente(cliente, datos, {
      precios: false,
      anticipos: false,
      prestamos: true,
    })
    const prestamo = doc.secciones.prestamos
    expect(prestamo?.deudaCentavos).toBe(75000)
    expect(prestamo?.movimientos).toEqual([
      {
        fecha: '2026-12-24T10:00:00.000Z',
        descripcion: 'Devuelto por anulación de la factura 00008',
        montoCentavos: 5000,
        signo: '+',
      },
      {
        fecha: '2026-12-21T10:00:00.000Z',
        descripcion: 'Abonado desde la factura 00008',
        montoCentavos: 30000,
        signo: '−',
      },
      {
        fecha: '2026-12-18T10:00:00.000Z',
        descripcion: 'Préstamo entregado · para herramienta',
        montoCentavos: 100000,
        signo: '+',
      },
    ])
  })

  it('names the file with a lowercase ascii slug and a fallback', () => {
    expect(nombreArchivoCliente(cliente, 'pdf')).toBe('precios-rosa-perez.pdf')
    expect(nombreArchivoCliente(cliente, 'xlsx')).toBe('precios-rosa-perez.xlsx')
    expect(nombreArchivoCliente({ id: 'c-2', nombre: 'Ñoño & Cía.' }, 'pdf')).toBe(
      'precios-nono-cia.pdf',
    )
    expect(nombreArchivoCliente({ id: 'c-3', nombre: '  ***  ' }, 'xlsx')).toBe(
      'precios-cliente.xlsx',
    )
  })
})
