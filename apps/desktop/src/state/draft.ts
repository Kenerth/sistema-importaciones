import type { CompraItem, Material, Pesada, Precio } from '../data/mock'
import { cantidadDePesadas, materialPorId, precioEfectivo, totalCentavos } from '../lib/calc'

export interface DraftItem {
  materialId: string
  /** Precio que se va a aplicar en esta factura (en centavos). 0 = sin precio. */
  precioCentavos: number
  /** Precio de la lista del proveedor al elegirlo. `null` = no había precio. */
  precioListaCentavos: number | null
  pesadas: Pesada[]
}

export interface CompraDraft {
  proveedorId: string
  items: DraftItem[]
  abierto: string | null
  /** Número de la factura que esta compra corrige, si viene de "Corregir". */
  corrigeA?: number
}

const CLAVE_BORRADOR = 'reciclaje.borrador.v1'

export function crearDraft(proveedorId: string, materiales: Material[], precios: Precio[]): CompraDraft {
  return {
    proveedorId,
    abierto: null,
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

/** Al cambiar de proveedor se recargan los precios de la nueva lista; las pesadas quedan. */
export function draftConProveedor(
  draft: CompraDraft,
  proveedorId: string,
  precios: Precio[],
): CompraDraft {
  return {
    ...draft,
    proveedorId,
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

/** Problemas que impiden ver la vista previa. */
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

/** Precios que el proveedor no tiene en su lista (o que difieren de ella). */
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

// --- Borrador en el disco (localStorage): si se cierra la app no se pierde ---

export function guardarDraft(draft: CompraDraft): void {
  try {
    window.localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(draft))
  } catch {
    // sin almacenamiento disponible: el borrador queda en memoria
  }
}

export function cargarDraft(): CompraDraft | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE_BORRADOR)
    if (!crudo) return null
    const valor = JSON.parse(crudo) as CompraDraft
    if (!valor || !Array.isArray(valor.items)) return null
    return valor
  } catch {
    return null
  }
}

export function borrarDraft(): void {
  try {
    window.localStorage.removeItem(CLAVE_BORRADOR)
  } catch {
    // nada
  }
}
