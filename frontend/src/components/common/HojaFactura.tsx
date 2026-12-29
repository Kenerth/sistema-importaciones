import styles from './HojaFactura.module.css'
import { cx } from '@/lib/cx'
import { EMPRESA } from '@/data/mock'
import { cantidad, fechaHora, monto, numeroDocumento } from '@sistema/shared'
import logoEmpresa from '@/assets/logo-empresa.png?inline'

export interface FilaHoja {
  nombre: string
  cantidad: number
  unidad: string
  precioCentavos: number
  subtotalCentavos: number
}

/** Réplica del talonario "Orden de compra o requisa de materiales". */
export function HojaFactura({
  numero,
  numeroTexto,
  fecha,
  proveedorNombre,
  filas,
  totalCentavos,
  anulada = false,
  anticipoAplicadoCentavos = 0,
  pagoTexto,
}: {
  numero: number | null
  /** Reemplaza al número por defecto (p. ej. "N° T-00001" o "BORRADOR"). */
  numeroTexto?: string
  fecha: string
  proveedorNombre: string
  filas: FilaHoja[]
  totalCentavos: number
  anulada?: boolean
  anticipoAplicadoCentavos?: number
  /** Texto fijo para la línea de pago (p. ej. "a cuenta de la sucursal"). */
  pagoTexto?: string
}) {
  return (
    <article className={cx(styles.hojaFactura)} aria-label="Factura">
      {anulada && <div className={cx(styles.hojaSello)}>ANULADA</div>}
      <header className={cx(styles.hojaEncabezado)}>
        <div className={cx(styles.hojaEmpresa)}>
          <img
            className={cx(styles.hojaLogo)}
            src={logoEmpresa}
            alt=""
            aria-hidden="true"
          />
          <div>
            <strong className={cx(styles.hojaEmpresaNombre)}>{EMPRESA.nombre}</strong>
            <span className={cx(styles.hojaEmpresaLinea)}>{EMPRESA.linea}</span>
            <span className={cx(styles.hojaEmpresaDatos)}>{EMPRESA.direccion}</span>
            <span className={cx(styles.hojaEmpresaDatos)}>Cel.: {EMPRESA.telefonos}</span>
          </div>
        </div>
        <div className={cx(styles.hojaDocumento)}>
          <span className={cx(styles.hojaTituloDoc)}>{EMPRESA.tituloDocumento}</span>
          <strong className={cx(styles.hojaNumero)}>
            {numeroTexto ?? (numero === null ? 'BORRADOR' : `N° ${numeroDocumento('compra', numero)}`)}
          </strong>
          <span className={cx(styles.hojaFecha)}>{fechaHora(fecha)}</span>
        </div>
      </header>

      <p className={cx(styles.hojaProveedor)}>
        <span>Nombre Proveedor:</span> <strong>{proveedorNombre}</strong>
      </p>

      <table className={cx(styles.hojaTabla)}>
        <thead>
          <tr>
            <th>MATERIALES</th>
            <th>LIBRAS</th>
            <th>PRECIO</th>
            <th>TOTAL</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i}>
              <td>{f.nombre}</td>
              <td>
                {cantidad(f.cantidad)} {f.unidad}
              </td>
              <td>{monto(f.precioCentavos)}</td>
              <td>{monto(f.subtotalCentavos)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>TOTAL</td>
            <td>{monto(totalCentavos)}</td>
          </tr>
        </tfoot>
      </table>

      <p className={cx(styles.hojaPago)}>
        {pagoTexto ? (
          <>
            Pago: <strong>{pagoTexto}</strong>
          </>
        ) : anticipoAplicadoCentavos > 0 ? (
          <>
            Pago: <strong>anticipo {monto(anticipoAplicadoCentavos)}</strong> + efectivo{' '}
            <strong>{monto(totalCentavos - anticipoAplicadoCentavos)}</strong>
          </>
        ) : (
          <>
            Pago: <strong>efectivo</strong>
          </>
        )}
      </p>
      <div className={cx(styles.hojaFirma)}>
        <span>Firma del comprador</span>
      </div>
    </article>
  )
}
