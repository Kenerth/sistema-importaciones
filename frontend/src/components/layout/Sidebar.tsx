import s from './Sidebar.module.css'
import { cx } from '@/lib/cx'
import { Icon, type IconName } from '@/components/common/ui'

export type Pantalla =
  | 'compra'
  | 'facturas'
  | 'clientes'
  | 'inventario'
  | 'ventas'
  | 'reportes'
  | 'crismetal'

export const NAV: Array<{ id: Pantalla; etiqueta: string; icono: IconName }> = [
  { id: 'compra', etiqueta: 'Compra', icono: 'compra' },
  { id: 'facturas', etiqueta: 'Facturas', icono: 'facturas' },
  { id: 'clientes', etiqueta: 'Clientes', icono: 'clientes' },
  { id: 'inventario', etiqueta: 'Inventario', icono: 'inventario' },
  { id: 'ventas', etiqueta: 'Ventas', icono: 'ventas' },
  { id: 'reportes', etiqueta: 'Reportes', icono: 'reportes' },
]

export function Sidebar({
  pantalla,
  onNavegar,
}: {
  pantalla: Pantalla
  onNavegar: (pantalla: Pantalla) => void
}) {
  return (
    <aside className={cx(s.sidebar)}>
      <div className={cx(s.sidebarMarca)}>
        <span className={cx(s.sidebarLogo)}>
          <Icon name="reciclar" size={26} />
        </span>
        <span className={cx(s.sidebarTexto)}>
          Empresa Recicladora de Metales
          <span>Materiales no ferrosos</span>
        </span>
      </div>
      <nav className={cx(s.sidebarNav)} aria-label="Secciones">
        {NAV.map((item) => (
          <button
            key={item.id}
            className={cx(s.navItem, pantalla === item.id && s.activo)}
            aria-current={pantalla === item.id ? 'page' : undefined}
            onClick={() => onNavegar(item.id)}
          >
            <Icon name={item.icono} />
            {item.etiqueta}
          </button>
        ))}
      </nav>
      <div className={cx(s.sidebarPie)}>
        <button
          className={cx(s.navItem, pantalla === 'crismetal' && s.activo)}
          aria-current={pantalla === 'crismetal' ? 'page' : undefined}
          onClick={() => onNavegar('crismetal')}
        >
          <Icon name="compra" />
          CrisMetal
        </button>
      </div>
    </aside>
  )
}
