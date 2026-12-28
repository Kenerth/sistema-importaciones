import styles from './MobileNav.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import { Icon } from '@/components/common/ui'
import { NAV, NAV_CRISMETAL, TABS, type Pantalla } from '@/lib/navegacion'

export function MobileNav({
  pantalla,
  onNavegar,
  onAcciones,
}: {
  pantalla: Pantalla
  onNavegar: (pantalla: Pantalla) => void
  onAcciones: () => void
}) {
  const [menuAbierto, setMenuAbierto] = useState(false)

  useEffect(() => {
    if (!menuAbierto) return
    function alPresionar(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuAbierto(false)
    }
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [menuAbierto])

  function navegar(id: Pantalla) {
    setMenuAbierto(false)
    onNavegar(id)
  }

  return (
    <>
      <button
        type="button"
        className={cx(styles.hamburguesa)}
        aria-label="Abrir menú"
        aria-controls="menu-movil"
        aria-expanded={menuAbierto}
        onClick={() => setMenuAbierto(true)}
      >
        <Icon name="menu" />
      </button>

      <div
        className={cx(styles.menuScrim, menuAbierto && styles.visible)}
        onClick={() => setMenuAbierto(false)}
      />

      <nav
        id="menu-movil"
        className={cx(styles.menuDrawer, menuAbierto && styles.abierto)}
        aria-label="Menú principal"
      >
        <div className={cx(styles.menuHead)}>
          <span className={cx(styles.menuLogo)}>
            <Icon name="reciclar" size={22} />
          </span>
          <span className={cx(styles.menuTexto)}>
            Empresa Recicladora de Metales
            <span>Materiales no ferrosos</span>
          </span>
          <button
            type="button"
            className={cx(styles.menuCerrar)}
            aria-label="Cerrar menú"
            onClick={() => setMenuAbierto(false)}
          >
            <Icon name="equis" />
          </button>
        </div>
        <div className={cx(styles.menuNav)}>
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cx(styles.navItem, pantalla === item.id && styles.activo)}
              aria-current={pantalla === item.id ? 'page' : undefined}
              onClick={() => navegar(item.id)}
            >
              <Icon name={item.icono} />
              {item.etiqueta}
            </button>
          ))}
        </div>
        <div className={cx(styles.menuPie)}>
          <button
            type="button"
            className={cx(styles.navItem, pantalla === 'crismetal' && styles.activo)}
            aria-current={pantalla === 'crismetal' ? 'page' : undefined}
            onClick={() => navegar('crismetal')}
          >
            <Icon name={NAV_CRISMETAL.icono} />
            {NAV_CRISMETAL.etiqueta}
          </button>
          <div className={cx(styles.usuario)}>
            Operadora
            <span>PC del mostrador</span>
          </div>
        </div>
      </nav>

      <nav className={cx(styles.bottomNav)} aria-label="Secciones principales">
        {TABS.slice(0, 2).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={cx(styles.bnavItem, pantalla === tab.id && styles.activo)}
            aria-current={pantalla === tab.id ? 'page' : undefined}
            onClick={() => onNavegar(tab.id)}
          >
            <Icon name={tab.icono} size={23} />
            <span>{tab.etiqueta}</span>
          </button>
        ))}
        <button
          type="button"
          className={cx(styles.fabNav)}
          aria-label="Acciones rápidas"
          aria-haspopup="dialog"
          onClick={onAcciones}
        >
          <Icon name="mas" size={26} />
        </button>
        {TABS.slice(2).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={cx(styles.bnavItem, pantalla === tab.id && styles.activo)}
            aria-current={pantalla === tab.id ? 'page' : undefined}
            onClick={() => onNavegar(tab.id)}
          >
            <Icon name={tab.icono} size={23} />
            <span>{tab.etiqueta}</span>
          </button>
        ))}
      </nav>
    </>
  )
}
