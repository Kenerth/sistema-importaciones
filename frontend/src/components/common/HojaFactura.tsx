import s from './HojaFactura.module.css'
import { cx } from '@/lib/cx'
import { EMPRESA } from '@/data/mock'
import { fechaHora, monto, numeroDocumento } from '@sistema/shared'
import { Icon } from '@/components/common/ui'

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
    <article className={cx(s.hojaFactura)} aria-label="Factura">
      {anulada && <div className={cx(s.hojaSello)}>ANULADA</div>}
      <header className={cx(s.hojaEncabezado)}>
        <div className={cx(s.hojaEmpresa)}>
          <span className={cx(s.hojaLogo)} aria-hidden="true">
            <Icon name="reciclar" size={38} />
          </span>
          <div>
            <strong className={cx(s.hojaEmpresaNombre)}>{EMPRESA.nombre}</strong>
            <span className={cx(s.hojaEmpresaLinea)}>{EMPRESA.linea}</span>
            <span className={cx(s.hojaEmpresaDatos)}>{EMPRESA.direccion}</span>
            <span className={cx(s.hojaEmpresaDatos)}>Cel.: {EMPRESA.telefonos}</span>
          </div>
        </div>
        <div className={cx(s.hojaDocumento)}>
          <span className={cx(s.hojaTituloDoc)}>{EMPRESA.tituloDocumento}</span>
          <strong className={cx(s.hojaNumero)}>
            {numeroTexto ?? (numero === null ? 'BORRADOR' : `N° ${numeroDocumento('compra', numero)}`)}
          </strong>
          <span className={cx(s.hojaFecha)}>{fechaHora(fecha)}</span>
        </div>
      </header>

      <p className={cx(s.hojaProveedor)}>
        <span>Nombre Proveedor:</span> <strong>{proveedorNombre}</strong>
      </p>

      <table className={cx(s.hojaTabla)}>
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
                {f.cantidad} {f.unidad}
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

      <p className={cx(s.hojaPago)}>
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
      <div className={cx(s.hojaFirma)}>
        <span>Firma del proveedor</span>
      </div>
    </article>
  )
}
