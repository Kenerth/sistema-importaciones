import s from './MobileNav.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import { Icon, type IconName } from '@/components/common/ui'
import { NAV, type Pantalla } from './Sidebar'

const TABS: Array<{ id: Pantalla; etiqueta: string; icono: IconName }> = [
  { id: 'compra', etiqueta: 'Compra', icono: 'compra' },
  { id: 'facturas', etiqueta: 'Facturas', icono: 'facturas' },
  { id: 'clientes', etiqueta: 'Clientes', icono: 'clientes' },
  { id: 'inventario', etiqueta: 'Inventario', icono: 'inventario' },
]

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
        className={cx(s.hamburguesa)}
        aria-label="Abrir menú"
        aria-controls="menu-movil"
        aria-expanded={menuAbierto}
        onClick={() => setMenuAbierto(true)}
      >
        <Icon name="menu" />
      </button>

      <div
        className={cx(s.menuScrim, menuAbierto && s.visible)}
        onClick={() => setMenuAbierto(false)}
      />

      <nav
        id="menu-movil"
        className={cx(s.menuDrawer, menuAbierto && s.abierto)}
        aria-label="Menú principal"
      >
        <div className={cx(s.menuHead)}>
          <span className={cx(s.menuLogo)}>
            <Icon name="reciclar" size={22} />
          </span>
          <span className={cx(s.menuTexto)}>
            Empresa Recicladora de Metales
            <span>Materiales no ferrosos</span>
          </span>
          <button
            type="button"
            className={cx(s.menuCerrar)}
            aria-label="Cerrar menú"
            onClick={() => setMenuAbierto(false)}
          >
            <Icon name="equis" />
          </button>
        </div>
        <div className={cx(s.menuNav)}>
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cx(s.navItem, pantalla === item.id && s.activo)}
              aria-current={pantalla === item.id ? 'page' : undefined}
              onClick={() => navegar(item.id)}
            >
              <Icon name={item.icono} />
              {item.etiqueta}
            </button>
          ))}
        </div>
        <div className={cx(s.menuPie)}>
          <button
            type="button"
            className={cx(s.navItem, pantalla === 'crismetal' && s.activo)}
            aria-current={pantalla === 'crismetal' ? 'page' : undefined}
            onClick={() => navegar('crismetal')}
          >
            <Icon name="compra" />
            CrisMetal
          </button>
          <div className={cx(s.usuario)}>
            Operadora
            <span>PC del mostrador</span>
          </div>
        </div>
      </nav>

      <nav className={cx(s.bottomNav)} aria-label="Secciones principales">
        {TABS.slice(0, 2).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={cx(s.bnavItem, pantalla === tab.id && s.activo)}
            aria-current={pantalla === tab.id ? 'page' : undefined}
            onClick={() => onNavegar(tab.id)}
          >
            <Icon name={tab.icono} size={23} />
            <span>{tab.etiqueta}</span>
          </button>
        ))}
        <button
          type="button"
          className={cx(s.fabNav)}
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
            className={cx(s.bnavItem, pantalla === tab.id && s.activo)}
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
