import { useState } from 'react'
import {
  materialPorId,
  movimientosDeMaterial,
  stockDeMaterial,
  type MovimientoInventario,
} from '../lib/calc'
import { entero, fechaHora } from '../lib/format'
import { imprimirInventario } from '../lib/impresion'
import { useStore } from '../state/store'
import { Button, Icon } from '../components/ui'

function tituloMovimiento(mv: MovimientoInventario): string {
  if (mv.clase === 'compra') return `${mv.referencia} · compra a ${mv.contraparte}`
  if (mv.clase === 'venta') return `${mv.referencia} · salida por venta`
  return `${mv.referencia.replace('Factura ', 'Anulación de la factura ')} · ${mv.contraparte}`
}

export function InventarioScreen({ materialInicial }: { materialInicial?: string }) {
  const store = useStore()
  const { materiales, comprobantes } = store.state
  const [materialId, setMaterialId] = useState<string | null>(materialInicial ?? null)

  const material = materialId ? materialPorId(materiales, materialId) : undefined

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Inventario</h1>
          <p className="sub">
            {material
              ? 'Estado de cuenta del material: cada compra y cada venta, con su saldo.'
              : 'Total en bodega de cada material.'}
          </p>
        </div>
        <div className="acciones no-imprimir">
          <Button onClick={() => imprimirInventario()}>
            <Icon name="imprimir" size={20} /> Descargar PDF
          </Button>
          <Button onClick={() => store.notify('Descargado en la demo: imagen del inventario.')}>
            <Icon name="descargar" size={20} /> Descargar imagen
          </Button>
        </div>
      </header>

      {material ? (
        <>
          <div className="no-imprimir" style={{ marginBottom: 14 }}>
            <Button variant="fantasma" onClick={() => setMaterialId(null)}>
              <Icon name="atras" size={20} /> Todos los materiales
            </Button>
          </div>
          <EstadoDeCuenta materialId={material.id} />
        </>
      ) : (
        <section className="card tabla-scroll">
          <table className="tabla-generica">
            <thead>
              <tr>
                <th>Material</th>
                <th className="der">En bodega</th>
                <th className="der">Movimientos</th>
                <th className="der">Estado de cuenta</th>
              </tr>
            </thead>
            <tbody>
              {materiales.map((m) => {
                const stock = stockDeMaterial(comprobantes, m.id, m.unidad)
                const movimientos = movimientosDeMaterial(comprobantes, m.id, m.unidad).length
                return (
                  <tr key={m.id} className="fila-click" onClick={() => setMaterialId(m.id)}>
                    <td>{m.nombre}</td>
                    <td className="der">
                      {stock > 0 ? (
                        <strong>
                          {entero(stock)} {m.unidad}
                        </strong>
                      ) : (
                        <span className="vacio">—</span>
                      )}
                    </td>
                    <td className="der">{movimientos}</td>
                    <td className="der">
                      <Button size="sm" onClick={() => setMaterialId(m.id)}>
                        Ver estado de cuenta
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}

function EstadoDeCuenta({ materialId }: { materialId: string }) {
  const store = useStore()
  const { materiales, comprobantes } = store.state
  const material = materialPorId(materiales, materialId)
  if (!material) return null

  const movimientos = movimientosDeMaterial(comprobantes, materialId, material.unidad)
  const stock = stockDeMaterial(comprobantes, materialId, material.unidad)
  const gramos = movimientos.reduce((acc, mv) => acc + mv.gramos, 0)

  return (
    <>
      <section className="card estado-cabecera">
        <div>
          <span className="etiqueta">Material</span>
          <h2>{material.nombre}</h2>
        </div>
        <div className="stock-grande">
          <strong>
            {entero(stock)} {material.unidad}
          </strong>
          <span>≈ {entero(gramos)} g en el libro</span>
        </div>
      </section>

      <ul className="estado-lista">
        {movimientos.length === 0 && (
          <li className="estado-fila">
            <span className="ayuda">Todavía no hay movimientos de este material.</span>
          </li>
        )}
        {movimientos.map((mv) => {
          const positivo = mv.gramos > 0
          return (
            <li key={mv.id} className="estado-fila">
              <div className="estado-izq">
                <strong>{tituloMovimiento(mv)}</strong>
                <span>{fechaHora(mv.fecha)}</span>
                {mv.motivo && <span className="estado-motivo">Motivo: {mv.motivo}</span>}
              </div>
              <div className="estado-der">
                <strong className={positivo ? 'monto-positivo' : 'monto-negativo'}>
                  {positivo ? '+' : '−'}
                  {entero(Math.abs(mv.cantidad))} {mv.unidad}
                </strong>
                <span>
                  Saldo {entero(mv.saldo)} {mv.unidad}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}
