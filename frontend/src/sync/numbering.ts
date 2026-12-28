import {
  NumberRangeExhaustedError,
  SIN_NUMEROS_DISPONIBLES,
  type NumberingRangeRow,
  type NumberingSerie,
} from '@/db/repository'

export const SIN_NUMEROS_MESSAGE = SIN_NUMEROS_DISPONIBLES
export { NumberRangeExhaustedError }
export type { NumberingRangeRow, NumberingSerie }

export interface NumberAllocation {
  numero: number
  rangeUpdate: { id: string; siguiente: number }
  ranges: NumberingRangeRow[]
}

/** Picks the next number from the local reserved ranges without mutating the input. */
export function allocateNumberFromRanges(
  ranges: NumberingRangeRow[],
  serie: NumberingSerie,
): NumberAllocation | null {
  const active = ranges
    .filter((range) => range.serie === serie && range.siguiente <= range.hasta)
    .sort((a, b) => (a.siguiente !== b.siguiente ? a.siguiente - b.siguiente : a.desde - b.desde))[0]
  if (!active) return null
  const numero = active.siguiente
  const siguiente = numero + 1
  return {
    numero,
    rangeUpdate: { id: active.id, siguiente },
    ranges: ranges.map((range) => (range.id === active.id ? { ...range, siguiente } : range)),
  }
}

export function hasActiveNumberingRange(
  ranges: NumberingRangeRow[],
  serie: NumberingSerie,
): boolean {
  return ranges.some((range) => range.serie === serie && range.siguiente <= range.hasta)
}
