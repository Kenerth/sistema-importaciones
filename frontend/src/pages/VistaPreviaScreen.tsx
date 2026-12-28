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
import { descargarComprobanteCsv } from '@/lib/descargas'
import { imprimirFactura } from '@/lib/impresion'
import { HojaFactura, type FilaHoja } from '@/components/common/HojaFactura'
import { Button, Icon, Modal } from '@/components/common/ui'

const FILAS_MOCK: FilaHoja[] = [
  {
    nombre: 'Cobre No. 1',
    cantidad: 199,
    unidad: 'lb',
    precioCentavos: 1100,
    subtotalCentavos: 218900,
  },
  {
    nombre: 'Aluminio Mixto',
    cantidad: 58,
    unidad: 'lb',
    precioCentavos: 210,
    subtotalCentavos: 12180,
  },
]

const ANTICIPO_MOCK = 100000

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

  const filasReales = emitida ? filasDesdeEmitida(emitida) : filasDesdeDraft()
  const esMock = !emitida && filasReales.length === 0
  const filas = esMock ? FILAS_MOCK : filasReales
  const total = emitida ? emitida.totalCentavos : filas.reduce((acc, f) => acc + f.subtotalCentavos, 0)
  const numeroVisible = sucursal ? store.state.nextCompraSucursalNumero : store.state.nextCompraNumero
  const numeroTexto = (numero: number | null) =>
    numero === null
      ? 'BORRADOR'
      : `N° ${numeroDocumento('compra', numero, sucursal ? 'sucursal' : undefined)}`

  const saldoCliente = saldoAnticipo(store.state.anticipos, draft.proveedorId)
  const aplicadoDraft = sucursal ? 0 : esMock ? ANTICIPO_MOCK : anticipoAplicable(draft, saldoCliente)
  const anticipoMostrado = emitida ? (emitida.anticipoAplicadoCentavos ?? 0) : aplicadoDraft

  function emitir(guardarEnLista: boolean) {
    if (esMock) {
      store.notify('Cargá al menos una pesada para emitir.')
      return
    }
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
  }

  function manejarEmitir() {
    if (esMock) {
      store.notify('Cargá al menos una pesada para emitir.')
      return
    }
    if (cambios.length > 0) {
      setPreguntando(true)
      return
    }
    emitir(false)
  }

  function descargarExcel() {
    const borrador: Comprobante = {
      id: 'borrador',
      numero: numeroVisible,
      tipo: 'compra',
      fecha,
      proveedorId: draft.proveedorId,
      proveedorNombre: nombreProveedor,
      estado: 'vigente',
      items: draftACompraItems(draft),
      totalCentavos: total,
    }
    descargarComprobanteCsv(borrador, materiales, 'factura-borrador.csv')
    store.notify('Se descargó el Excel del borrador.')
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
            Se mandó a la impresora de voucher (simulado en la demo). Si el cliente pide otra
            copia, reimprimila acá o desde Facturas.
          </p>
          <div className={cx(styles.exitoAcciones)}>
            <Button variant="primario" onClick={() => imprimirFactura()}>
              <Icon name="imprimir" size={20} /> Imprimir otra copia
            </Button>
            <Button
              onClick={() =>
                descargarComprobanteCsv(
                  emitida,
                  materiales,
                  `factura-${numeroDocumento('compra', emitida.numero, emitida.origen)}.csv`,
                )
              }
            >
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

      {esMock && (
        <p className={cx(styles.avisoMock)}>
          Vista previa de ejemplo (mock): cargá al menos una pesada para emitir.
        </p>
      )}

      <div className={cx(styles.hojaAcciones)}>
        <Button onClick={() => imprimirFactura()}>
          <Icon name="imprimir" size={20} /> Descargar PDF
        </Button>
        <Button onClick={descargarExcel} disabled={esMock}>
          <Icon name="descargar" size={20} /> Descargar Excel
        </Button>
        <Button variant="primario" size="lg" onClick={manejarEmitir} disabled={esMock}>
          <Icon name="check" size={20} /> Emitir e imprimir
        </Button>
        <Button onClick={manejarEmitir} disabled={esMock}>
          Solo emitir
        </Button>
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
