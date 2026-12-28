import type { ProveedorDto } from '../api/types'

/**
 * Builds the exact stale-cache notice shown while offline:
 * «sin conexión, datos de hace X».
 */
export function formatOfflineNotice(fetchedAt: string | null, nowMs: number): string {
  if (!fetchedAt) return 'sin conexión, no hay datos guardados todavía'
  const fetchedMs = Date.parse(fetchedAt)
  if (!Number.isFinite(fetchedMs)) return 'sin conexión, datos de hace un rato'
  const diffMs = Math.max(0, nowMs - fetchedMs)
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 1) return 'sin conexión, datos de hace menos de un minuto'
  const hours = Math.floor(minutes / 60)
  if (hours < 1) {
    return `sin conexión, datos de hace ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`
  }
  const days = Math.floor(hours / 24)
  if (days < 1) {
    return `sin conexión, datos de hace ${hours} ${hours === 1 ? 'hora' : 'horas'}`
  }
  return `sin conexión, datos de hace ${days} ${days === 1 ? 'día' : 'días'}`
}

/** Same warning copy used by the desktop sync protocol for rejected outbox operations. */
export function formatOutboxErrorWarning(errorCodes: string[]): string | null {
  const codes = errorCodes.filter((code) => typeof code === 'string' && code.trim() !== '')
  if (codes.length === 0) return null
  if (codes.length === 1) return `1 operación no se pudo sincronizar: ${codes[0]}`
  const unique = Array.from(new Set(codes))
  return `${codes.length} operaciones no se pudieron sincronizar: ${unique.join(', ')}`
}

/** Client advance balance: positive is pending material, negative is in favour, zero is settled. */
export function formatAnticipoEstado(saldoCentavos: number): string {
  if (saldoCentavos > 0) return 'pendiente de material'
  if (saldoCentavos < 0) return 'a favor'
  return 'al día'
}

export function formatOrigenPrecio(origen: 'propio' | 'general'): string {
  return origen === 'propio' ? 'Propio' : 'General'
}

export function formatListaPrecios(proveedor: ProveedorDto, precios: Array<{ clienteId: string }>): string {
  if (proveedor.esGeneral) return 'Precios generales'
  const hasOwn = precios.some((precio) => precio.clienteId === proveedor.id)
  return hasOwn ? 'Precios propios' : 'Precios generales'
}

export function formatTipoComprobante(tipo: 'compra' | 'venta'): string {
  return tipo === 'compra' ? 'Compra' : 'Venta'
}

export function formatEstadoComprobante(estado: 'vigente' | 'anulada'): string {
  return estado === 'vigente' ? 'Vigente' : 'Anulada'
}
