import { describe, expect, it } from 'vitest'
import type { ComprobanteCompra, Material } from '@sistema/shared'
import logoEmpresa from '@/assets/logo-empresa.png?inline'
import { construirDocDefinition } from './pdfDocumento'

const materiales: Material[] = [
  { id: 'm-cobre2', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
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
      pesadas: [{ id: 'p-1', peso: 199, tara: 0 }],
    },
  ],
  totalCentavos: 218900,
}

describe('PDF del comprobante', () => {
  it('lleva el logo de la empresa en el encabezado', () => {
    const doc = construirDocDefinition(compra, materiales, {})
    const contenido = doc.content as Array<Record<string, unknown>>
    const encabezado = contenido[0].columns as Array<Record<string, unknown>>
    const bloqueEmpresa = encabezado[0].columns as Array<Record<string, unknown>>
    expect(bloqueEmpresa[0].image).toBe(logoEmpresa)
    expect(String(bloqueEmpresa[0].image)).toMatch(/^data:image\/png;base64,/)
  })
})
