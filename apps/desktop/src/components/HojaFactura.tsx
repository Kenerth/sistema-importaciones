import { EMPRESA } from '../data/mock'
import { fechaHora, monto, numeroDocumento } from '@sistema/shared'
import { Icon } from './ui'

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
    <article className="hoja-factura" aria-label="Factura">
      {anulada && <div className="hoja-sello">ANULADA</div>}
      <header className="hoja-encabezado">
        <div className="hoja-empresa">
          <span className="hoja-logo" aria-hidden="true">
            <Icon name="reciclar" size={38} />
          </span>
          <div>
            <strong className="hoja-empresa-nombre">{EMPRESA.nombre}</strong>
            <span className="hoja-empresa-linea">{EMPRESA.linea}</span>
            <span className="hoja-empresa-datos">{EMPRESA.direccion}</span>
            <span className="hoja-empresa-datos">Cel.: {EMPRESA.telefonos}</span>
          </div>
        </div>
        <div className="hoja-documento">
          <span className="hoja-titulo-doc">{EMPRESA.tituloDocumento}</span>
          <strong className="hoja-numero">
            {numeroTexto ?? (numero === null ? 'BORRADOR' : `N° ${numeroDocumento('compra', numero)}`)}
          </strong>
          <span className="hoja-fecha">{fechaHora(fecha)}</span>
        </div>
      </header>

      <p className="hoja-proveedor">
        <span>Nombre Proveedor:</span> <strong>{proveedorNombre}</strong>
      </p>

      <table className="hoja-tabla">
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

      <p className="hoja-pago">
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
      <div className="hoja-firma">
        <span>Firma del proveedor</span>
      </div>
    </article>
  )
}
