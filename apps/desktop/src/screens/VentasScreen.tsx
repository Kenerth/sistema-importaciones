import { useState } from 'react'
import type { ComprobanteVenta } from '../data/mock'
import { useStore } from '../state/store'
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
import { Button } from '../components/ui'

export function VentasScreen() {
  const store = useStore()
  const { materiales, comprobantes, ajustes } = store.state
  const [materialId, setMaterialId] = useState(materiales[0].id)
  const [cantidad, setCantidad] = useState(0)
  const [textoPrecio, setTextoPrecio] = useState('')

  const material = materialPorId(materiales, materialId) ?? materiales[0]
  const stock = stockDeMaterial(comprobantes, materialId, material.unidad, ajustes)
  const precioCentavos = parsearPrecio(textoPrecio)
  const total = totalCentavos(cantidad, precioCentavos)
  const excede = cantidad > stock
  const puede = cantidad > 0 && precioCentavos > 0 && !excede

  const ventas = comprobantes
    .filter((c): c is ComprobanteVenta => c.tipo === 'venta')
    .sort((a, b) => b.fecha.localeCompare(a.fecha))

  function registrar() {
    if (!puede) return
    const doc = store.agregarVenta([{ materialId, cantidad, precioCentavos }], new Date().toISOString())
    store.notify(
      `${numeroDocumento('venta', doc.numero)} registrada: se descontaron ${cantidad} ${material.unidad} de ${material.nombre} del inventario.`,
    )
    setCantidad(0)
    setTextoPrecio('')
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Ventas</h1>
          <p className="sub">
            Cuando sale material de la bodega: se registra la venta y se descuenta del
            inventario. Se cobra en efectivo.
          </p>
        </div>
      </header>

      <section className="card">
        <form
          className="form-venta"
          onSubmit={(e) => {
            e.preventDefault()
            registrar()
          }}
        >
          <div className="form-fila">
            <label htmlFor="venta-material">Material</label>
            <select
              id="venta-material"
              className="campo"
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

          <div className="form-fila">
            <label htmlFor="venta-cantidad">Cantidad ({material.unidad})</label>
            <input
              id="venta-cantidad"
              className="num-field"
              inputMode="numeric"
              placeholder="0"
              value={cantidad === 0 ? '' : String(cantidad)}
              onChange={(e) => setCantidad(parsearEntero(e.target.value))}
            />
          </div>

          <div className="form-fila">
            <label htmlFor="venta-precio">Precio por {material.unidad} (C$)</label>
            <input
              id="venta-precio"
              className="campo"
              inputMode="decimal"
              placeholder="0.00"
              value={textoPrecio}
              onChange={(e) => setTextoPrecio(limpiarTextoPrecio(e.target.value))}
            />
          </div>

          <div className="total-venta">
            <span>Total de la venta</span>
            <strong>{monto(total)}</strong>
          </div>

          <Button variant="primario" type="submit" disabled={!puede}>
            Registrar venta
          </Button>
        </form>

        <div className={`aviso-linea${excede ? ' error' : ''}`}>
          {excede
            ? `No hay suficiente en bodega: hay ${cantidadConUnidad(stock, material.unidad)} de ${material.nombre}.`
            : `En bodega: ${cantidadConUnidad(stock, material.unidad)} de ${material.nombre}.`}
        </div>
      </section>

      <section className="card" style={{ marginTop: 20 }}>
        <div style={{ padding: '18px 24px 0' }}>
          <h2 className="card-titulo">Últimas ventas</h2>
        </div>
        <div className="tabla-scroll">
          <table className="tabla-generica">
            <thead>
              <tr>
                <th>N.º</th>
                <th>Fecha</th>
                <th>Materiales</th>
                <th className="der">Total</th>
              </tr>
            </thead>
            <tbody>
              {ventas.map((v) => (
                <tr key={v.id}>
                  <td className="num-doc">V-{String(v.numero).padStart(5, '0')}</td>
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
                  <td className="der">{monto(v.totalCentavos)}</td>
                </tr>
              ))}
              {ventas.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <span className="ayuda">Todavía no hay ventas registradas.</span>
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
