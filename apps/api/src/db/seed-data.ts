/**
 * Datos iniciales del sistema (spec 02, "Datos iniciales (seed)").
 * Montos en centavos enteros; los 13 materiales del talonario arrancan por libra.
 */
export interface MaterialSeed {
  codigo: string
  nombre: string
  unidad: 'lb' | 'kg'
}

export const MATERIALS: readonly MaterialSeed[] = [
  { codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
  { codigo: 'C1', nombre: 'Cobre No. 1', unidad: 'lb' },
  { codigo: 'BR', nombre: 'Bronce', unidad: 'lb' },
  { codigo: 'LA', nombre: 'Lata', unidad: 'lb' },
  { codigo: 'RL', nombre: 'Radiador Latón', unidad: 'lb' },
  { codigo: 'CO', nombre: 'Condensador', unidad: 'lb' },
  { codigo: 'AI', nombre: 'Acero Inoxidable', unidad: 'lb' },
  { codigo: 'AM', nombre: 'Aluminio Mixto', unidad: 'lb' },
  { codigo: 'HI', nombre: 'Hierro', unidad: 'lb' },
  { codigo: 'AL', nombre: 'Alambre', unidad: 'lb' },
  { codigo: 'BA', nombre: 'Batería', unidad: 'lb' },
  { codigo: 'HU', nombre: 'Hule', unidad: 'lb' },
  { codigo: 'LI', nombre: 'Litografía', unidad: 'lb' },
] as const

/** Lista general ("Cliente común"), por código de material y en centavos por libra. */
export const GENERAL_PRICES_CENTAVOS: Readonly<Record<string, number>> = {
  C2: 1000,
  C1: 1200,
  BR: 850,
  LA: 200,
  RL: 550,
  CO: 350,
  AI: 300,
  AM: 250,
  HI: 100,
  AL: 200,
  BA: 150,
  HU: 50,
  LI: 25,
}

/** Lista propia de la sucursal (CrisMetal / Tipitapa); no hereda la general (R13). */
export const SUCURSAL_PRICES_CENTAVOS: Readonly<Record<string, number>> = {
  C2: 850,
  C1: 1000,
  BR: 700,
  LA: 160,
  RL: 450,
  CO: 300,
  AI: 250,
  AM: 200,
  HI: 80,
  AL: 160,
  BA: 120,
  HU: 40,
  LI: 20,
}

export const GENERAL_PROVIDER_NAME = 'Cliente común'
export const SUCURSAL_PROVIDER_NAME = 'Tipitapa'
export const HOME_BRANCH_NAME = 'Casa central'

/** Próximo número de cada serie al arrancar (spec 02, seed 8). */
export const INITIAL_NUMBERING = { compraEmpresa: 1, compraSucursal: 1, venta: 1 } as const
