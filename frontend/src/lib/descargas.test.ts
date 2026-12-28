import { describe, expect, it } from 'vitest'
import type { ComprobanteCompra, ComprobanteVenta, Material } from '@sistema/shared'
import {
  centavosANumeroExcel,
  filasComprobante,
  nombreArchivoBorrador,
  nombreArchivoComprobante,
  numeroComprobanteVisible,
  textoPagoComprobante,
} from './descargas'

const materiales: Material[] = [
  { id: 'm-cobre2', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
  { id: 'm-lata', codigo: 'LA', nombre: 'Lata', unidad: 'lb' },
]

const compra: ComprobanteCompra = {
  id: 'c-1',
  numero: 9,
  tipo: 'compra',
  fecha: '2026-12-27T14:49:00.000Z',
  proveedorId: 'general',
  proveedorNombre: 'Rosa Pérez',
  estado: 'vigente',
  items: [
    {
      materialId: 'm-cobre2',
      precioCentavos: 1100,
      pesadas: [
        { id: 'p-1', peso: 120, tara: 0 },
        { id: 'p-2', peso: 85, tara: 6 },
      ],
    },
    {
      materialId: 'm-lata',
      precioCentavos: 210,
      pesadas: [{ id: 'p-3', peso: 60, tara: 2 }],
    },
  ],
  totalCentavos: 231080,
}

const venta: ComprobanteVenta = {
  id: 'v-1',
  numero: 2,
  tipo: 'venta',
  fecha: '2026-12-27T15:00:00.000Z',
  estado: 'vigente',
  items: [{ materialId: 'm-lata', cantidad: 58, precioCentavos: 210 }],
  totalCentavos: 12180,
}

describe('document download helpers', () => {
  it('builds the spec file names for company invoices, sales and CrisMetal', () => {
    expect(nombreArchivoComprobante(compra, 'pdf')).toBe('factura-00009.pdf')
    expect(nombreArchivoComprobante(compra, 'xlsx')).toBe('factura-00009.xlsx')
    expect(nombreArchivoComprobante(venta, 'pdf')).toBe('venta-V-00002.pdf')
    expect(nombreArchivoComprobante(venta, 'xlsx')).toBe('venta-V-00002.xlsx')
    const sucursal: ComprobanteCompra = { ...compra, id: 'c-2', numero: 3, origen: 'sucursal' }
    expect(nombreArchivoComprobante(sucursal, 'pdf')).toBe('CrisMetal-T-00003.pdf')
    expect(nombreArchivoComprobante(sucursal, 'xlsx')).toBe('CrisMetal-T-00003.xlsx')
  })

  it('names draft files for company and CrisMetal previews', () => {
    expect(nombreArchivoBorrador(false, 'pdf')).toBe('factura-borrador.pdf')
    expect(nombreArchivoBorrador(true, 'xlsx')).toBe('CrisMetal-borrador.xlsx')
  })

  it('builds purchase rows with integer weights and centavos', () => {
    const filas = filasComprobante(compra, materiales)
    expect(filas).toEqual([
      {
        nombre: 'Cobre No. 2',
        cantidad: 199,
        unidad: 'lb',
        precioCentavos: 1100,
        totalCentavos: 218900,
      },
      { nombre: 'Lata', cantidad: 58, unidad: 'lb', precioCentavos: 210, totalCentavos: 12180 },
    ])
    expect(filas.reduce((acc, fila) => acc + fila.totalCentavos, 0)).toBe(compra.totalCentavos)
  })

  it('builds sale rows with integer quantities and centavos', () => {
    expect(filasComprobante(venta, materiales)).toEqual([
      { nombre: 'Lata', cantidad: 58, unidad: 'lb', precioCentavos: 210, totalCentavos: 12180 },
    ])
  })

  it('formats payment lines in Nicaraguan córdobas', () => {
    expect(textoPagoComprobante(compra)).toBe('efectivo')
    expect(textoPagoComprobante({ ...compra, anticipoAplicadoCentavos: 150000 })).toBe(
      'anticipo C$ 1,500.00 + efectivo C$ 810.80',
    )
    expect(textoPagoComprobante({ ...compra, origen: 'sucursal' })).toBe(
      'a cuenta de la sucursal',
    )
    expect(textoPagoComprobante(venta)).toBe('efectivo')
  })

  it('formats visible document numbers and Excel centavos conversion', () => {
    expect(numeroComprobanteVisible(compra)).toBe('N° 00009')
    expect(numeroComprobanteVisible(venta)).toBe('N° V-00002')
    expect(numeroComprobanteVisible({ ...compra, origen: 'sucursal' })).toBe('N° T-00009')
    expect(numeroComprobanteVisible(compra, 'BORRADOR')).toBe('BORRADOR')
    expect(centavosANumeroExcel(231080)).toBe(2310.8)
  })
})
