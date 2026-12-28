import { describe, expect, it } from 'vitest'
import {
  anticipoAplicable,
  cantidadDeItemDraft,
  crearDraft,
  draftACompraItems,
  draftConProveedor,
  hayPesadas,
  itemsConCantidad,
  preciosCambiados,
  problemasDraft,
  totalDraft,
  type CompraDraft,
  type DraftItem,
} from './draft'
import { monto } from './format'
import type { Material, Pesada, Precio } from './types'

const materiales: Material[] = [
  { id: 'm-cobre2', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
  { id: 'm-lata', codigo: 'L', nombre: 'Lata', unidad: 'lb' },
  { id: 'm-hierro', codigo: 'H', nombre: 'Hierro', unidad: 'lb' },
]

const precios: Precio[] = [
  { clienteId: 'general', materialId: 'm-cobre2', precioCentavos: 1100 },
  { clienteId: 'general', materialId: 'm-lata', precioCentavos: 210 },
  { clienteId: 'p-rosa', materialId: 'm-cobre2', precioCentavos: 1200 },
]

let contador = 0
function pesada(peso: number, tara: number): Pesada {
  contador += 1
  return { id: `ps-${contador}`, peso, tara }
}

function conPesadas(draft: CompraDraft, porMaterial: Record<string, Pesada[]>): CompraDraft {
  return {
    ...draft,
    items: draft.items.map((it) =>
      porMaterial[it.materialId] ? { ...it, pesadas: porMaterial[it.materialId] } : it,
    ),
  }
}

function draftEjemplo(): CompraDraft {
  const base = crearDraft('general', materiales, precios)
  return conPesadas(base, {
    'm-cobre2': [pesada(120, 0), pesada(85, 6)],
    'm-lata': [pesada(60, 2)],
  })
}

function itemDe(draft: CompraDraft, materialId: string): DraftItem {
  const item = draft.items.find((it) => it.materialId === materialId)
  if (!item) throw new Error(`missing item ${materialId}`)
  return item
}

describe('reglas de borrador de compra (S3, S5)', () => {
  it('calcula pesadas 120/0 y 85/6 => 199 lb; 60/2 => 58 lb y total C$ 2,310.80', () => {
    const draft = draftEjemplo()
    expect(cantidadDeItemDraft(itemDe(draft, 'm-cobre2'))).toBe(199)
    expect(cantidadDeItemDraft(itemDe(draft, 'm-lata'))).toBe(58)
    expect(totalDraft(draft)).toBe(231080)
    expect(monto(totalDraft(draft))).toBe('C$ 2,310.80')
  })

  it('aplica anticipo C$ 1,500 => efectivo C$ 810.80', () => {
    const draft = { ...draftEjemplo(), anticipoAplicadoCentavos: 150000 }
    const aplicado = anticipoAplicable(draft, 200000)
    expect(aplicado).toBe(150000)
    expect(monto(totalDraft(draft) - aplicado)).toBe('C$ 810.80')
  })

  it('recorta anticipo C$ 3,000 a C$ 2,310.80 y deja saldo C$ 689.20', () => {
    const draft = { ...draftEjemplo(), anticipoAplicadoCentavos: 300000 }
    const saldo = 300000
    const aplicado = anticipoAplicable(draft, saldo)
    expect(aplicado).toBe(231080)
    expect(monto(totalDraft(draft) - aplicado)).toBe('C$ 0.00')
    expect(monto(saldo - aplicado)).toBe('C$ 689.20')
  })

  it('recorta el anticipo también al saldo disponible', () => {
    const draft = { ...draftEjemplo(), anticipoAplicadoCentavos: 300000 }
    expect(anticipoAplicable(draft, 100000)).toBe(100000)
    expect(anticipoAplicable({ ...draft, anticipoAplicadoCentavos: -50 }, 100000)).toBe(0)
  })

  it('pide la primera pesada con el mensaje exacto', () => {
    const draft = crearDraft('general', materiales, precios)
    expect(problemasDraft(draft, materiales)).toEqual(['Todavía no hay ninguna pesada cargada.'])
  })

  it('pide el precio del material con el mensaje exacto', () => {
    const sinPrecio = crearDraft('general', materiales, [
      { clienteId: 'general', materialId: 'm-lata', precioCentavos: 210 },
    ])
    const draft = conPesadas(sinPrecio, {
      'm-cobre2': [pesada(120, 0)],
      'm-lata': [pesada(60, 2)],
    })
    expect(itemDe(draft, 'm-cobre2').precioCentavos).toBe(0)
    expect(itemDe(draft, 'm-cobre2').precioListaCentavos).toBeNull()
    expect(problemasDraft(draft, materiales)).toEqual(['Falta el precio de Cobre No. 2.'])
  })

  it('una pesada con tara > peso no suma al total ni a la cantidad', () => {
    const base = crearDraft('general', materiales, precios)
    const draft = conPesadas(base, { 'm-cobre2': [pesada(50, 60)] })
    expect(cantidadDeItemDraft(itemDe(draft, 'm-cobre2'))).toBe(0)
    expect(totalDraft(draft)).toBe(0)
    expect(hayPesadas(draft)).toBe(true)
    expect(itemsConCantidad(draft)).toHaveLength(0)
    expect(problemasDraft(draft, materiales)).toEqual(['Todavía no hay ninguna pesada cargada.'])
  })

  it('cambiar de proveedor recarga su lista, limpia el anticipo y conserva pesadas', () => {
    const draft = { ...draftEjemplo(), anticipoAplicadoCentavos: 150000 }
    const rosa = draftConProveedor(draft, 'p-rosa', precios)
    expect(rosa.proveedorId).toBe('p-rosa')
    expect(rosa.anticipoAplicadoCentavos).toBe(0)
    expect(itemDe(rosa, 'm-cobre2').precioCentavos).toBe(1200)
    expect(itemDe(rosa, 'm-cobre2').precioListaCentavos).toBe(1200)
    expect(itemDe(rosa, 'm-lata').precioCentavos).toBe(210)
    expect(itemDe(rosa, 'm-cobre2').pesadas).toHaveLength(2)
  })

  it('detecta precios cambiados respecto de la lista del proveedor', () => {
    const draft = draftEjemplo()
    const conCambio = {
      ...draft,
      items: draft.items.map((it) =>
        it.materialId === 'm-cobre2' ? { ...it, precioCentavos: 1200 } : it,
      ),
    }
    expect(preciosCambiados(conCambio, materiales)).toEqual([
      { materialId: 'm-cobre2', nombre: 'Cobre No. 2', de: 1100, a: 1200 },
    ])
    expect(preciosCambiados(draft, materiales)).toEqual([])
  })

  it('arma los items de compra solo con materiales que tienen cantidad', () => {
    const base = draftEjemplo()
    const draft = {
      ...base,
      items: base.items.map((it) =>
        it.materialId === 'm-lata'
          ? { ...it, pesadas: [pesada(0, 0), pesada(60, 2)] }
          : it,
      ),
    }
    const items = draftACompraItems(draft)
    expect(items).toHaveLength(2)
    expect(items[0]).toEqual({
      materialId: 'm-cobre2',
      precioCentavos: 1100,
      pesadas: [draft.items[0].pesadas[0], draft.items[0].pesadas[1]],
    })
    expect(items[1].pesadas).toHaveLength(1)
    expect(items[1].pesadas[0]).toMatchObject({ peso: 60, tara: 2 })
  })
})
