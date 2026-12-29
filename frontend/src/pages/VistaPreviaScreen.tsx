import styles from './VistaPreviaScreen.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { useState } from 'react'
import type { Comprobante, ComprobanteCompra } from '@/data/mock'
import {
  anticipoAplicable,
  cantidadDeItemDraft,
  draftACompraItems,
  preciosCambiados,
  type CompraDraft,
} from '@/lib/draft'
import { useStore } from '@/context/store'
import { cantidadDeCompraItem, materialPorId, saldoAnticipo, totalCentavos } from '@sistema/shared'
import { monto, numeroDocumento } from '@sistema/shared'
import { nombreArchivoBorrador } from '@/lib/descargas'
import { descargarComprobanteExcel } from '@/lib/excelDocumento'
import { descargarComprobantePdf } from '@/lib/pdfDocumento'
import { useImpresion, AvisoImpresion } from '@/context/impresion'
import { HojaFactura, type FilaHoja } from '@/components/common/HojaFactura'
import { Button, Icon, Modal } from '@/components/common/ui'

interface Props {
  draft: CompraDraft
  emitida: ComprobanteCompra | null
  /** Verdadero dentro de CrisMetal: numeración T- y pago a cuenta de la sucursal. */
  sucursal?: boolean
  onVolver: () => void
  onEmitida: (comprobante: ComprobanteCompra) => void
  onCerrarPestana: () => void
  onVerFactura: (comprobante: ComprobanteCompra) => void
}

export function VistaPreviaScreen({
  draft,
  emitida,
  sucursal = false,
  onVolver,
  onEmitida,
  onCerrarPestana,
  onVerFactura,
}: Props) {
  const store = useStore()
  const impresion = useImpresion()
  const { materiales, proveedores } = store.state
  const proveedor = proveedores.find((p) => p.id === draft.proveedorId)
  const nombreProveedor = proveedor?.nombre ?? 'Cliente común'
  const cambios = preciosCambiados(draft, materiales)
  const [preguntando, setPreguntando] = useState(false)
  const [fecha] = useState(() => new Date().toISOString())

  function filasDesdeDraft(): FilaHoja[] {
    return draft.items
      .filter((it) => cantidadDeItemDraft(it) > 0)
      .map((it) => {
        const material = materialPorId(materiales, it.materialId)
        const cantidad = cantidadDeItemDraft(it)
        return {
          nombre: material?.nombre ?? it.materialId,
          cantidad,
          unidad: material?.unidad ?? 'lb',
          precioCentavos: it.precioCentavos,
          subtotalCentavos: totalCentavos(cantidad, it.precioCentavos),
        }
      })
  }

  function filasDesdeEmitida(doc: ComprobanteCompra): FilaHoja[] {
    return doc.items.map((it) => {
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

  const filas = emitida ? filasDesdeEmitida(emitida) : filasDesdeDraft()
  const total = emitida ? emitida.totalCentavos : filas.reduce((acc, f) => acc + f.subtotalCentavos, 0)
  const numeroVisible = sucursal ? store.state.nextCompraSucursalNumero : store.state.nextCompraNumero
  const numeroTexto = (numero: number | null) =>
    numero === null
      ? 'BORRADOR'
      : `N° ${numeroDocumento('compra', numero, sucursal ? 'sucursal' : undefined)}`

  const saldoCliente = saldoAnticipo(store.state.anticipos, draft.proveedorId)
  const aplicadoDraft = sucursal ? 0 : anticipoAplicable(draft, saldoCliente)
  const anticipoMostrado = emitida ? (emitida.anticipoAplicadoCentavos ?? 0) : aplicadoDraft

  function emitir(guardarEnLista: boolean) {
    if (guardarEnLista && cambios.length > 0) {
      store.guardarPrecios(
        draft.proveedorId,
        cambios.map((c) => ({ materialId: c.materialId, precioCentavos: c.a })),
      )
    }
    const doc = store.agregarCompra({
      proveedorId: draft.proveedorId,
      proveedorNombre: nombreProveedor,
      fecha,
      items: draftACompraItems(draft),
      ...(draft.corrigeA !== undefined ? { corrigeA: draft.corrigeA } : {}),
      ...(sucursal ? { origen: 'sucursal' as const } : {}),
      ...(aplicadoDraft > 0 ? { anticipoAplicadoCentavos: aplicadoDraft } : {}),
    })
    store.notify(`Factura ${numeroDocumento('compra', doc.numero, doc.origen)} emitida y agregada al inventario.`)
    onEmitida(doc)
    // Save first, then try to print: a printing failure never loses or duplicates the invoice.
    void impresion.imprimir(doc, materiales)
  }

  function manejarEmitir() {
    if (cambios.length > 0) {
      setPreguntando(true)
      return
    }
    emitir(false)
  }

  function comprobanteBorrador(): Comprobante {
    return {
      id: 'borrador',
      numero: numeroVisible,
      tipo: 'compra',
      fecha,
      proveedorId: draft.proveedorId,
      proveedorNombre: nombreProveedor,
      estado: 'vigente',
      items: draftACompraItems(draft),
      totalCentavos: total,
      ...(sucursal ? { origen: 'sucursal' as const } : {}),
      ...(aplicadoDraft > 0 ? { anticipoAplicadoCentavos: aplicadoDraft } : {}),
    }
  }

  async function descargarPdfBorrador() {
    try {
      await descargarComprobantePdf(comprobanteBorrador(), materiales, {
        nombreArchivo: nombreArchivoBorrador(sucursal, 'pdf'),
        numeroTexto: 'BORRADOR',
      })
      store.notify('Se descargó el PDF del borrador.')
    } catch {
      store.notify('No se pudo generar el PDF del borrador.')
    }
  }

  async function descargarExcelBorrador() {
    try {
      await descargarComprobanteExcel(comprobanteBorrador(), materiales, {
        nombreArchivo: nombreArchivoBorrador(sucursal, 'xlsx'),
        numeroTexto: 'BORRADOR',
      })
      store.notify('Se descargó el Excel del borrador.')
    } catch {
      store.notify('No se pudo generar el Excel del borrador.')
    }
  }

  async function descargarExcelEmitida(doc: ComprobanteCompra) {
    try {
      await descargarComprobanteExcel(doc, materiales)
      store.notify('Se descargó el Excel del comprobante.')
    } catch {
      store.notify('No se pudo generar el Excel del comprobante.')
    }
  }

  async function guardarPdfEmitida(doc: ComprobanteCompra) {
    try {
      await descargarComprobantePdf(doc, materiales)
      store.notify('Se descargó el PDF del comprobante.')
    } catch {
      store.notify('No se pudo generar el PDF del comprobante.')
    }
  }

  if (emitida) {
    const conAnticipo = !sucursal && (emitida.anticipoAplicadoCentavos ?? 0) > 0
    return (
      <div className={cx(styles.hojaWrap)}>
        <button type="button" className={cx(styles.btnVolver)} onClick={onVolver}>
          <Icon name="atras" size={20} /> Regresar
        </button>
        <section className={cx(commonStyles.card, styles.exito, commonStyles.noImprimir)} role="status">
          <span className={cx(styles.exitoIcono)}>
            <Icon name="check" size={30} />
          </span>
          <h1 className={cx(styles.exitoTitulo)}>
            {sucursal ? 'Compra de sucursal ' : 'Factura '}
            {numeroDocumento('compra', emitida.numero, emitida.origen)} emitida
          </h1>
          <p className={cx(styles.exitoTexto)}>
            Se agregó al inventario y quedó en el historial.{' '}
            {sucursal ? (
              <>
                Total a cuenta de la sucursal: <strong>{monto(emitida.totalCentavos)}</strong>.
              </>
            ) : conAnticipo ? (
              <>
                Pagado: <strong>{monto(emitida.anticipoAplicadoCentavos ?? 0)}</strong> con
                anticipo +{' '}
                <strong>
                  {monto(emitida.totalCentavos - (emitida.anticipoAplicadoCentavos ?? 0))}
                </strong>{' '}
                en efectivo.
              </>
            ) : (
              <>
                Total pagado en efectivo: <strong>{monto(emitida.totalCentavos)}</strong>.
              </>
            )}
          </p>
          <p className={cx(styles.exitoTexto)}>
            Si el cliente pide otra copia, reimprimila acá o desde Facturas.
          </p>
          <AvisoImpresion
            estado={impresion.estado}
            onReintentar={() => void impresion.reintentar()}
            onGuardarPdf={() => void guardarPdfEmitida(emitida)}
          />
          <div className={cx(styles.exitoAcciones)}>
            <Button
              variant="primario"
              disabled={impresion.imprimiendo}
              onClick={() => void impresion.imprimir(emitida, materiales, { copia: true })}
            >
              <Icon name="imprimir" size={20} /> Imprimir otra copia
            </Button>
            <Button onClick={() => void guardarPdfEmitida(emitida)}>
              <Icon name="descargar" size={20} /> Descargar PDF
            </Button>
            <Button onClick={() => void descargarExcelEmitida(emitida)}>
              <Icon name="descargar" size={20} /> Descargar Excel
            </Button>
            <Button onClick={() => onVerFactura(emitida)}>Ver en Facturas</Button>
            <Button onClick={onCerrarPestana}>Cerrar pestaña</Button>
          </div>
        </section>

        <HojaFactura
          numero={emitida.numero}
          numeroTexto={numeroTexto(emitida.numero)}
          fecha={emitida.fecha}
          proveedorNombre={emitida.proveedorNombre}
          filas={filas}
          totalCentavos={emitida.totalCentavos}
          anticipoAplicadoCentavos={sucursal ? 0 : anticipoMostrado}
          pagoTexto={sucursal ? 'a cuenta de la sucursal' : undefined}
        />
      </div>
    )
  }

  return (
    <div className={cx(styles.hojaWrap)}>
      <button type="button" className={cx(styles.btnVolver)} onClick={onVolver}>
        <Icon name="atras" size={20} /> Regresar
      </button>
      <header
        className={cx(commonStyles.pageHead, commonStyles.noImprimir, styles.encabezadoVista)}
      >
        <div>
          <h1>Vista previa</h1>
          <p className={cx(commonStyles.sub)}>
            Así se ve la factura. Todavía no se emitió: al emitir se le asigna el número{' '}
            {numeroDocumento('compra', numeroVisible, sucursal ? 'sucursal' : undefined)} y entra al
            inventario.
          </p>
        </div>
      </header>

      <div className={cx(styles.hojaAcciones)}>
        <Button onClick={() => void descargarPdfBorrador()}>
          <Icon name="imprimir" size={20} /> Descargar PDF
        </Button>
        <Button onClick={() => void descargarExcelBorrador()}>
          <Icon name="descargar" size={20} /> Descargar Excel
        </Button>
        <Button variant="primario" size="lg" onClick={manejarEmitir}>
          <Icon name="check" size={20} /> Emitir e imprimir
        </Button>
        <Button onClick={manejarEmitir}>Solo emitir</Button>
      </div>

      <HojaFactura
        numero={null}
        numeroTexto={numeroTexto(null)}
        fecha={fecha}
        proveedorNombre={nombreProveedor}
        filas={filas}
        totalCentavos={total}
        anticipoAplicadoCentavos={sucursal ? 0 : anticipoMostrado}
        pagoTexto={sucursal ? 'a cuenta de la sucursal' : undefined}
      />

      {preguntando && (
        <Modal
          title="Se cambió un precio"
          onClose={() => setPreguntando(false)}
          footer={
            <>
              <Button
                onClick={() => {
                  setPreguntando(false)
                  emitir(false)
                }}
              >
                Solo esta factura
              </Button>
              <Button
                variant="primario"
                onClick={() => {
                  setPreguntando(false)
                  emitir(true)
                }}
              >
                Guardar como precio del proveedor
              </Button>
            </>
          }
        >
          <p>Estos precios no son los de la lista de {nombreProveedor}:</p>
          <table className={cx(commonStyles.tablaGenerica)}>
            <tbody>
              {cambios.map((c) => (
                <tr key={c.materialId}>
                  <td>{c.nombre}</td>
                  <td className={cx(commonStyles.der)}>
                    {c.de === null ? 'sin precio' : monto(c.de)} → <strong>{monto(c.a)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={cx(commonStyles.ayuda)}>
            ¿Guardar estos precios para {nombreProveedor} en las próximas compras?
          </p>
        </Modal>
      )}
    </div>
  )
}
