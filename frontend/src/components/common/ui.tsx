import styles from './ui.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  limpiarTextoDecimal,
  limpiarTextoPrecio,
  parsearCantidad,
  parsearEntero,
  parsearPrecio,
  precioATexto,
} from '@sistema/shared'

export type IconName =
  | 'compra' | 'facturas' | 'clientes' | 'inventario' | 'ventas' | 'reportes'
  | 'chevron' | 'chevronAbajo' | 'mas' | 'equis' | 'buscar' | 'imprimir' | 'descargar'
  | 'atras' | 'reciclar' | 'check' | 'estrella' | 'menu'

const TRAZOS: Record<IconName, ReactNode> = {
  compra: (
    <>
      <path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.6L21 8H6" />
      <circle cx="10" cy="20" r="1.4" />
      <circle cx="17" cy="20" r="1.4" />
    </>
  ),
  facturas: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
      <path d="M9 12h6M9 16h6" />
    </>
  ),
  clientes: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
      <path d="M16 5.2a3.2 3.2 0 0 1 0 5.6" />
      <path d="M18 20c0-2.6-1-4.4-2.6-5.2" />
    </>
  ),
  inventario: (
    <>
      <path d="M3 8l9-4 9 4-9 4-9-4z" />
      <path d="M3 8v8l9 4 9-4V8" />
      <path d="M12 12v8" />
    </>
  ),
  ventas: (
    <>
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </>
  ),
  reportes: (
    <>
      <path d="M4 20h16" />
      <path d="M7 20v-7" />
      <path d="M12 20V6" />
      <path d="M17 20v-10" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
  chevronAbajo: <path d="M6 9l6 6 6-6" />,
  mas: <path d="M12 5v14M5 12h14" />,
  equis: <path d="M6 6l12 12M18 6L6 18" />,
  buscar: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  imprimir: (
    <>
      <path d="M7 8V4h10v4" />
      <rect x="4" y="8" width="16" height="8" rx="1.5" />
      <path d="M7 13h10v7H7z" />
    </>
  ),
  descargar: (
    <>
      <path d="M12 4v11" />
      <path d="M7 11l5 5 5-5" />
      <path d="M4 20h16" />
    </>
  ),
  atras: (
    <>
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </>
  ),
  reciclar: (
    <>
      <path d="M5 13.5l3.2-5.4a2 2 0 0 1 1.7-1h5.6" />
      <path d="M19 10.5l-3.2 5.4a2 2 0 0 1-1.7 1H8.5" />
      <path d="M4 17v3h3" />
      <path d="M20 7V4h-3" />
      <path d="M7 20l-3-3 3-1" />
      <path d="M17 4l3 3-3 1" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  estrella: <path d="M12 3.5l2.7 5.5 6 .9-4.35 4.2 1.03 6-5.38-2.85L6.6 20.1l1.03-6L3.3 9.9l6-.9z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
}

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TRAZOS[name]}
    </svg>
  )
}

type ButtonVariant = 'primario' | 'secundario' | 'fantasma' | 'peligro'
type ButtonSize = 'sm' | 'md' | 'lg'

export function Button({
  variant = 'secundario',
  size = 'md',
  children,
  onClick,
  disabled,
  block,
  type = 'button',
  title,
  ariaLabel,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  block?: boolean
  type?: 'button' | 'submit'
  title?: string
  ariaLabel?: string
}) {
  const clases = cx(styles.btn, styles[`btn-${variant}`], styles[`btn-${size}`], block && styles.btnBlock)
  return (
    <button
      type={type}
      className={clases}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
    >
      {children}
    </button>
  )
}

export function Badge({
  tone = 'neutro',
  children,
}: {
  tone?: 'neutro' | 'positivo' | 'negativo' | 'aviso' | 'info'
  children: ReactNode
}) {
  return <span className={cx(styles.badge, tone !== 'neutro' && styles[`badge-${tone}`])}>{children}</span>
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  ancho = false,
  variant = 'dialog',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  ancho?: boolean
  variant?: 'dialog' | 'sheet'
}) {
  const [abierto, setAbierto] = useState(false)

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setAbierto(true))
    return () => window.cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    function alPresionar(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [onClose])

  useEffect(() => {
    const previo = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = previo
    }
  }, [])

  return (
    <div
      className={cx(
        styles.modalOverlay,
        variant === 'sheet' && styles.modalOverlaySheet,
        abierto && styles.abierto,
      )}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={cx(styles.modal, ancho && styles.modalAncho)}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className={cx(styles.modalHead)}>
          <h2>{title}</h2>
          <button className={cx(styles.iconBtn)} onClick={onClose} aria-label="Cerrar">
            <Icon name="equis" />
          </button>
        </header>
        <div className={cx(styles.modalBody)}>{children}</div>
        {footer && <footer className={cx(styles.modalFoot)}>{footer}</footer>}
      </div>
    </div>
  )
}

/** Campo de precio en córdobas: mantiene el texto mientras se escribe y avisa
 *  los centavos en cada tecla. Se normaliza a dos decimales al salir del campo. */
export function PriceInput({
  value,
  onCommit,
  label,
}: {
  value: number
  onCommit: (centavos: number) => void
  label: string
}) {
  const [texto, setTexto] = useState(precioATexto(value))
  const enfocado = useRef(false)

  useEffect(() => {
    if (!enfocado.current) setTexto(precioATexto(value))
  }, [value])

  return (
    <input
      className={cx(styles.numField, styles.priceField)}
      inputMode="decimal"
      aria-label={label}
      value={texto}
      onFocus={(e) => {
        enfocado.current = true
        e.currentTarget.select()
      }}
      onBlur={() => {
        enfocado.current = false
        const centavos = parsearPrecio(texto)
        setTexto(precioATexto(centavos))
      }}
      onChange={(e) => {
        const textoLimpio = limpiarTextoPrecio(e.target.value)
        setTexto(textoLimpio)
        onCommit(parsearPrecio(textoLimpio))
      }}
    />
  )
}

/** Campo de peso/tara con hasta un decimal (p. ej. 0.5 cuando se destara media libra). */
export function DecimalInput({
  value,
  onChange,
  label,
}: {
  value: number
  onChange: (valor: number) => void
  label: string
}) {
  const redondeado = Math.round(value * 10) / 10
  const [texto, setTexto] = useState(redondeado === 0 ? '' : String(redondeado))
  const enfocado = useRef(false)

  useEffect(() => {
    if (!enfocado.current) setTexto(redondeado === 0 ? '' : String(redondeado))
  }, [redondeado])

  return (
    <input
      className={cx(styles.numField)}
      inputMode="decimal"
      aria-label={label}
      placeholder="0"
      value={texto}
      onFocus={(e) => {
        enfocado.current = true
        e.currentTarget.select()
      }}
      onBlur={() => {
        enfocado.current = false
        const n = parsearCantidad(texto)
        setTexto(n === 0 ? '' : String(n))
      }}
      onChange={(e) => {
        const limpio = limpiarTextoDecimal(e.target.value)
        setTexto(limpio)
        onChange(parsearCantidad(limpio))
      }}
    />
  )
}

/** Campo entero, sin decimales: para cantidades que no admiten fracción (ventas, gramos). */
export function IntInput({
  value,
  onChange,
  label,
}: {
  value: number
  onChange: (valor: number) => void
  label: string
}) {
  return (
    <input
      className={cx(styles.numField)}
      inputMode="numeric"
      aria-label={label}
      placeholder="0"
      value={value === 0 ? '' : String(value)}
      onChange={(e) => onChange(parsearEntero(e.target.value))}
    />
  )
}

/** Hora del sistema que se refresca sola (30 s) para el encabezado. */
export function useReloj(intervaloMs = 30000): Date {
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), intervaloMs)
    return () => window.clearInterval(id)
  }, [intervaloMs])
  return ahora
}
