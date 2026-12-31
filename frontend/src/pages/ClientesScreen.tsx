import styles from './ClientesScreen.module.css'
import uiStyles from '@/components/common/ui.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import { useStore } from '@/context/store'
import {
  abonadoAPrestamoDeFactura,
  abonoPrestamoAplicable,
  esAnticipoEditable,
  esPrestamoEditable,
  materialPorId,
  movimientosAnticipoDe,
  movimientosPrestamoDe,
  numeroDocumento,
  precioEfectivo,
  saldoAnticipo,
  saldoPrestamo,
} from '@sistema/shared'
import type {
  ComprobanteCompra,
  MovimientoAnticipo,
  MovimientoPrestamo,
} from '@sistema/shared'
import { fechaHora, limpiarTextoPrecio, monto, parsearPrecio, precioATexto } from '@sistema/shared'
import { Badge, Button, Icon, Modal } from '@/components/common/ui'
import { descargarClienteExcel, descargarClientePdf } from '@/lib/documentoCliente'

export function ClientesScreen({
  accionInicial,
  onAccionConsumida,
}: {
  accionInicial?: { tipo: string; nonce: number } | null
  onAccionConsumida?: () => void
} = {}) {
  const store = useStore()
  const { materiales, proveedores, precios } = store.state

  const [seleccionado, setSeleccionado] = useState('general')
  const [busqueda, setBusqueda] = useState('')
  const [editandoMaterial, setEditandoMaterial] = useState<string | null>(null)
  const [textoPrecio, setTextoPrecio] = useState('')
  const [recienActualizado, setRecienActualizado] = useState<string | null>(null)
  const [modalNuevo, setModalNuevo] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState('')
  const [modalCliente, setModalCliente] = useState(false)
  const [nombreCliente, setNombreCliente] = useState('')
  const [telefonoCliente, setTelefonoCliente] = useState('')
  const [notasCliente, setNotasCliente] = useState('')
  const [modalAnticipo, setModalAnticipo] = useState(false)
  const [textoAnticipo, setTextoAnticipo] = useState('')
  const [notaAnticipo, setNotaAnticipo] = useState('')
  const [anticipoEditando, setAnticipoEditando] = useState<MovimientoAnticipo | null>(null)
  const [anticipoABorrar, setAnticipoABorrar] = useState<MovimientoAnticipo | null>(null)
  const [modalPrestamo, setModalPrestamo] = useState(false)
  const [textoPrestamo, setTextoPrestamo] = useState('')
  const [notaPrestamo, setNotaPrestamo] = useState('')
  const [prestamoEditando, setPrestamoEditando] = useState<MovimientoPrestamo | null>(null)
  const [prestamoABorrar, setPrestamoABorrar] = useState<MovimientoPrestamo | null>(null)
  const [facturaAbonando, setFacturaAbonando] = useState<ComprobanteCompra | null>(null)
  const [textoAbono, setTextoAbono] = useState('')
  const [notaAbono, setNotaAbono] = useState('')
  const [incluirPrecios, setIncluirPrecios] = useState(true)
  const [incluirAnticipos, setIncluirAnticipos] = useState(false)
  const [incluirPrestamos, setIncluirPrestamos] = useState(false)

  const clientes = proveedores.filter((p) => !p.esSucursal)
  const proveedor = clientes.find((p) => p.id === seleccionado) ?? clientes[0]
  const filtrados = clientes.filter((p) =>
    p.nombre.toLowerCase().includes(busqueda.trim().toLowerCase()),
  )

  const saldoCliente = saldoAnticipo(store.state.anticipos, proveedor.id)
  const movimientosAnticipo = movimientosAnticipoDe(store.state.anticipos, proveedor.id)
  const montoAnticipo = parsearPrecio(textoAnticipo)
  const puedeAnticipo = montoAnticipo > 0
  const deudaPrestamo = saldoPrestamo(store.state.prestamos, proveedor.id)
  const movimientosPrestamo = movimientosPrestamoDe(store.state.prestamos, proveedor.id)
  const montoPrestamo = parsearPrecio(textoPrestamo)
  const puedePrestamo = montoPrestamo > 0
  const facturasCliente = store.state.comprobantes
    .filter((c): c is ComprobanteCompra => c.tipo === 'compra' && c.proveedorId === proveedor.id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
  const maximoAbono = facturaAbonando
    ? abonoPrestamoAplicable(
        facturaAbonando,
        abonadoAPrestamoDeFactura(store.state.prestamos, facturaAbonando.id),
        deudaPrestamo,
      )
    : 0
  const montoAbono = parsearPrecio(textoAbono)
  const puedeAbonar = montoAbono > 0 && montoAbono <= maximoAbono
  const opcionesDocumento = {
    precios: incluirPrecios,
    anticipos: incluirAnticipos,
    prestamos: incluirPrestamos,
  }
  const puedeDescargar = incluirPrecios || incluirAnticipos || incluirPrestamos

  function abrirAnticipo() {
    setAnticipoEditando(null)
    setTextoAnticipo('')
    setNotaAnticipo('')
    setModalAnticipo(true)
  }

  function abrirEdicionAnticipo(movimiento: MovimientoAnticipo) {
    setAnticipoEditando(movimiento)
    setTextoAnticipo(precioATexto(movimiento.montoCentavos))
    setNotaAnticipo(movimiento.nota ?? '')
    setModalAnticipo(true)
  }

  function cerrarModalAnticipo() {
    setModalAnticipo(false)
    setAnticipoEditando(null)
  }

  useEffect(() => {
    if (!accionInicial) return
    if (accionInicial.tipo === 'anticipo') abrirAnticipo()
    if (accionInicial.tipo === 'nuevo-cliente') setModalNuevo(true)
    onAccionConsumida?.()
  }, [accionInicial, onAccionConsumida])

  function confirmarAnticipo() {
    if (montoAnticipo <= 0) return
    if (anticipoEditando) {
      store.editarAnticipo(anticipoEditando.id, montoAnticipo, notaAnticipo)
      const nuevoSaldo = saldoCliente - anticipoEditando.montoCentavos + montoAnticipo
      store.notify(
        `Anticipo actualizado. Nuevo saldo de ${proveedor.nombre}: ${monto(nuevoSaldo)}.`,
      )
    } else {
      store.entregarAnticipo(proveedor.id, montoAnticipo, notaAnticipo)
      store.notify(
        `Anticipo de ${monto(montoAnticipo)} entregado a ${proveedor.nombre}. Nuevo saldo: ${monto(saldoCliente + montoAnticipo)}.`,
      )
    }
    cerrarModalAnticipo()
  }

  function confirmarBorrarAnticipo() {
    if (!anticipoABorrar) return
    store.borrarAnticipo(anticipoABorrar.id)
    store.notify(
      `Anticipo de ${monto(anticipoABorrar.montoCentavos)} borrado. Nuevo saldo de ${proveedor.nombre}: ${monto(saldoCliente - anticipoABorrar.montoCentavos)}.`,
    )
    setAnticipoABorrar(null)
  }

  function abrirPrestamo() {
    setPrestamoEditando(null)
    setTextoPrestamo('')
    setNotaPrestamo('')
    setModalPrestamo(true)
  }

  function abrirEdicionPrestamo(movimiento: MovimientoPrestamo) {
    setPrestamoEditando(movimiento)
    setTextoPrestamo(precioATexto(movimiento.montoCentavos))
    setNotaPrestamo(movimiento.nota ?? '')
    setModalPrestamo(true)
  }

  function cerrarModalPrestamo() {
    setModalPrestamo(false)
    setPrestamoEditando(null)
  }

  function confirmarPrestamo() {
    if (montoPrestamo <= 0) return
    if (prestamoEditando) {
      store.editarPrestamo(prestamoEditando.id, montoPrestamo, notaPrestamo)
      const nuevaDeuda = deudaPrestamo - prestamoEditando.montoCentavos + montoPrestamo
      store.notify(
        `Préstamo actualizado. Nueva deuda de ${proveedor.nombre}: ${monto(nuevaDeuda)}.`,
      )
    } else {
      store.darPrestamo(proveedor.id, montoPrestamo, notaPrestamo)
      store.notify(
        `Préstamo de ${monto(montoPrestamo)} a ${proveedor.nombre}. Nueva deuda: ${monto(deudaPrestamo + montoPrestamo)}.`,
      )
    }
    cerrarModalPrestamo()
  }

  function confirmarBorrarPrestamo() {
    if (!prestamoABorrar) return
    store.borrarPrestamo(prestamoABorrar.id)
    store.notify(
      `Préstamo de ${monto(prestamoABorrar.montoCentavos)} borrado. Nueva deuda de ${proveedor.nombre}: ${monto(deudaPrestamo - prestamoABorrar.montoCentavos)}.`,
    )
    setPrestamoABorrar(null)
  }

  function abrirAbono(factura: ComprobanteCompra) {
    const maximo = abonoPrestamoAplicable(
      factura,
      abonadoAPrestamoDeFactura(store.state.prestamos, factura.id),
      deudaPrestamo,
    )
    setFacturaAbonando(factura)
    setTextoAbono(precioATexto(maximo))
    setNotaAbono('')
  }

  function confirmarAbono() {
    if (!facturaAbonando || !puedeAbonar) return
    store.abonarPrestamoDesdeFactura(facturaAbonando.id, montoAbono, notaAbono)
    store.notify(
      `Abonado ${monto(montoAbono)} a préstamo desde la factura ${String(facturaAbonando.numero).padStart(5, '0')}. Nueva deuda de ${proveedor.nombre}: ${monto(deudaPrestamo - montoAbono)}.`,
    )
    setFacturaAbonando(null)
  }

  async function descargarPdf() {
    if (!puedeDescargar) return
    try {
      await descargarClientePdf(
        proveedor,
        {
          materiales,
          precios,
          anticipos: store.state.anticipos,
          prestamos: store.state.prestamos,
        },
        opcionesDocumento,
      )
      store.notify(`Se descargó el PDF de ${proveedor.nombre}.`)
    } catch {
      store.notify('No se pudo generar el PDF del cliente.')
    }
  }

  async function descargarExcel() {
    if (!puedeDescargar) return
    try {
      await descargarClienteExcel(
        proveedor,
        {
          materiales,
          precios,
          anticipos: store.state.anticipos,
          prestamos: store.state.prestamos,
        },
        opcionesDocumento,
      )
      store.notify(`Se descargó el Excel de ${proveedor.nombre}.`)
    } catch {
      store.notify('No se pudo generar el Excel del cliente.')
    }
  }

  function abrirEdicionCliente() {
    setNombreCliente(proveedor.nombre)
    setTelefonoCliente(proveedor.telefono ?? '')
    setNotasCliente(proveedor.notas ?? '')
    setModalCliente(true)
  }

  function confirmarEdicionCliente() {
    const nombre = nombreCliente.trim()
    if (nombre === '') return
    store.editarProveedor(proveedor.id, {
      nombre,
      telefono: telefonoCliente,
      notas: notasCliente,
    })
    store.notify(`Cliente actualizado: ${nombre}.`)
    setModalCliente(false)
  }

  function abrirCambio(materialId: string) {
    const actual = precioEfectivo(precios, proveedor.id, materialId) ?? 0
    setEditandoMaterial(materialId)
    setTextoPrecio(precioATexto(actual))
  }

  function guardarCambio() {
    if (editandoMaterial === null) return
    const centavos = Number(textoPrecio) * 100
    const valor = Number.isFinite(centavos) ? Math.round(centavos) : 0
    store.guardarPrecios(proveedor.id, [
      { materialId: editandoMaterial, precioCentavos: valor },
    ])
    const nombre = materialPorId(materiales, editandoMaterial)?.nombre ?? editandoMaterial
    store.notify(
      `Nuevo precio de ${nombre} para ${proveedor.nombre}: ${monto(valor)} por libra.`,
    )
    setRecienActualizado(editandoMaterial)
    setEditandoMaterial(null)
  }

  function crearCliente() {
    const nombre = nombreNuevo.trim()
    if (nombre === '') return
    const nuevo = store.crearProveedor(nombre)
    setSeleccionado(nuevo.id)
    setModalNuevo(false)
    setNombreNuevo('')
    store.notify(`Cliente «${nombre}» creado. Usa los precios generales hasta que le cambies uno.`)
  }

  const materialEnEdicion =
    editandoMaterial === null ? null : materialPorId(materiales, editandoMaterial)
  const precioActual =
    editandoMaterial === null ? 0 : (precioEfectivo(precios, proveedor.id, editandoMaterial) ?? 0)
  const valorEscrito = Math.round(Number(textoPrecio) * 100)
  const puedeGuardar =
    textoPrecio.trim() !== '' && Number.isFinite(valorEscrito) && valorEscrito > 0

  return (
    <>
      <header className={cx(commonStyles.pageHead)}>
        <div>
          <h1>Clientes</h1>
          <p className={cx(commonStyles.sub)}>
            Elegí un proveedor para ver y cambiar sus precios de compra.
          </p>
        </div>
        <Button variant="primario" onClick={() => setModalNuevo(true)}>
          <Icon name="mas" size={20} /> Nuevo cliente
        </Button>
      </header>

      <div className={cx(styles.rejillaDos)}>
        <section className={cx(commonStyles.card, styles.panelLista)} aria-label="Proveedores">
          <input
            className={cx(uiStyles.campo)}
            placeholder="Buscar proveedor…"
            aria-label="Buscar proveedor"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <div className={cx(styles.listaProveedores)}>
            {filtrados.map((p) => (
              <button
                key={p.id}
                className={cx(styles.provItem, p.id === proveedor.id && styles.elegido)}
                onClick={() => {
                  setSeleccionado(p.id)
                  setRecienActualizado(null)
                }}
              >
                {p.nombre}
                <span>
                  {p.esGeneral
                    ? 'Precios generales'
                    : precios.some((x) => x.clienteId === p.id)
                      ? 'Precios propios'
                      : 'Usa los precios generales'}
                  {saldoAnticipo(store.state.anticipos, p.id) > 0
                    ? ` · Anticipo ${monto(saldoAnticipo(store.state.anticipos, p.id))}`
                    : ''}
                </span>
              </button>
            ))}
            {filtrados.length === 0 && (
              <p className={cx(commonStyles.ayuda)}>Ningún proveedor coincide con la búsqueda.</p>
            )}
          </div>
        </section>

        <section className={cx(commonStyles.card, styles.panelDetalle)} aria-label="Precios del proveedor">
          <div className={cx(styles.detalleCabecera)}>
            <h2>{proveedor.nombre}</h2>
            {proveedor.esGeneral ? (
              <Badge tone="info">Lista general</Badge>
            ) : (
              <Badge tone={precios.some((x) => x.clienteId === proveedor.id) ? 'positivo' : 'neutro'}>
                {precios.some((x) => x.clienteId === proveedor.id)
                  ? 'Precios propios'
                  : 'Precios generales'}
              </Badge>
            )}
            <Button size="sm" onClick={abrirEdicionCliente}>
              Editar cliente
            </Button>
          </div>

          {(proveedor.telefono || proveedor.notas) && (
            <div className={cx(styles.detalleDatos)}>
              {proveedor.telefono && <span>Teléfono: {proveedor.telefono}</span>}
              {proveedor.notas && <span>{proveedor.notas}</span>}
            </div>
          )}

          <section className={cx(styles.descargaCliente)} aria-label="Exportar ficha del cliente">
            <span className={cx(commonStyles.etiqueta)}>Imprimir o enviar</span>
            <div className={cx(styles.descargaOpciones)}>
              <label className={cx(styles.descargaOpcion)}>
                <input
                  type="checkbox"
                  checked={incluirPrecios}
                  onChange={(e) => setIncluirPrecios(e.target.checked)}
                />
                Precios
              </label>
              <label className={cx(styles.descargaOpcion)}>
                <input
                  type="checkbox"
                  checked={incluirAnticipos}
                  onChange={(e) => setIncluirAnticipos(e.target.checked)}
                />
                Anticipos
              </label>
              <label className={cx(styles.descargaOpcion)}>
                <input
                  type="checkbox"
                  checked={incluirPrestamos}
                  onChange={(e) => setIncluirPrestamos(e.target.checked)}
                />
                Préstamos
              </label>
            </div>
            <div className={cx(styles.descargaBotones)}>
              <Button size="sm" disabled={!puedeDescargar} onClick={() => void descargarPdf()}>
                <Icon name="descargar" size={20} /> Descargar PDF
              </Button>
              <Button size="sm" disabled={!puedeDescargar} onClick={() => void descargarExcel()}>
                <Icon name="descargar" size={20} /> Descargar Excel
              </Button>
            </div>
          </section>

          <section className={cx(commonStyles.anticipoCaja)} aria-label="Anticipo del cliente">
            <div className={cx(commonStyles.anticipoCajaInfo)}>
              <span className={cx(commonStyles.etiqueta)}>Anticipo</span>
              <strong className={cx(commonStyles.anticipoSaldo)}>{monto(saldoCliente)}</strong>
              <span className={cx(commonStyles.ayuda)}>
                {saldoCliente > 0 ? 'pendiente de material' : 'sin anticipo pendiente'}
              </span>
            </div>
            <Button variant="primario" onClick={abrirAnticipo}>
              <Icon name="mas" size={20} /> Dar anticipo
            </Button>
          </section>

          {movimientosAnticipo.length > 0 && (
            <table className={cx(commonStyles.tablaGenerica)}>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Movimiento</th>
                  <th className={cx(commonStyles.der)}>Monto</th>
                  <th className={cx(commonStyles.der)}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {movimientosAnticipo.map((mv) => (
                  <tr key={mv.id}>
                    <td>
                      {fechaHora(mv.fecha)}
                    </td>
                    <td>
                      {mv.tipo === 'entrega'
                        ? 'Anticipo entregado'
                        : mv.tipo === 'reverso'
                          ? `Devuelto por anulación de la factura ${String(mv.facturaNumero ?? '').padStart(5, '0')}`
                          : `Aplicado a la factura ${String(mv.facturaNumero ?? '').padStart(5, '0')}`}
                      {mv.nota ? ` · ${mv.nota}` : ''}
                    </td>
                    <td className={cx(commonStyles.der, mv.tipo !== 'aplicacion' && commonStyles.montoPositivo)}>
                      {mv.tipo === 'aplicacion' ? '−' : '+'}
                      {monto(mv.montoCentavos)}
                    </td>
                    <td className={cx(commonStyles.der)}>
                      {esAnticipoEditable(mv) && (
                        <>
                          <Button size="sm" onClick={() => abrirEdicionAnticipo(mv)}>
                            Editar
                          </Button>{' '}
                          <Button size="sm" onClick={() => setAnticipoABorrar(mv)}>
                            Borrar
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <section className={cx(commonStyles.anticipoCaja)} aria-label="Préstamo del cliente">
            <div className={cx(commonStyles.anticipoCajaInfo)}>
              <span className={cx(commonStyles.etiqueta)}>Préstamo</span>
              <strong className={cx(commonStyles.anticipoSaldo)}>{monto(deudaPrestamo)}</strong>
              <span className={cx(commonStyles.ayuda)}>
                {deudaPrestamo > 0 ? 'pendiente de pago' : 'sin préstamo pendiente'}
              </span>
            </div>
            <Button variant="primario" onClick={abrirPrestamo}>
              <Icon name="mas" size={20} /> Dar préstamo
            </Button>
          </section>

          {movimientosPrestamo.length > 0 && (
            <table className={cx(commonStyles.tablaGenerica)}>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Movimiento</th>
                  <th className={cx(commonStyles.der)}>Monto</th>
                  <th className={cx(commonStyles.der)}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {movimientosPrestamo.map((mv) => (
                  <tr key={mv.id}>
                    <td>{fechaHora(mv.fecha)}</td>
                    <td>
                      {mv.tipo === 'prestamo'
                        ? 'Préstamo entregado'
                        : mv.tipo === 'reverso'
                          ? `Devuelto por anulación de la factura ${String(mv.facturaNumero ?? '').padStart(5, '0')}`
                          : `Abonado desde la factura ${String(mv.facturaNumero ?? '').padStart(5, '0')}`}
                      {mv.nota ? ` · ${mv.nota}` : ''}
                    </td>
                    <td
                      className={cx(
                        commonStyles.der,
                        mv.tipo !== 'abono' && commonStyles.montoPositivo,
                      )}
                    >
                      {mv.tipo === 'abono' ? '−' : '+'}
                      {monto(mv.montoCentavos)}
                    </td>
                    <td className={cx(commonStyles.der)}>
                      {esPrestamoEditable(mv) && (
                        <>
                          <Button size="sm" onClick={() => abrirEdicionPrestamo(mv)}>
                            Editar
                          </Button>{' '}
                          <Button size="sm" onClick={() => setPrestamoABorrar(mv)}>
                            Borrar
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {facturasCliente.length > 0 && (
            <div className={cx(commonStyles.tablaScroll)}>
              <table className={cx(commonStyles.tablaGenerica)} aria-label="Facturas del cliente">
                <thead>
                  <tr>
                    <th>Factura</th>
                    <th>Fecha</th>
                    <th className={cx(commonStyles.der)}>Total</th>
                    <th className={cx(commonStyles.der)}>Abonado a préstamo</th>
                    <th className={cx(commonStyles.der)}>Abonar</th>
                  </tr>
                </thead>
                <tbody>
                  {facturasCliente.map((f) => {
                    const abonado = abonadoAPrestamoDeFactura(store.state.prestamos, f.id)
                    const maximo =
                      f.estado === 'vigente'
                        ? abonoPrestamoAplicable(f, abonado, deudaPrestamo)
                        : 0
                    return (
                      <tr key={f.id}>
                        <td className={cx(commonStyles.numDoc)}>
                          {numeroDocumento('compra', f.numero)}
                          {f.estado === 'anulada' ? ' · anulada' : ''}
                        </td>
                        <td>{fechaHora(f.fecha)}</td>
                        <td className={cx(commonStyles.der)}>{monto(f.totalCentavos)}</td>
                        <td className={cx(commonStyles.der)}>
                          {abonado > 0 ? monto(abonado) : '—'}
                        </td>
                        <td className={cx(commonStyles.der)}>
                          <Button size="sm" disabled={maximo <= 0} onClick={() => abrirAbono(f)}>
                            Abonar a préstamo
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className={cx(commonStyles.tablaScroll)}>
            <table className={cx(commonStyles.tablaGenerica)}>
              <thead>
                <tr>
                  <th>Material</th>
                  <th className={cx(commonStyles.der)}>Precio por libra</th>
                  <th>Origen</th>
                  <th className={cx(commonStyles.der)}>Cambiar</th>
                </tr>
              </thead>
              <tbody>
                {materiales.map((m) => {
                  const esPropio =
                    !proveedor.esGeneral &&
                    precios.some((p) => p.clienteId === proveedor.id && p.materialId === m.id)
                  const valor = precioEfectivo(precios, proveedor.id, m.id)
                  return (
                    <tr key={m.id}>
                      <td>{m.nombre}</td>
                      <td className={cx(commonStyles.der)}>
                        {valor === null ? 'Sin precio' : monto(valor)}
                        {recienActualizado === m.id && (
                          <>
                            {' '}
                            <Badge tone="aviso">actualizado</Badge>
                          </>
                        )}
                      </td>
                      <td>
                        <Badge tone={esPropio ? 'positivo' : 'neutro'}>
                          {esPropio ? 'Propio' : 'General'}
                        </Badge>
                      </td>
                      <td className={cx(commonStyles.der)}>
                        <Button size="sm" onClick={() => abrirCambio(m.id)}>
                          Cambiar precio
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {editandoMaterial !== null && materialEnEdicion && (
        <Modal
          title="Cambiar precio"
          onClose={() => setEditandoMaterial(null)}
          footer={
            <>
              <Button onClick={() => setEditandoMaterial(null)}>Cancelar</Button>
              <Button variant="primario" disabled={!puedeGuardar} onClick={guardarCambio}>
                Guardar nuevo precio
              </Button>
            </>
          }
        >
          <p>
            <strong>{materialEnEdicion.nombre}</strong> para <strong>{proveedor.nombre}</strong>
          </p>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="precio-nuevo">
              Precio actual: {monto(precioActual)} por {materialEnEdicion.unidad} — nuevo precio
              (C$)
            </label>
            <input
              id="precio-nuevo"
              className={cx(uiStyles.campo)}
              autoFocus
              inputMode="decimal"
              value={textoPrecio}
              onChange={(e) => setTextoPrecio(limpiarTextoPrecio(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && puedeGuardar) guardarCambio()
              }}
            />
          </div>
          <p className={cx(commonStyles.ayuda)}>
            Se le dará este precio a {proveedor.nombre} desde ahora. Las facturas ya emitidas no
            cambian.
          </p>
        </Modal>
      )}

      {modalAnticipo && (
        <Modal
          title={anticipoEditando ? 'Editar anticipo' : `Dar anticipo a ${proveedor.nombre}`}
          onClose={cerrarModalAnticipo}
          footer={
            <>
              <Button onClick={cerrarModalAnticipo}>Cancelar</Button>
              <Button variant="primario" disabled={!puedeAnticipo} onClick={confirmarAnticipo}>
                {anticipoEditando ? 'Guardar cambios' : 'Dar anticipo'}
              </Button>
            </>
          }
        >
          <p>
            Anticipo pendiente actual: <strong>{monto(saldoCliente)}</strong>
          </p>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="monto-anticipo">Monto que se entrega (C$)</label>
            <input
              id="monto-anticipo"
              className={cx(uiStyles.campo)}
              autoFocus
              inputMode="decimal"
              placeholder="0.00"
              value={textoAnticipo}
              onChange={(e) => setTextoAnticipo(limpiarTextoPrecio(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && puedeAnticipo) confirmarAnticipo()
              }}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="nota-anticipo">Nota (opcional)</label>
            <input
              id="nota-anticipo"
              className={cx(uiStyles.campo)}
              value={notaAnticipo}
              placeholder="Ej.: adelanto para acopio de cobre"
              onChange={(e) => setNotaAnticipo(e.target.value)}
            />
          </div>
          <p className={cx(commonStyles.ayuda)}>
            Queda como saldo a favor del cliente hasta que traiga material. En la compra se
            puede aplicar una parte o todo.
          </p>
        </Modal>
      )}

      {anticipoABorrar && (
        <Modal
          title="Borrar anticipo"
          onClose={() => setAnticipoABorrar(null)}
          footer={
            <>
              <Button onClick={() => setAnticipoABorrar(null)}>Cancelar</Button>
              <Button variant="primario" onClick={confirmarBorrarAnticipo}>
                Borrar anticipo
              </Button>
            </>
          }
        >
          <p>
            Se borrará el anticipo de <strong>{monto(anticipoABorrar.montoCentavos)}</strong> del{' '}
            {fechaHora(anticipoABorrar.fecha)}
            {anticipoABorrar.nota ? ` (${anticipoABorrar.nota})` : ''}. El saldo de{' '}
            {proveedor.nombre} queda en{' '}
            <strong>{monto(saldoCliente - anticipoABorrar.montoCentavos)}</strong>.
          </p>
        </Modal>
      )}

      {modalPrestamo && (
        <Modal
          title={prestamoEditando ? 'Editar préstamo' : `Dar préstamo a ${proveedor.nombre}`}
          onClose={cerrarModalPrestamo}
          footer={
            <>
              <Button onClick={cerrarModalPrestamo}>Cancelar</Button>
              <Button variant="primario" disabled={!puedePrestamo} onClick={confirmarPrestamo}>
                {prestamoEditando ? 'Guardar cambios' : 'Dar préstamo'}
              </Button>
            </>
          }
        >
          <p>
            Deuda por préstamo actual: <strong>{monto(deudaPrestamo)}</strong>
          </p>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="monto-prestamo">Monto que se presta (C$)</label>
            <input
              id="monto-prestamo"
              className={cx(uiStyles.campo)}
              autoFocus
              inputMode="decimal"
              placeholder="0.00"
              value={textoPrestamo}
              onChange={(e) => setTextoPrestamo(limpiarTextoPrecio(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && puedePrestamo) confirmarPrestamo()
              }}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="nota-prestamo">Nota (opcional)</label>
            <input
              id="nota-prestamo"
              className={cx(uiStyles.campo)}
              value={notaPrestamo}
              placeholder="Ej.: préstamo para herramienta"
              onChange={(e) => setNotaPrestamo(e.target.value)}
            />
          </div>
          <p className={cx(commonStyles.ayuda)}>
            Es dinero que la empresa le presta al cliente; queda como deuda suya. Se abona desde sus
            facturas con «Abonar a préstamo».
          </p>
        </Modal>
      )}

      {prestamoABorrar && (
        <Modal
          title="Borrar préstamo"
          onClose={() => setPrestamoABorrar(null)}
          footer={
            <>
              <Button onClick={() => setPrestamoABorrar(null)}>Cancelar</Button>
              <Button variant="primario" onClick={confirmarBorrarPrestamo}>
                Borrar préstamo
              </Button>
            </>
          }
        >
          <p>
            Se borrará el préstamo de <strong>{monto(prestamoABorrar.montoCentavos)}</strong> del{' '}
            {fechaHora(prestamoABorrar.fecha)}
            {prestamoABorrar.nota ? ` (${prestamoABorrar.nota})` : ''}. La deuda de{' '}
            {proveedor.nombre} queda en{' '}
            <strong>{monto(deudaPrestamo - prestamoABorrar.montoCentavos)}</strong>.
          </p>
        </Modal>
      )}

      {facturaAbonando && (
        <Modal
          title={`Abonar a préstamo desde la factura ${String(facturaAbonando.numero).padStart(5, '0')}`}
          onClose={() => setFacturaAbonando(null)}
          footer={
            <>
              <Button onClick={() => setFacturaAbonando(null)}>Cancelar</Button>
              <Button variant="primario" disabled={!puedeAbonar} onClick={confirmarAbono}>
                Abonar a préstamo
              </Button>
            </>
          }
        >
          <p>
            Deuda actual: <strong>{monto(deudaPrestamo)}</strong> · Se puede abonar como máximo{' '}
            <strong>{monto(maximoAbono)}</strong> (efectivo pendiente de esta factura).
          </p>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="monto-abono">Monto a abonar (C$)</label>
            <input
              id="monto-abono"
              className={cx(uiStyles.campo)}
              autoFocus
              inputMode="decimal"
              placeholder="0.00"
              value={textoAbono}
              onChange={(e) => setTextoAbono(limpiarTextoPrecio(e.target.value))}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="nota-abono">Nota (opcional)</label>
            <input
              id="nota-abono"
              className={cx(uiStyles.campo)}
              value={notaAbono}
              placeholder="Ej.: se descontó de la factura"
              onChange={(e) => setNotaAbono(e.target.value)}
            />
          </div>
          {montoAbono > maximoAbono && (
            <p className={cx(commonStyles.ayuda)}>
              El monto no puede pasar de {monto(maximoAbono)}.
            </p>
          )}
        </Modal>
      )}

      {modalCliente && (
        <Modal
          title="Editar cliente"
          onClose={() => setModalCliente(false)}
          footer={
            <>
              <Button onClick={() => setModalCliente(false)}>Cancelar</Button>
              <Button
                variant="primario"
                disabled={nombreCliente.trim() === ''}
                onClick={confirmarEdicionCliente}
              >
                Guardar cambios
              </Button>
            </>
          }
        >
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="cliente-editar-nombre">Nombre</label>
            <input
              id="cliente-editar-nombre"
              className={cx(uiStyles.campo)}
              autoFocus
              value={nombreCliente}
              onChange={(e) => setNombreCliente(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nombreCliente.trim() !== '') confirmarEdicionCliente()
              }}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="cliente-editar-telefono">Teléfono (opcional)</label>
            <input
              id="cliente-editar-telefono"
              className={cx(uiStyles.campo)}
              value={telefonoCliente}
              onChange={(e) => setTelefonoCliente(e.target.value)}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="cliente-editar-notas">Notas (opcional)</label>
            <input
              id="cliente-editar-notas"
              className={cx(uiStyles.campo)}
              value={notasCliente}
              onChange={(e) => setNotasCliente(e.target.value)}
            />
          </div>
          <p className={cx(commonStyles.ayuda)}>
            Cambia solo los datos del cliente: sus precios y facturas ya emitidas quedan igual.
          </p>
        </Modal>
      )}

      {modalNuevo && (
        <Modal
          title="Nuevo cliente"
          onClose={() => {
            setModalNuevo(false)
            setNombreNuevo('')
          }}
          footer={
            <>
              <Button
                onClick={() => {
                  setModalNuevo(false)
                  setNombreNuevo('')
                }}
              >
                Cancelar
              </Button>
              <Button
                variant="primario"
                disabled={nombreNuevo.trim() === ''}
                onClick={crearCliente}
              >
                Crear cliente
              </Button>
            </>
          }
        >
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="cliente-nombre">Nombre</label>
            <input
              id="cliente-nombre"
              className={cx(uiStyles.campo)}
              autoFocus
              value={nombreNuevo}
              placeholder="Ej.: Rosa Pérez"
              onChange={(e) => setNombreNuevo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nombreNuevo.trim() !== '') crearCliente()
              }}
            />
          </div>
          <p className={cx(commonStyles.ayuda)}>
            Solo el nombre es obligatorio. El cliente arranca con los precios generales.
          </p>
        </Modal>
      )}
    </>
  )
}
