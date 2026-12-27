import type { ComprobanteCompra, Material, Precio, Proveedor } from '../data/mock'
import { nuevoId } from '../lib/calc'
import { numeroDocumento } from '../lib/format'
import { crearDraft, type CompraDraft } from './draft'

/** Una compra abierta: como una pestaña del navegador, cada una con su borrador. */
export interface Pestana {
  id: string
  draft: CompraDraft
  emitida: ComprobanteCompra | null
  enVistaPrevia: boolean
}

const CLAVE_PESTANAS = 'reciclaje.pestanas.v1'

export function nuevaPestana(
  materiales: Material[],
  precios: Precio[],
  draft?: CompraDraft,
): Pestana {
  return {
    id: nuevoId(),
    draft: draft ?? crearDraft('general', materiales, precios),
    emitida: null,
    enVistaPrevia: false,
  }
}

/** Texto de la pestaña: el proveedor, o el número emitido / la factura que corrige. */
export function etiquetaPestana(pestana: Pestana, proveedores: Proveedor[]): string {
  if (pestana.emitida) {
    return `${numeroDocumento('compra', pestana.emitida.numero)} · ${pestana.emitida.proveedorNombre}`
  }
  const nombre =
    proveedores.find((p) => p.id === pestana.draft.proveedorId)?.nombre ?? 'Cliente común'
  if (pestana.draft.corrigeA !== undefined) {
    return `Corrige ${String(pestana.draft.corrigeA).padStart(5, '0')} · ${nombre}`
  }
  return nombre
}

/** Las pestañas se guardan con su borrador; lo ya emitido no se restaura. */
export function guardarPestanas(pestanas: Pestana[], activaId: string): void {
  try {
    const datos = {
      activaId,
      pestanas: pestanas.map((p) => ({ id: p.id, draft: p.draft })),
    }
    window.localStorage.setItem(CLAVE_PESTANAS, JSON.stringify(datos))
  } catch {
    // sin almacenamiento disponible: las pestañas quedan en memoria
  }
}

export function cargarPestanas(
  materiales: Material[],
  precios: Precio[],
): { pestanas: Pestana[]; activaId: string } | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE_PESTANAS)
    if (!crudo) return null
    const datos = JSON.parse(crudo) as {
      activaId?: string
      pestanas?: Array<{ id?: string; draft?: CompraDraft }>
    } | null
    if (!datos || !Array.isArray(datos.pestanas) || datos.pestanas.length === 0) return null

    const pestanas: Pestana[] = []
    for (const guardada of datos.pestanas) {
      if (!guardada || typeof guardada.id !== 'string' || !guardada.draft) continue
      const draft = guardada.draft
      if (!Array.isArray(draft.items)) continue
      // Si la lista de materiales ya no coincide, se descarta la pestaña guardada.
      const coincide = materiales.every((m) => draft.items.some((it) => it.materialId === m.id))
      if (!coincide) continue
      pestanas.push({
        id: guardada.id,
        draft: {
          ...draft,
          abierto: null,
          anticipoAplicadoCentavos:
            typeof draft.anticipoAplicadoCentavos === 'number' ? draft.anticipoAplicadoCentavos : 0,
        },
        emitida: null,
        enVistaPrevia: false,
      })
    }
    if (pestanas.length === 0) return null

    const activaId = pestanas.some((p) => p.id === datos.activaId)
      ? (datos.activaId as string)
      : pestanas[0].id
    return { pestanas, activaId }
  } catch {
    return null
  }
}
