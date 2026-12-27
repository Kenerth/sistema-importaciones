import { useState } from 'react'
import type { Unidad } from '../data/mock'
import {
  materialPorId,
  movimientosDeMaterial,
  promedioCompraEnRango,
  stockDeMaterial,
  type MovimientoInventario,
} from '@sistema/shared'
import {
  entero,
  fechaHora,
  limpiarTextoPrecio,
  monto,
  parsearEntero,
  parsearPrecio,
} from '@sistema/shared'
import { imprimirInventario } from '../lib/impresion'
import { useStore } from '../state/store'
import { Button, Icon, Modal } from '../components/ui'

function tituloMovimiento(mv: MovimientoInventario): string {
  if (mv.clase === 'compra') return `${mv.referencia} · compra a ${mv.contraparte}`
  if (mv.clase === 'venta') return `${mv.referencia} · salida por venta`
  if (mv.clase === 'inicial') {
    return mv.motivo ? `Inventario inicial · ${mv.motivo}` : 'Inventario inicial'
  }
  const ref = mv.referencia.startsWith('Factura ')
    ? mv.referencia.replace('Factura ', 'la factura ')
    : mv.referencia
  return `Anulación de ${ref} · ${mv.contraparte}`
}

type LapsoPromedio = 'dia' | 'semana' | 'dosSemanas' | 'tresSemanas' | 'mes'

const LAPSOS_PROMEDIO: Array<{ id: LapsoPromedio; etiqueta: string; dias: number }> = [
  { id: 'dia', etiqueta: '1 día', dias: 1 },
  { id: 'semana', etiqueta: '1 semana', dias: 7 },
  { id: 'dosSemanas', etiqueta: '2 semanas', dias: 14 },
  { id: 'tresSemanas', etiqueta: '3 semanas', dias: 21 },
  { id: 'mes', etiqueta: '1 mes', dias: 30 },
]

export function InventarioScreen({ materialInicial }: { materialInicial?: string }) {
  const store = useStore()
  const { materiales, comprobantes, ajustes } = store.state
  const [materialId, setMaterialId] = useState<string | null>(materialInicial ?? null)

  const [lapsoPromedio, setLapsoPromedio] = useState<LapsoPromedio>('mes')

  const [modalMaterial, setModalMaterial] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState('')
  const [unidadNueva, setUnidadNueva] = useState<Unidad>('lb')
  const [precioNuevo, setPrecioNuevo] = useState('')

  const [modalInicial, setModalInicial] = useState(false)
  const [inicialMaterialId, setInicialMaterialId] = useState(materiales[0]?.id ?? '')
  const [inicialCantidad, setInicialCantidad] = useState(0)
  const [inicialNota, setInicialNota] = useState('')

  const material = materialId ? materialPorId(materiales, materialId) : undefined

  function cerrarModalMaterial() {
    setModalMaterial(false)
    setNombreNuevo('')
    setUnidadNueva('lb')
    setPrecioNuevo('')
  }

  function crearMaterial() {
    const nombre = nombreNuevo.trim()
    if (nombre === '') return
    const precioCentavos = parsearPrecio(precioNuevo)
    const creado = store.agregarMaterial(nombre, unidadNueva, precioCentavos)
    store.notify(
      `Material «${creado.nombre}» agregado${precioCentavos > 0 ? ` con precio general ${monto(precioCentavos)}` : ' (sin precio general todavía)'}.`,
    )
    cerrarModalMaterial()
  }

  function cerrarModalInicial() {
    setModalInicial(false)
    setInicialCantidad(0)
    setInicialNota('')
  }

  function registrarInicial() {
    if (inicialCantidad <= 0) return
    const mat = materialPorId(materiales, inicialMaterialId)
    store.registrarInventarioInicial(inicialMaterialId, inicialCantidad, inicialNota)
    store.notify(
      `Inventario inicial: ${inicialCantidad} ${mat?.unidad ?? 'lb'} de ${mat?.nombre ?? ''} agregados a bodega.`,
    )
    cerrarModalInicial()
  }

  const inicialUnidad = materialPorId(materiales, inicialMaterialId)?.unidad ?? 'lb'

  const dias = LAPSOS_PROMEDIO.find((l) => l.id === lapsoPromedio)?.dias ?? 30
  const ahoraMs = Date.now()
  const desdePromedio = new Date(ahoraMs - dias * 24 * 60 * 60 * 1000).toISOString()
  const hastaPromedio = new Date(ahoraMs + 60000).toISOString()

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Inventario</h1>
          <p className="sub">
            {material
              ? 'Estado de cuenta del material: cada compra y cada venta, con su saldo.'
              : 'Total en bodega de cada material, precio promedio y carga inicial.'}
          </p>
        </div>
        <div className="acciones no-imprimir">
          {!material && (
            <>
              <Button variant="primario" onClick={() => setModalMaterial(true)}>
                <Icon name="mas" size={20} /> Agregar material
              </Button>
              <Button onClick={() => setModalInicial(true)}>
                <Icon name="mas" size={20} /> Inventario inicial
              </Button>
            </>
          )}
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
        <>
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
                  const stock = stockDeMaterial(comprobantes, m.id, m.unidad, ajustes)
                  const movimientos = movimientosDeMaterial(
                    comprobantes,
                    m.id,
                    m.unidad,
                    ajustes,
                  ).length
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

          <section className="card bloque" style={{ marginTop: 18 }}>
            <div className="promedio-cabecera">
              <div>
                <h2>Precio promedio de compra</h2>
                <p className="ayuda">
                  Lo que pagó la empresa por libra en el lapso, ponderado por libras. No cuenta
                  la sucursal CrisMetal ni las facturas anuladas.
                </p>
              </div>
              <div className="segmentado segmentado-chico" role="group" aria-label="Lapso del promedio">
                {LAPSOS_PROMEDIO.map((l) => (
                  <button
                    key={l.id}
                    className={l.id === lapsoPromedio ? 'activo' : ''}
                    aria-pressed={l.id === lapsoPromedio}
                    onClick={() => setLapsoPromedio(l.id)}
                  >
                    {l.etiqueta}
                  </button>
                ))}
              </div>
            </div>
            <div className="tabla-scroll">
              <table className="tabla-generica">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th className="der">Precio promedio</th>
                    <th className="der">Libras compradas</th>
                    <th className="der">Invertido</th>
                  </tr>
                </thead>
                <tbody>
                  {materiales.map((m) => {
                    const p = promedioCompraEnRango(
                      comprobantes,
                      m.id,
                      m.unidad,
                      desdePromedio,
                      hastaPromedio,
                    )
                    return (
                      <tr key={m.id}>
                        <td>{m.nombre}</td>
                        <td className="der">
                          {p.precioCentavos === null ? (
                            <span className="vacio">—</span>
                          ) : (
                            <strong>{monto(p.precioCentavos)}</strong>
                          )}
                        </td>
                        <td className="der">
                          {p.cantidad > 0 ? (
                            `${entero(p.cantidad)} ${m.unidad}`
                          ) : (
                            <span className="vacio">—</span>
                          )}
                        </td>
                        <td className="der">
                          {p.invertidoCentavos > 0 ? (
                            monto(p.invertidoCentavos)
                          ) : (
                            <span className="vacio">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {modalMaterial && (
        <Modal
          title="Agregar material"
          onClose={cerrarModalMaterial}
          footer={
            <>
              <Button onClick={cerrarModalMaterial}>Cancelar</Button>
              <Button
                variant="primario"
                disabled={nombreNuevo.trim() === ''}
                onClick={crearMaterial}
              >
                Agregar material
              </Button>
            </>
          }
        >
          <div className="form-fila">
            <label htmlFor="nuevo-material-nombre">Nombre del material</label>
            <input
              id="nuevo-material-nombre"
              className="campo"
              autoFocus
              value={nombreNuevo}
              placeholder="Ej.: Acero al carbón"
              onChange={(e) => setNombreNuevo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nombreNuevo.trim() !== '') crearMaterial()
              }}
            />
          </div>
          <div className="form-fila">
            <label htmlFor="nuevo-material-unidad">Unidad</label>
            <select
              id="nuevo-material-unidad"
              className="campo"
              value={unidadNueva}
              onChange={(e) => setUnidadNueva(e.target.value === 'kg' ? 'kg' : 'lb')}
            >
              <option value="lb">Libras (lb)</option>
              <option value="kg">Kilos (kg)</option>
            </select>
          </div>
          <div className="form-fila">
            <label htmlFor="nuevo-material-precio">Precio general (C$, opcional)</label>
            <input
              id="nuevo-material-precio"
              className="campo"
              inputMode="decimal"
              placeholder="0.00"
              value={precioNuevo}
              onChange={(e) => setPrecioNuevo(limpiarTextoPrecio(e.target.value))}
            />
          </div>
          <p className="ayuda">
            El precio general es lo que se le paga al cliente común; después se puede cambiar
            por cliente. La sucursal no hereda este precio: tiene el suyo.
          </p>
        </Modal>
      )}

      {modalInicial && (
        <Modal
          title="Inventario inicial"
          onClose={cerrarModalInicial}
          footer={
            <>
              <Button onClick={cerrarModalInicial}>Cancelar</Button>
              <Button
                variant="primario"
                disabled={inicialCantidad <= 0}
                onClick={registrarInicial}
              >
                Agregar al inventario
              </Button>
            </>
          }
        >
          <p>
            Para el material que ya está en bodega y no entra como compra. Queda como movimiento
            «Inventario inicial» en el estado de cuenta, no suma en el precio promedio.
          </p>
          <div className="form-fila">
            <label htmlFor="inicial-material">Material</label>
            <select
              id="inicial-material"
              className="campo"
              value={inicialMaterialId}
              onChange={(e) => setInicialMaterialId(e.target.value)}
            >
              {materiales.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="form-fila">
            <label htmlFor="inicial-cantidad">Cantidad en bodega ({inicialUnidad})</label>
            <input
              id="inicial-cantidad"
              className="campo"
              inputMode="numeric"
              placeholder="0"
              value={inicialCantidad === 0 ? '' : String(inicialCantidad)}
              onChange={(e) => setInicialCantidad(parsearEntero(e.target.value))}
            />
          </div>
          <div className="form-fila">
            <label htmlFor="inicial-nota">Nota (opcional)</label>
            <input
              id="inicial-nota"
              className="campo"
              value={inicialNota}
              placeholder="Ej.: conteo del 1 de diciembre"
              onChange={(e) => setInicialNota(e.target.value)}
            />
          </div>
        </Modal>
      )}
    </>
  )
}

function EstadoDeCuenta({ materialId }: { materialId: string }) {
  const store = useStore()
  const { materiales, comprobantes, ajustes } = store.state
  const material = materialPorId(materiales, materialId)
  if (!material) return null

  const movimientos = movimientosDeMaterial(comprobantes, materialId, material.unidad, ajustes)
  const stock = stockDeMaterial(comprobantes, materialId, material.unidad, ajustes)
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
                {mv.motivo && mv.clase !== 'inicial' && (
                  <span className="estado-motivo">Motivo: {mv.motivo}</span>
                )}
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
