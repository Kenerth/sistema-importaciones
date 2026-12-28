import type { CompraItem, Material, Pesada, Precio } from './types'
import { cantidadDePesadas, materialPorId, precioEfectivo, totalCentavos } from './calc'

export interface DraftItem {
  materialId: string
  /** Price applied to this invoice (in centavos). 0 = missing price. */
  precioCentavos: number
  /** Provider list price when selected. `null` = no price was available. */
  precioListaCentavos: number | null
  pesadas: Pesada[]
}

export interface CompraDraft {
  proveedorId: string
  items: DraftItem[]
  abierto: string | null
  /** Number of the invoice this purchase corrects, when started from "Corregir". */
  corrigeA?: number
  /** Part of the total paid with the provider's advance (in centavos). */
  anticipoAplicadoCentavos: number
}

export function crearDraft(proveedorId: string, materiales: Material[], precios: Precio[]): CompraDraft {
  return {
    proveedorId,
    abierto: null,
    anticipoAplicadoCentavos: 0,
    items: materiales.map((m) => {
      const precio = precioEfectivo(precios, proveedorId, m.id)
      return {
        materialId: m.id,
        precioCentavos: precio ?? 0,
        precioListaCentavos: precio,
        pesadas: [],
      }
    }),
  }
}

/** Switching provider reloads the new price list and clears the applied advance;
 *  scale lines stay untouched. */
export function draftConProveedor(
  draft: CompraDraft,
  proveedorId: string,
  precios: Precio[],
): CompraDraft {
  return {
    ...draft,
    proveedorId,
    anticipoAplicadoCentavos: 0,
    items: draft.items.map((it) => {
      const precio = precioEfectivo(precios, proveedorId, it.materialId)
      return { ...it, precioCentavos: precio ?? 0, precioListaCentavos: precio }
    }),
  }
}

export function cantidadDeItemDraft(item: DraftItem): number {
  return cantidadDePesadas(item.pesadas)
}

export function itemsConCantidad(draft: CompraDraft): DraftItem[] {
  return draft.items.filter((it) => cantidadDeItemDraft(it) > 0)
}

export function totalDraft(draft: CompraDraft): number {
  return draft.items.reduce(
    (acc, it) => acc + totalCentavos(cantidadDeItemDraft(it), it.precioCentavos),
    0,
  )
}

export function hayPesadas(draft: CompraDraft): boolean {
  return draft.items.some((it) => it.pesadas.length > 0)
}

/** Problems that block the preview screen. */
export function problemasDraft(draft: CompraDraft, materiales: Material[]): string[] {
  const problemas: string[] = []
  const conCantidad = itemsConCantidad(draft)
  if (conCantidad.length === 0) {
    problemas.push('Todavía no hay ninguna pesada cargada.')
    return problemas
  }
  for (const item of conCantidad) {
    if (item.precioCentavos <= 0) {
      const nombre = materialPorId(materiales, item.materialId)?.nombre ?? item.materialId
      problemas.push(`Falta el precio de ${nombre}.`)
    }
  }
  return problemas
}

/** Prices the provider does not have in its list (or that differ from it). */
export function preciosCambiados(
  draft: CompraDraft,
  materiales: Material[],
): Array<{ materialId: string; nombre: string; de: number | null; a: number }> {
  return itemsConCantidad(draft)
    .filter((it) => it.precioCentavos > 0 && it.precioCentavos !== it.precioListaCentavos)
    .map((it) => ({
      materialId: it.materialId,
      nombre: materialPorId(materiales, it.materialId)?.nombre ?? it.materialId,
      de: it.precioListaCentavos,
      a: it.precioCentavos,
    }))
}

export function draftACompraItems(draft: CompraDraft): CompraItem[] {
  return itemsConCantidad(draft).map((it) => ({
    materialId: it.materialId,
    precioCentavos: it.precioCentavos,
    pesadas: it.pesadas.filter((p) => p.peso > 0),
  }))
}

/** Advance actually applicable: no more than total and no more than balance. */
export function anticipoAplicable(draft: CompraDraft, saldoCliente: number): number {
  return Math.max(0, Math.min(draft.anticipoAplicadoCentavos, totalDraft(draft), saldoCliente))
}
