import styles from './Sidebar.module.css'
import { cx } from '@/lib/cx'
import { Icon } from '@/components/common/ui'
import { NAV, NAV_CRISMETAL, type Pantalla } from '@/lib/navegacion'

export function Sidebar({
  pantalla,
  onNavegar,
}: {
  pantalla: Pantalla
  onNavegar: (pantalla: Pantalla) => void
}) {
  return (
    <aside className={cx(styles.sidebar)}>
      <div className={cx(styles.sidebarMarca)}>
        <span className={cx(styles.sidebarLogo)}>
          <Icon name="reciclar" size={26} />
        </span>
        <span className={cx(styles.sidebarTexto)}>
          Empresa Recicladora de Metales
          <span>Materiales no ferrosos</span>
        </span>
      </div>
      <nav className={cx(styles.sidebarNav)} aria-label="Secciones">
        {NAV.map((item) => (
          <button
            key={item.id}
            className={cx(styles.navItem, pantalla === item.id && styles.activo)}
            aria-current={pantalla === item.id ? 'page' : undefined}
            onClick={() => onNavegar(item.id)}
          >
            <Icon name={item.icono} />
            {item.etiqueta}
          </button>
        ))}
      </nav>
      <div className={cx(styles.sidebarPie)}>
        <button
          className={cx(styles.navItem, pantalla === 'crismetal' && styles.activo)}
          aria-current={pantalla === 'crismetal' ? 'page' : undefined}
          onClick={() => onNavegar('crismetal')}
        >
          <Icon name={NAV_CRISMETAL.icono} />
          {NAV_CRISMETAL.etiqueta}
        </button>
      </div>
    </aside>
  )
}
