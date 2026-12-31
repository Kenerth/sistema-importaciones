import styles from './VentasScreen.module.css'
import uiStyles from '@/components/common/ui.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { useState } from 'react'
import type { ComprobanteVenta, VentaItem } from '@/data/mock'
import { useStore } from '@/context/store'
import { materialPorId, stockDeMaterial, totalCentavos } from '@sistema/shared'
import {
  cantidadConUnidad,
  fechaLarga,
  horaCorta,
  limpiarTextoPrecio,
  monto,
  numeroDocumento,
  parsearEntero,
  parsearPrecio,
} from '@sistema/shared'
import { Button, Icon } from '@/components/common/ui'
import { HojaFactura, type FilaHoja } from '@/components/common/HojaFactura'
import { AvisoImpresion, useImpresion } from '@/context/impresion'
import { descargarComprobanteExcel } from '@/lib/excelDocumento'
import { descargarComprobantePdf } from '@/lib/pdfDocumento'

export function VentasScreen() {
  const store = useStore()
  const impresion = useImpresion()
  const { materiales, comprobantes, ajustes } = store.state
  const [materialId, setMaterialId] = useState(materiales[0].id)
  const [cantidad, setCantidad] = useState(0)
  const [textoPrecio, setTextoPrecio] = useState('')
  const [items, setItems] = useState<VentaItem[]>([])
  const [emitida, setEmitida] = useState<ComprobanteVenta | null>(null)

  const material = materialPorId(materiales, materialId) ?? materiales[0]
  const stock = stockDeMaterial(comprobantes, materialId, material.unidad, ajustes)
  const enBorrador = items
    .filter((it) => it.materialId === materialId)
    .reduce((acc, it) => acc + it.cantidad, 0)
  const stockDisponible = stock - enBorrador
  const precioCentavos = parsearPrecio(textoPrecio)
  const subtotal = totalCentavos(cantidad, precioCentavos)
  const excede = cantidad > stockDisponible
  const puedeAgregar = cantidad > 0 && precioCentavos > 0 && !excede
  const totalVenta = items.reduce(
    (acc, it) => acc + totalCentavos(it.cantidad, it.precioCentavos),
    0,
  )

  const ventas = comprobantes
    .filter((c): c is ComprobanteVenta => c.tipo === 'venta')
    .sort((a, b) => b.fecha.localeCompare(a.fecha))

  function agregarItem() {
    if (!puedeAgregar) return
    setItems((prev) => [...prev, { materialId, cantidad, precioCentavos }])
    setCantidad(0)
    setTextoPrecio('')
  }

  function quitarItem(indice: number) {
    setItems((prev) => prev.filter((_, i) => i !== indice))
  }

  function registrar() {
    if (items.length === 0) return
    const doc = store.agregarVenta(items, new Date().toISOString())
    store.notify(
      `${numeroDocumento('venta', doc.numero)} registrada: se descontaron ${items.length} ${
        items.length === 1 ? 'artículo' : 'artículos'
      } del inventario.`,
    )
    setItems([])
    setEmitida(doc)
    impresion.limpiar()
  }

  function filasDe(doc: ComprobanteVenta): FilaHoja[] {
    return doc.items.map((it) => {
      const m = materialPorId(materiales, it.materialId)
      return {
        nombre: m?.nombre ?? it.materialId,
        cantidad: it.cantidad,
        unidad: m?.unidad ?? 'lb',
        precioCentavos: it.precioCentavos,
        subtotalCentavos: totalCentavos(it.cantidad, it.precioCentavos),
      }
    })
  }

  async function descargarPdf(doc: ComprobanteVenta) {
    try {
      await descargarComprobantePdf(doc, materiales)
      store.notify('Se descargó el PDF de la venta.')
    } catch {
      store.notify('No se pudo generar el PDF de la venta.')
    }
  }

  async function descargarExcel(doc: ComprobanteVenta) {
    try {
      await descargarComprobanteExcel(doc, materiales)
      store.notify('Se descargó el Excel de la venta.')
    } catch {
      store.notify('No se pudo generar el Excel de la venta.')
    }
  }

  return (
    <>
      <header className={cx(commonStyles.pageHead)}>
        <div>
          <h1>Ventas</h1>
          <p className={cx(commonStyles.sub)}>
            Cuando sale material de la bodega: se registra la venta y se descuenta del
            inventario. Se cobra en efectivo.
          </p>
        </div>
      </header>

      <section className={cx(commonStyles.card)}>
        <form
          className={cx(styles.formVenta)}
          onSubmit={(e) => {
            e.preventDefault()
            agregarItem()
          }}
        >
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="venta-material">Material</label>
            <select
              id="venta-material"
              className={cx(uiStyles.campo)}
              value={materialId}
              onChange={(e) => setMaterialId(e.target.value)}
            >
              {materiales.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="venta-cantidad">Cantidad ({material.unidad})</label>
            <input
              id="venta-cantidad"
              className={cx(uiStyles.numField)}
              inputMode="numeric"
              placeholder="0"
              value={cantidad === 0 ? '' : String(cantidad)}
              onChange={(e) => setCantidad(parsearEntero(e.target.value))}
            />
          </div>

          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="venta-precio">Precio por {material.unidad} (C$)</label>
            <input
              id="venta-precio"
              className={cx(uiStyles.campo)}
              inputMode="decimal"
              placeholder="0.00"
              value={textoPrecio}
              onChange={(e) => setTextoPrecio(limpiarTextoPrecio(e.target.value))}
            />
          </div>

          <div className={cx(styles.totalVenta)}>
            <span>Subtotal del artículo</span>
            <strong>{monto(subtotal)}</strong>
          </div>

          <Button variant="primario" type="submit" disabled={!puedeAgregar}>
            <Icon name="mas" size={20} /> Agregar artículo
          </Button>
        </form>

        <div className={cx(styles.avisoLinea, excede && styles.error)}>
          {excede
            ? `No hay suficiente en bodega: hay ${cantidadConUnidad(stockDisponible, material.unidad)} de ${material.nombre} disponibles.`
            : `En bodega: ${cantidadConUnidad(stockDisponible, material.unidad)} de ${material.nombre}.`}
        </div>

        {items.length > 0 && (
          <>
            <div className={cx(commonStyles.tablaScroll)}>
              <table className={cx(commonStyles.tablaGenerica)} aria-label="Artículos de la venta">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th className={cx(commonStyles.der)}>Cantidad</th>
                    <th className={cx(commonStyles.der)}>Precio</th>
                    <th className={cx(commonStyles.der)}>Subtotal</th>
                    <th className={cx(commonStyles.der)}>Quitar</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, indice) => {
                    const m = materialPorId(materiales, it.materialId)
                    return (
                      <tr key={`${it.materialId}-${indice}`}>
                        <td>{m?.nombre ?? it.materialId}</td>
                        <td className={cx(commonStyles.der)}>
                          {cantidadConUnidad(it.cantidad, m?.unidad ?? 'lb')}
                        </td>
                        <td className={cx(commonStyles.der)}>{monto(it.precioCentavos)}</td>
                        <td className={cx(commonStyles.der)}>
                          {monto(totalCentavos(it.cantidad, it.precioCentavos))}
                        </td>
                        <td className={cx(commonStyles.der)}>
                          <Button size="sm" onClick={() => quitarItem(indice)}>
                            Quitar
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3} className={cx(commonStyles.der)}>
                      <strong>Total de la venta</strong>
                    </td>
                    <td className={cx(commonStyles.der)}>
                      <strong>{monto(totalVenta)}</strong>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className={cx(styles.pieVenta)}>
              <Button variant="primario" type="button" onClick={registrar}>
                Registrar venta
              </Button>
            </div>
          </>
        )}
      </section>

      {emitida && (
        <section className={cx(commonStyles.card, styles.exitoVenta)} aria-label="Venta emitida">
          <div className={cx(styles.exitoCabecera)}>
            <h2 className={cx(commonStyles.cardTitulo)}>
              Venta {numeroDocumento('venta', emitida.numero)} registrada
            </h2>
            <div className={cx(styles.exitoAcciones)}>
              <Button
                variant="primario"
                disabled={impresion.imprimiendo}
                onClick={() => void impresion.imprimir(emitida, materiales)}
              >
                <Icon name="imprimir" size={20} /> Imprimir
              </Button>
              <Button onClick={() => void descargarPdf(emitida)}>
                <Icon name="descargar" size={20} /> Descargar PDF
              </Button>
              <Button onClick={() => void descargarExcel(emitida)}>
                <Icon name="descargar" size={20} /> Descargar Excel
              </Button>
            </div>
          </div>
          <AvisoImpresion
            estado={impresion.estado}
            onReintentar={() => void impresion.reintentar()}
            onGuardarPdf={() => void descargarPdf(emitida)}
          />
          <HojaFactura
            numero={emitida.numero}
            numeroTexto={`N° ${numeroDocumento('venta', emitida.numero)}`}
            fecha={emitida.fecha}
            proveedorNombre="—"
            filas={filasDe(emitida)}
            totalCentavos={emitida.totalCentavos}
            pagoTexto="efectivo"
          />
        </section>
      )}

      <section className={cx(commonStyles.card)} style={{ marginTop: 20 }}>
        <div style={{ padding: '18px 24px 0' }}>
          <h2 className={cx(commonStyles.cardTitulo)}>Últimas ventas</h2>
        </div>
        <div className={cx(commonStyles.tablaScroll)}>
          <table className={cx(commonStyles.tablaGenerica)}>
            <thead>
              <tr>
                <th>N.º</th>
                <th>Fecha</th>
                <th>Materiales</th>
                <th className={cx(commonStyles.der)}>Total</th>
              </tr>
            </thead>
            <tbody>
              {ventas.map((v) => (
                <tr key={v.id}>
                  <td className={cx(commonStyles.numDoc)}>V-{String(v.numero).padStart(5, '0')}</td>
                  <td>
                    {fechaLarga(v.fecha)} · {horaCorta(v.fecha)}
                  </td>
                  <td>
                    {v.items
                      .map((it) => {
                        const m = materialPorId(materiales, it.materialId)
                        return `${m?.nombre ?? it.materialId} (${it.cantidad} ${m?.unidad ?? 'lb'})`
                      })
                      .join(' · ')}
                  </td>
                  <td className={cx(commonStyles.der)}>{monto(v.totalCentavos)}</td>
                </tr>
              ))}
              {ventas.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <span className={cx(commonStyles.ayuda)}>Todavía no hay ventas registradas.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
