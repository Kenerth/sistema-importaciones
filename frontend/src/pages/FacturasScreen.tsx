import styles from './FacturasScreen.module.css'
import uiStyles from '@/components/common/ui.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import type { Comprobante, ComprobanteCompra, Material } from '@/data/mock'
import type { CompraDraft } from '@/lib/draft'
import { useStore } from '@/context/store'
import { useImpresion, AvisoImpresion } from '@/context/impresion'
import {
  cantidadDeCompraItem,
  materialPorId,
  nuevoId,
  precioEfectivo,
  totalCentavos,
} from '@sistema/shared'
import { cantidad, codigoDocumento, fechaHora, fechaLarga, horaCorta, monto, numeroDocumento } from '@sistema/shared'
import { descargarComprobanteExcel } from '@/lib/excelDocumento'
import { descargarComprobantePdf } from '@/lib/pdfDocumento'
import { HojaFactura, type FilaHoja } from '@/components/common/HojaFactura'
import { Badge, Button, Icon, Modal } from '@/components/common/ui'

interface Props {
  buscarInicial?: string
  onCorregir: (draft: CompraDraft) => void
  /** Verdadero dentro de CrisMetal: lista solo las compras de la sucursal (serie T-). */
  soloSucursal?: boolean
}

function draftDesdeCompra(
  doc: ComprobanteCompra,
  materiales: Material[],
  precios: Array<{ clienteId: string; materialId: string; precioCentavos: number }>,
): CompraDraft {
  return {
    proveedorId: doc.proveedorId,
    abierto: null,
    corrigeA: doc.numero,
    anticipoAplicadoCentavos: 0,
    items: materiales.map((m) => {
      const item = doc.items.find((it) => it.materialId === m.id)
      if (item) {
        return {
          materialId: m.id,
          precioCentavos: item.precioCentavos,
          precioListaCentavos: item.precioCentavos,
          pesadas: item.pesadas.map((p) => ({ ...p, id: nuevoId() })),
        }
      }
      const precio = precioEfectivo(precios, doc.proveedorId, m.id) ?? 0
      return {
        materialId: m.id,
        precioCentavos: precio,
        precioListaCentavos: precio,
        pesadas: [],
      }
    }),
  }
}

export function FacturasScreen({ buscarInicial, onCorregir, soloSucursal = false }: Props) {
  const store = useStore()
  const impresion = useImpresion()
  const { materiales, precios } = store.state
  const esDeSucursal = (c: Comprobante) => c.tipo === 'compra' && c.origen === 'sucursal'
  const base = store.state.comprobantes.filter((c) =>
    soloSucursal ? esDeSucursal(c) : !esDeSucursal(c),
  )

  const [busqueda, setBusqueda] = useState(buscarInicial ?? '')
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null)
  const [verDocumento, setVerDocumento] = useState<Comprobante | null>(null)
  const [anulando, setAnulando] = useState<Comprobante | null>(null)
  const [motivo, setMotivo] = useState('')
  const [corrigiendo, setCorrigiendo] = useState<ComprobanteCompra | null>(null)
  const [motivoCorreccion, setMotivoCorreccion] = useState('')

  useEffect(() => {
    setBusqueda(buscarInicial ?? '')
    const digitos = (buscarInicial ?? '').replace(/\D/g, '')
    if (digitos === '') {
      setSeleccionadaId(null)
      return
    }
    const doc = store.state.comprobantes.find(
      (c) =>
        String(c.numero) === digitos &&
        c.tipo === 'compra' &&
        (c.origen === 'sucursal') === soloSucursal,
    )
    if (doc) setSeleccionadaId(doc.id)
    // Solo reacciona a lo que llega por navegación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscarInicial])

  const seleccionada = base.find((c) => c.id === seleccionadaId) ?? null

  const ordenados = [...base].sort((a, b) => b.fecha.localeCompare(a.fecha))
  const filtro = busqueda.trim().toLowerCase()
  const visibles = ordenados.filter((c) => {
    if (filtro === '') return true
    const texto = [
      numeroDocumento(c.tipo, c.numero, c.tipo === 'compra' ? c.origen : undefined),
      String(c.numero),
      c.tipo === 'compra' ? c.proveedorNombre : 'venta',
      ...c.items.map((it) => materialPorId(materiales, it.materialId)?.nombre ?? ''),
    ]
      .join(' ')
      .toLowerCase()
    return texto.includes(filtro)
  })

  function filasDe(c: Comprobante): FilaHoja[] {
    if (c.tipo === 'compra') {
      return c.items.map((it) => {
        const material = materialPorId(materiales, it.materialId)
        const cantidad = cantidadDeCompraItem(it)
        return {
          nombre: material?.nombre ?? it.materialId,
          cantidad,
          unidad: material?.unidad ?? 'lb',
          precioCentavos: it.precioCentavos,
          subtotalCentavos: totalCentavos(cantidad, it.precioCentavos),
        }
      })
    }
    return c.items.map((it) => {
      const material = materialPorId(materiales, it.materialId)
      return {
        nombre: material?.nombre ?? it.materialId,
        cantidad: it.cantidad,
        unidad: material?.unidad ?? 'lb',
        precioCentavos: it.precioCentavos,
        subtotalCentavos: totalCentavos(it.cantidad, it.precioCentavos),
      }
    })
  }

  async function descargarExcel(c: Comprobante) {
    try {
      await descargarComprobanteExcel(c, materiales)
      store.notify('Se descargó el Excel del comprobante.')
    } catch {
      store.notify('No se pudo generar el Excel del comprobante.')
    }
  }

  async function descargarPdf(c: Comprobante) {
    try {
      await descargarComprobantePdf(c, materiales)
      store.notify('Se descargó el PDF del comprobante.')
    } catch {
      store.notify('No se pudo generar el PDF del comprobante.')
    }
  }

  return (
    <>
      <header className={cx(commonStyles.pageHead)}>
        <div>
          <h1>{soloSucursal ? 'Facturas de CrisMetal' : 'Facturas'}</h1>
          <p className={cx(commonStyles.sub)}>
            {soloSucursal
              ? 'Compras de la sucursal (Tipitapa): serie T-, aparte de los clientes.'
              : 'Todas las compras y ventas. Buscá por número, proveedor o material.'}
          </p>
        </div>
      </header>

      <input
        className={cx(uiStyles.campo, commonStyles.buscador)}
        placeholder="Buscar por número (00007), proveedor o material…"
        aria-label="Buscar comprobante"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
      />

      <section className={cx(commonStyles.card, commonStyles.tablaScroll)}>
        <table className={cx(commonStyles.tablaGenerica)}>
          <thead>
            <tr>
              <th>N.º</th>
              <th>Tipo</th>
              <th>Fecha</th>
              <th>Proveedor</th>
              <th className={cx(commonStyles.der)}>Total</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((c) => (
              <tr
                key={c.id}
                className={cx(commonStyles.filaClick, c.estado === 'anulada' && commonStyles.filaAnulada)}
                tabIndex={0}
                onClick={() => setSeleccionadaId(c.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setSeleccionadaId(c.id)
                }}
              >
                <td className={cx(commonStyles.numDoc)}>
                  {numeroDocumento(c.tipo, c.numero, c.tipo === 'compra' ? c.origen : undefined)}
                </td>
                <td>{c.tipo === 'compra' ? 'Compra' : 'Venta'}</td>
                <td>
                  {fechaLarga(c.fecha)} · {horaCorta(c.fecha)}
                </td>
                <td>{c.tipo === 'compra' ? c.proveedorNombre : '—'}</td>
                <td className={cx(commonStyles.der)}>{monto(c.totalCentavos)}</td>
                <td>
                  {c.estado === 'vigente' ? (
                    <Badge tone="positivo">Vigente</Badge>
                  ) : (
                    <Badge tone="negativo">Anulada</Badge>
                  )}
                </td>
              </tr>
            ))}
            {visibles.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <span className={cx(commonStyles.ayuda)}>Sin resultados para «{busqueda}».</span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {seleccionada && (
        <div
          className={cx(styles.drawerCapa)}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSeleccionadaId(null)
          }}
        >
          <aside
            className={cx(styles.drawer)}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalle de ${codigoDocumento(seleccionada)}`}
          >
            <header className={cx(styles.drawerHead)}>
              <h2>{codigoDocumento(seleccionada)}</h2>
              <button
                className={cx(uiStyles.iconBtn)}
                aria-label="Cerrar detalle"
                onClick={() => setSeleccionadaId(null)}
              >
                <Icon name="equis" />
              </button>
            </header>

            <div className={cx(styles.drawerBody)}>
              <div>
                {seleccionada.estado === 'vigente' ? (
                  <Badge tone="positivo">Vigente</Badge>
                ) : (
                  <Badge tone="negativo">Anulada</Badge>
                )}{' '}
                <Badge tone={seleccionada.tipo === 'compra' ? 'info' : 'neutro'}>
                  {seleccionada.tipo === 'compra' ? 'Compra' : 'Venta'}
                </Badge>
              </div>

              <div className={cx(styles.drawerDatos)}>
                <span>
                  <strong>Fecha:</strong> {fechaHora(seleccionada.fecha)}
                </span>
                {seleccionada.tipo === 'compra' && (
                  <span>
                    <strong>Proveedor:</strong> {seleccionada.proveedorNombre}
                  </span>
                )}
                {seleccionada.tipo === 'compra' && seleccionada.corrigeA !== undefined && (
                  <span>
                    <strong>Corrige a:</strong> Factura{' '}
                    {numeroDocumento('compra', seleccionada.corrigeA, seleccionada.origen)}
                  </span>
                )}
                {seleccionada.tipo === 'compra' && seleccionada.reemplazadaPor !== undefined && (
                  <span>
                    <strong>Reemplazada por:</strong> Factura{' '}
                    {numeroDocumento('compra', seleccionada.reemplazadaPor, seleccionada.origen)}
                  </span>
                )}
                {seleccionada.estado === 'anulada' && (
                  <span>
                    <strong>Motivo de anulación:</strong> {seleccionada.motivoAnulacion}
                    {seleccionada.anuladoEn ? ` (${fechaHora(seleccionada.anuladoEn)})` : ''}
                  </span>
                )}
                {seleccionada.tipo === 'compra' && seleccionada.origen === 'sucursal' && (
                  <span>
                    <strong>Pago:</strong> a cuenta de la sucursal{' '}
                    {monto(seleccionada.totalCentavos)}
                  </span>
                )}
                {seleccionada.tipo === 'compra' &&
                  seleccionada.origen !== 'sucursal' &&
                  (seleccionada.anticipoAplicadoCentavos ?? 0) > 0 && (
                    <span>
                      <strong>Pago:</strong> anticipo{' '}
                      {monto(seleccionada.anticipoAplicadoCentavos ?? 0)} + efectivo{' '}
                      {monto(
                        seleccionada.totalCentavos - (seleccionada.anticipoAplicadoCentavos ?? 0),
                      )}
                    </span>
                  )}
              </div>

              <div className={cx(commonStyles.tablaScroll)}>
                <table className={cx(commonStyles.tablaGenerica)}>
                  <thead>
                    <tr>
                      <th>Material</th>
                      <th className={cx(commonStyles.der)}>Libras</th>
                      <th className={cx(commonStyles.der)}>Precio</th>
                      <th className={cx(commonStyles.der)}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filasDe(seleccionada).map((f, i) => (
                      <tr key={i}>
                        <td>{f.nombre}</td>
                        <td className={cx(commonStyles.der)}>
                          {cantidad(f.cantidad)} {f.unidad}
                        </td>
                        <td className={cx(commonStyles.der)}>{monto(f.precioCentavos)}</td>
                        <td className={cx(commonStyles.der)}>{monto(f.subtotalCentavos)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3} className={cx(commonStyles.der)}>
                        <strong>Total</strong>
                      </td>
                      <td className={cx(commonStyles.der)}>
                        <strong>{monto(seleccionada.totalCentavos)}</strong>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className={cx(styles.drawerAcciones)}>
                <Button
                  size="sm"
                  onClick={() => {
                    impresion.limpiar()
                    setVerDocumento(seleccionada)
                  }}
                >
                  <Icon name="imprimir" size={18} /> Reimprimir / PDF
                </Button>
                <Button size="sm" onClick={() => void descargarExcel(seleccionada)}>
                  <Icon name="descargar" size={18} /> Descargar Excel
                </Button>
              </div>
            </div>

            {seleccionada.estado === 'vigente' && (
              <div className={cx(styles.drawerPie)}>
                {seleccionada.tipo === 'compra' && (
                  <Button
                    variant="primario"
                    block
                    onClick={() => {
                      if (seleccionada.tipo === 'compra') {
                        setCorrigiendo(seleccionada)
                        setMotivoCorreccion('')
                      }
                    }}
                  >
                    Corregir
                  </Button>
                )}
                <Button
                  variant="peligro"
                  block
                  onClick={() => {
                    setAnulando(seleccionada)
                    setMotivo('')
                  }}
                >
                  Anular {seleccionada.tipo === 'compra' ? 'factura' : 'venta'}
                </Button>
              </div>
            )}
          </aside>
        </div>
      )}

      {anulando && (
        <Modal
          title={`Anular ${codigoDocumento(anulando)}`}
          onClose={() => setAnulando(null)}
          footer={
            <>
              <Button onClick={() => setAnulando(null)}>Cancelar</Button>
              <Button
                variant="peligro"
                disabled={motivo.trim() === ''}
                onClick={() => {
                  const doc = anulando
                  store.anularComprobante(doc.id, motivo.trim())
                  store.notify(
                    `${codigoDocumento(doc)} anulada: se revirtió su movimiento en el inventario.`,
                  )
                  setAnulando(null)
                  setMotivo('')
                }}
              >
                Anular factura
              </Button>
            </>
          }
        >
          <p>
            La factura no se borra: queda en el historial con la chapa «Anulada» y su
            movimiento se revierte en el inventario.
          </p>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="motivo-anulacion">Motivo (obligatorio)</label>
            <input
              id="motivo-anulacion"
              className={cx(uiStyles.campo)}
              autoFocus
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej.: se eligió el proveedor equivocado"
            />
          </div>
        </Modal>
      )}

      {corrigiendo && (
        <Modal
          title={`Corregir ${codigoDocumento(corrigiendo)}`}
          onClose={() => setCorrigiendo(null)}
          footer={
            <>
              <Button onClick={() => setCorrigiendo(null)}>Cancelar</Button>
              <Button
                variant="primario"
                disabled={motivoCorreccion.trim() === ''}
                onClick={() => {
                  const doc = corrigiendo
                  store.anularComprobante(doc.id, motivoCorreccion.trim())
                  const draft = draftDesdeCompra(doc, materiales, precios)
                  store.notify(`Corregí ${codigoDocumento(doc)}: revisá y emití la nueva.`)
                  setCorrigiendo(null)
                  setMotivoCorreccion('')
                  onCorregir(draft)
                }}
              >
                Anular y corregir
              </Button>
            </>
          }
        >
          <p>
            La factura {codigoDocumento(corrigiendo)} se anula con su motivo y se abre una
            nueva con los mismos datos para que la ajustes. La nueva se emite como una
            factura aparte, con su propio número.
          </p>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="motivo-correccion">Motivo (obligatorio)</label>
            <input
              id="motivo-correccion"
              className={cx(uiStyles.campo)}
              autoFocus
              value={motivoCorreccion}
              onChange={(e) => setMotivoCorreccion(e.target.value)}
              placeholder="Ej.: precio equivocado"
            />
          </div>
        </Modal>
      )}

      {verDocumento && (
        <Modal
          title={`${codigoDocumento(verDocumento)}${verDocumento.estado === 'anulada' ? ' — anulada' : ''}`}
          onClose={() => setVerDocumento(null)}
          ancho
          footer={
            <>
              <Button onClick={() => setVerDocumento(null)}>Cerrar</Button>
              <Button
                disabled={impresion.imprimiendo}
                onClick={() => void impresion.imprimir(verDocumento, materiales, { copia: true })}
              >
                <Icon name="imprimir" size={20} /> Imprimir
              </Button>
              <Button variant="primario" onClick={() => void descargarPdf(verDocumento)}>
                <Icon name="descargar" size={20} /> Descargar PDF
              </Button>
            </>
          }
        >
          <AvisoImpresion
            estado={impresion.estado}
            onReintentar={() => void impresion.reintentar()}
            onGuardarPdf={() => void descargarPdf(verDocumento)}
          />
          <HojaFactura
            numero={verDocumento.numero}
            numeroTexto={`N° ${numeroDocumento(
              verDocumento.tipo,
              verDocumento.numero,
              verDocumento.tipo === 'compra' ? verDocumento.origen : undefined,
            )}`}
            fecha={verDocumento.fecha}
            proveedorNombre={verDocumento.tipo === 'compra' ? verDocumento.proveedorNombre : '—'}
            filas={filasDe(verDocumento)}
            totalCentavos={verDocumento.totalCentavos}
            anulada={verDocumento.estado === 'anulada'}
            anticipoAplicadoCentavos={
              verDocumento.tipo === 'compra' && verDocumento.origen !== 'sucursal'
                ? (verDocumento.anticipoAplicadoCentavos ?? 0)
                : 0
            }
            pagoTexto={
              verDocumento.tipo === 'compra' && verDocumento.origen === 'sucursal'
                ? 'a cuenta de la sucursal'
                : undefined
            }
          />
        </Modal>
      )}
    </>
  )
}
