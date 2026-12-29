import styles from './InventarioScreen.module.css'
import uiStyles from '@/components/common/ui.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import type { Unidad } from '@/data/mock'
import {
  materialPorId,
  movimientosDeMaterial,
  promedioCompraEnRango,
  stockDeMaterial,
  type MovimientoInventario,
} from '@sistema/shared'
import {
  cantidad,
  entero,
  fechaHora,
  limpiarTextoPrecio,
  monto,
  parsearEntero,
  parsearPrecio,
} from '@sistema/shared'
import { imprimirInventario } from '@/lib/impresion'
import { useStore } from '@/context/store'
import { Button, Icon, Modal } from '@/components/common/ui'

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

export function InventarioScreen({
  materialInicial,
  accionInicial,
  onAccionConsumida,
}: {
  materialInicial?: string
  accionInicial?: { tipo: string; nonce: number } | null
  onAccionConsumida?: () => void
}) {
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

  useEffect(() => {
    if (!accionInicial) return
    if (accionInicial.tipo === 'nuevo-material') setModalMaterial(true)
    if (accionInicial.tipo === 'inventario-inicial') setModalInicial(true)
    onAccionConsumida?.()
  }, [accionInicial, onAccionConsumida])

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
      <header className={cx(commonStyles.pageHead)}>
        <div>
          <h1>Inventario</h1>
          <p className={cx(commonStyles.sub)}>
            {material
              ? 'Estado de cuenta del material: cada compra y cada venta, con su saldo.'
              : 'Total en bodega de cada material, precio promedio y carga inicial.'}
          </p>
        </div>
        <div className={cx(commonStyles.acciones, commonStyles.noImprimir)}>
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
          <div className={cx(commonStyles.noImprimir)} style={{ marginBottom: 14 }}>
            <Button variant="fantasma" onClick={() => setMaterialId(null)}>
              <Icon name="atras" size={20} /> Todos los materiales
            </Button>
          </div>
          <EstadoDeCuenta materialId={material.id} />
        </>
      ) : (
        <>
          <section className={cx(commonStyles.card, commonStyles.tablaScroll)}>
            <table className={cx(commonStyles.tablaGenerica)}>
              <thead>
                <tr>
                  <th>Material</th>
                  <th className={cx(commonStyles.der)}>En bodega</th>
                  <th className={cx(commonStyles.der)}>Movimientos</th>
                  <th className={cx(commonStyles.der)}>Estado de cuenta</th>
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
                    <tr key={m.id} className={cx(commonStyles.filaClick)} onClick={() => setMaterialId(m.id)}>
                      <td>{m.nombre}</td>
                      <td className={cx(commonStyles.der)}>
                        {stock > 0 ? (
                          <strong>
                            {cantidad(stock)} {m.unidad}
                          </strong>
                        ) : (
                          <span className={cx(commonStyles.vacio)}>—</span>
                        )}
                      </td>
                      <td className={cx(commonStyles.der)}>{movimientos}</td>
                      <td className={cx(commonStyles.der)}>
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

          <section className={cx(commonStyles.card, commonStyles.bloque)} style={{ marginTop: 18 }}>
            <div className={cx(styles.promedioCabecera)}>
              <div>
                <h2>Precio promedio de compra</h2>
                <p className={cx(commonStyles.ayuda)}>
                  Lo que pagó la empresa por libra en el lapso, ponderado por libras. No cuenta
                  la sucursal CrisMetal ni las facturas anuladas.
                </p>
              </div>
              <div className={cx(commonStyles.segmentado, commonStyles.segmentadoChico)} role="group" aria-label="Lapso del promedio">
                {LAPSOS_PROMEDIO.map((l) => (
                  <button
                    key={l.id}
                    className={cx(l.id === lapsoPromedio && commonStyles.activo)}
                    aria-pressed={l.id === lapsoPromedio}
                    onClick={() => setLapsoPromedio(l.id)}
                  >
                    {l.etiqueta}
                  </button>
                ))}
              </div>
            </div>
            <div className={cx(commonStyles.tablaScroll)}>
              <table className={cx(commonStyles.tablaGenerica)}>
                <thead>
                  <tr>
                    <th>Material</th>
                    <th className={cx(commonStyles.der)}>Precio promedio</th>
                    <th className={cx(commonStyles.der)}>Libras compradas</th>
                    <th className={cx(commonStyles.der)}>Invertido</th>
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
                        <td className={cx(commonStyles.der)}>
                          {p.precioCentavos === null ? (
                            <span className={cx(commonStyles.vacio)}>—</span>
                          ) : (
                            <strong>{monto(p.precioCentavos)}</strong>
                          )}
                        </td>
                        <td className={cx(commonStyles.der)}>
                          {p.cantidad > 0 ? (
                            `${cantidad(p.cantidad)} ${m.unidad}`
                          ) : (
                            <span className={cx(commonStyles.vacio)}>—</span>
                          )}
                        </td>
                        <td className={cx(commonStyles.der)}>
                          {p.invertidoCentavos > 0 ? (
                            monto(p.invertidoCentavos)
                          ) : (
                            <span className={cx(commonStyles.vacio)}>—</span>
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
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="nuevo-material-nombre">Nombre del material</label>
            <input
              id="nuevo-material-nombre"
              className={cx(uiStyles.campo)}
              autoFocus
              value={nombreNuevo}
              placeholder="Ej.: Acero al carbón"
              onChange={(e) => setNombreNuevo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nombreNuevo.trim() !== '') crearMaterial()
              }}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="nuevo-material-unidad">Unidad</label>
            <select
              id="nuevo-material-unidad"
              className={cx(uiStyles.campo)}
              value={unidadNueva}
              onChange={(e) => setUnidadNueva(e.target.value === 'kg' ? 'kg' : 'lb')}
            >
              <option value="lb">Libras (lb)</option>
              <option value="kg">Kilos (kg)</option>
            </select>
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="nuevo-material-precio">Precio general (C$, opcional)</label>
            <input
              id="nuevo-material-precio"
              className={cx(uiStyles.campo)}
              inputMode="decimal"
              placeholder="0.00"
              value={precioNuevo}
              onChange={(e) => setPrecioNuevo(limpiarTextoPrecio(e.target.value))}
            />
          </div>
          <p className={cx(commonStyles.ayuda)}>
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
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="inicial-material">Material</label>
            <select
              id="inicial-material"
              className={cx(uiStyles.campo)}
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
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="inicial-cantidad">Cantidad en bodega ({inicialUnidad})</label>
            <input
              id="inicial-cantidad"
              className={cx(uiStyles.campo)}
              inputMode="numeric"
              placeholder="0"
              value={inicialCantidad === 0 ? '' : String(inicialCantidad)}
              onChange={(e) => setInicialCantidad(parsearEntero(e.target.value))}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="inicial-nota">Nota (opcional)</label>
            <input
              id="inicial-nota"
              className={cx(uiStyles.campo)}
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
      <section className={cx(commonStyles.card, commonStyles.estadoCabecera)}>
        <div>
          <span className={cx(commonStyles.etiqueta)}>Material</span>
          <h2>{material.nombre}</h2>
        </div>
        <div className={cx(commonStyles.stockGrande)}>
          <strong>
            {cantidad(stock)} {material.unidad}
          </strong>
          <span>≈ {entero(gramos)} g en el libro</span>
        </div>
      </section>

      <ul className={cx(commonStyles.estadoLista)}>
        {movimientos.length === 0 && (
          <li className={cx(commonStyles.estadoFila)}>
            <span className={cx(commonStyles.ayuda)}>Todavía no hay movimientos de este material.</span>
          </li>
        )}
        {movimientos.map((mv) => {
          const positivo = mv.gramos > 0
          return (
            <li key={mv.id} className={cx(commonStyles.estadoFila)}>
              <div className={cx(commonStyles.estadoIzq)}>
                <strong>{tituloMovimiento(mv)}</strong>
                <span>{fechaHora(mv.fecha)}</span>
                {mv.motivo && mv.clase !== 'inicial' && (
                  <span className={cx(styles.estadoMotivo)}>Motivo: {mv.motivo}</span>
                )}
              </div>
              <div className={cx(commonStyles.estadoDer)}>
                <strong className={positivo ? commonStyles.montoPositivo : commonStyles.montoNegativo}>
                  {positivo ? '+' : '−'}
                  {cantidad(Math.abs(mv.cantidad))} {mv.unidad}
                </strong>
                <span>
                  Saldo {cantidad(mv.saldo)} {mv.unidad}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}
