import { useState } from 'react'
import styles from './Sidebar.module.css'
import { cx } from '@/lib/cx'
import { Icon } from '@/components/common/ui'
import { ConfiguracionImpresora } from '@/components/impresora/ConfiguracionImpresora'
import { useBackupStatus } from '@/context/backupStatus'
import { NAV, NAV_CRISMETAL, type Pantalla } from '@/lib/navegacion'

function formatBackupDate(iso: string | null): string {
  if (!iso) return 'nunca'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('es-NI', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function Sidebar({
  pantalla,
  onNavegar,
  onOcultar,
}: {
  pantalla: Pantalla
  onNavegar: (pantalla: Pantalla) => void
  onOcultar: () => void
}) {
  const backup = useBackupStatus()
  const [impresoraAbierta, setImpresoraAbierta] = useState(false)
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
        <button
          type="button"
          className={cx(styles.sidebarToggle)}
          aria-label="Ocultar menú"
          title="Ocultar menú"
          onClick={onOcultar}
        >
          <Icon name="chevron" />
        </button>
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
        <section className={cx(styles.respaldo)} aria-label="Respaldo local">
          <span className={cx(styles.respaldoTitulo)}>Respaldo local</span>
          <span className={cx(styles.respaldoEstado)}>
            {backup.available
              ? `Último respaldo: ${formatBackupDate(backup.lastBackupAt)}`
              : 'Solo disponible en la app de escritorio.'}
          </span>
          <button
            type="button"
            className={cx(styles.respaldoBoton)}
            onClick={() => void backup.backupNow()}
            disabled={backup.busy}
          >
            {backup.busy ? 'Respaldando…' : 'Respaldar ahora'}
          </button>
          {backup.message && (
            <span className={cx(styles.respaldoMensaje)} role="status">
              {backup.message}
            </span>
          )}
          {backup.error && (
            <span className={cx(styles.respaldoError)} role="alert">
              {backup.error}
            </span>
          )}
        </section>
        <section className={cx(styles.respaldo)} aria-label="Impresora">
          <span className={cx(styles.respaldoTitulo)}>Impresora</span>
          <span className={cx(styles.respaldoEstado)}>
            Impresora de red (IP) o spooler de Windows.
          </span>
          <button
            type="button"
            className={cx(styles.respaldoBoton)}
            onClick={() => setImpresoraAbierta(true)}
          >
            Configurar impresora
          </button>
        </section>
        <button
          className={cx(styles.navItem, pantalla === 'crismetal' && styles.activo)}
          aria-current={pantalla === 'crismetal' ? 'page' : undefined}
          onClick={() => onNavegar('crismetal')}
        >
          <Icon name={NAV_CRISMETAL.icono} />
          {NAV_CRISMETAL.etiqueta}
        </button>
      </div>
      {impresoraAbierta && (
        <ConfiguracionImpresora onClose={() => setImpresoraAbierta(false)} />
      )}
    </aside>
  )
}
