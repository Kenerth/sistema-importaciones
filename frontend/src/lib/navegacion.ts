import type { IconName } from '@/components/common/ui'

export type Pantalla =
  | 'compra'
  | 'facturas'
  | 'clientes'
  | 'inventario'
  | 'ventas'
  | 'reportes'
  | 'crismetal'

export interface Ruta {
  pantalla: Pantalla
  buscar?: string
  materialId?: string
}

export interface NavItem {
  id: Pantalla
  etiqueta: string
  icono: IconName
}

export const NAV: NavItem[] = [
  { id: 'compra', etiqueta: 'Compra', icono: 'compra' },
  { id: 'facturas', etiqueta: 'Facturas', icono: 'facturas' },
  { id: 'clientes', etiqueta: 'Clientes', icono: 'clientes' },
  { id: 'inventario', etiqueta: 'Inventario', icono: 'inventario' },
  { id: 'ventas', etiqueta: 'Ventas', icono: 'ventas' },
  { id: 'reportes', etiqueta: 'Reportes', icono: 'reportes' },
]

export const NAV_CRISMETAL: NavItem = {
  id: 'crismetal',
  etiqueta: 'CrisMetal',
  icono: 'compra',
}

export const TABS: NavItem[] = NAV.filter((item) =>
  ['compra', 'facturas', 'clientes', 'inventario'].includes(item.id),
)

export function parsearRutaHash(hash = window.location.hash): Ruta {
  const limpio = hash.replace(/^#\/?/, '')
  const [pantalla, arg] = limpio.split('/')
  if (pantalla === 'facturas') return { pantalla: 'facturas', buscar: arg || undefined }
  if (pantalla === 'clientes') return { pantalla: 'clientes' }
  if (pantalla === 'inventario') return { pantalla: 'inventario', materialId: arg || undefined }
  if (pantalla === 'ventas') return { pantalla: 'ventas' }
  if (pantalla === 'reportes') return { pantalla: 'reportes' }
  if (pantalla === 'crismetal') return { pantalla: 'crismetal' }
  return { pantalla: 'compra' }
}
