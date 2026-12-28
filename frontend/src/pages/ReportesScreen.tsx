import styles from './ReportesScreen.module.css'
import uiStyles from '@/components/common/ui.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { useState } from 'react'
import type { Comprobante } from '@/data/mock'
import { useStore } from '@/context/store'
import {
  SUCURSAL_ID,
  cantidadDeCompraItem,
  gramosCompradosEnRango,
  invertidoEnRango,
  precioEfectivo,
  redondearUnidad,
  stockDeMaterial,
  totalCentavos,
  ventasEnRango,
} from '@sistema/shared'
import { entero, monto } from '@sistema/shared'
import { Icon } from '@/components/common/ui'

type Lapso = 'dia' | 'semana' | 'dosSemanas' | 'tresSemanas' | 'mes'

const LAPSOS: Array<{ id: Lapso; etiqueta: string; dias: number }> = [
  { id: 'dia', etiqueta: '1 día', dias: 1 },
  { id: 'semana', etiqueta: '1 semana', dias: 7 },
  { id: 'dosSemanas', etiqueta: '2 semanas', dias: 14 },
  { id: 'tresSemanas', etiqueta: '3 semanas', dias: 21 },
  { id: 'mes', etiqueta: '1 mes', dias: 30 },
]

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

const DIA_MS = 24 * 60 * 60 * 1000

function claveMes(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`
}

function etiquetaMes(clave: string): string {
  const [anio, mes] = clave.split('-')
  return `${MESES[Number(mes) - 1]} ${anio}`
}

/** Todos los meses con datos, del más nuevo al más viejo. */
function mesesDisponibles(comprobantes: Comprobante[]): string[] {
  if (comprobantes.length === 0) return []
  const marcas = comprobantes.map((c) => new Date(c.fecha).getTime())
  const masViejo = new Date(Math.min(...marcas))
  const hoy = new Date()
  const lista: string[] = []
  const cursor = new Date(hoy.getFullYear(), hoy.getMonth(), 1)
  const fin = new Date(masViejo.getFullYear(), masViejo.getMonth(), 1)
  while (cursor.getTime() >= fin.getTime()) {
    lista.push(claveMes(cursor))
    cursor.setMonth(cursor.getMonth() - 1)
  }
  return lista
}

export function ReportesScreen() {
  const store = useStore()
  const { materiales, proveedores, precios, comprobantes, ajustes } = store.state
  const [lapso, setLapso] = useState<Lapso>('semana')
  const [mes, setMes] = useState('')
  const [filtroMaterial, setFiltroMaterial] = useState('')

  const clientes = proveedores.filter((p) => !p.esSucursal)
  const meses = mesesDisponibles(comprobantes)

  let desde: string
  let hasta: string
  let descripcionLapso: string
  if (mes !== '') {
    const [anioStr, mesStr] = mes.split('-')
    const anio = Number(anioStr)
    const mesNum = Number(mesStr)
    desde = new Date(anio, mesNum - 1, 1).toISOString()
    hasta = new Date(anio, mesNum, 1).toISOString()
    descripcionLapso = `Mes de ${etiquetaMes(mes)}`
  } else {
    const elegido = LAPSOS.find((l) => l.id === lapso) ?? LAPSOS[1]
    const ahora = Date.now()
    desde = new Date(ahora - elegido.dias * DIA_MS).toISOString()
    hasta = new Date(ahora + 60000).toISOString()
    descripcionLapso = `Últimos ${elegido.etiqueta}`
  }

  const invertido = invertidoEnRango(comprobantes, desde, hasta)
  const vendido = ventasEnRango(comprobantes, desde, hasta)

  const porMaterial = materiales.map((m) => {
    const gramos = gramosCompradosEnRango(comprobantes, m.id, m.unidad, desde, hasta)
    const libras = redondearUnidad(gramos, m.unidad)
    let invertidoMaterial = 0
    for (const c of comprobantes) {
      if (c.tipo !== 'compra' || c.estado !== 'vigente') continue
      if (c.fecha < desde || c.fecha >= hasta) continue
      for (const it of c.items) {
        if (it.materialId !== m.id) continue
        invertidoMaterial += totalCentavos(cantidadDeCompraItem(it), it.precioCentavos)
      }
    }
    return { material: m, libras, invertido: invertidoMaterial }
  })
  const compradosEnLapso = porMaterial.filter((x) => x.libras > 0 || x.invertido > 0)
  const totalLibras = porMaterial.reduce((acc, x) => acc + x.libras, 0)
  const facturasDelLapso = comprobantes.filter(
    (c) => c.tipo === 'compra' && c.estado === 'vigente' && c.fecha >= desde && c.fecha < hasta,
  ).length

  const rankingMapa = new Map<string, { nombre: string; total: number; facturas: number }>()
  for (const c of comprobantes) {
    if (c.tipo !== 'compra' || c.estado !== 'vigente') continue
    if (c.fecha < desde || c.fecha >= hasta) continue
    const actual = rankingMapa.get(c.proveedorId) ?? {
      nombre: c.proveedorNombre,
      total: 0,
      facturas: 0,
    }
    actual.total += c.totalCentavos
    actual.facturas += 1
    rankingMapa.set(c.proveedorId, actual)
  }
  const ranking = [...rankingMapa.values()].sort((a, b) => b.total - a.total)

  const filasMatriz =
    filtroMaterial === '' ? materiales : materiales.filter((m) => m.id === filtroMaterial)

  return (
    <>
      <header className={cx(commonStyles.pageHead)}>
        <div>
          <h1>Reportes</h1>
          <p className={cx(commonStyles.sub)}>
            Cuánto se compró, cuánto se invirtió y quién tiene el mejor precio.
          </p>
        </div>
      </header>

      <div className={cx(styles.filtrosReporte)}>
        <div className={cx(commonStyles.segmentado)} role="group" aria-label="Lapso del reporte">
          {LAPSOS.map((l) => (
            <button
              key={l.id}
              className={cx(mes === '' && l.id === lapso && commonStyles.activo)}
              aria-pressed={mes === '' && l.id === lapso}
              onClick={() => {
                setMes('')
                setLapso(l.id)
              }}
            >
              {l.etiqueta}
            </button>
          ))}
        </div>
        <div className={cx(uiStyles.formFila, styles.selectorMes)}>
          <label htmlFor="reporte-mes">O por mes</label>
          <select
            id="reporte-mes"
            className={cx(uiStyles.campo)}
            value={mes}
            onChange={(e) => setMes(e.target.value)}
          >
            <option value="">— elegir un mes —</option>
            {meses.map((m) => (
              <option key={m} value={m}>
                {etiquetaMes(m)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className={cx(commonStyles.ayuda, styles.lapsoActual)}>{descripcionLapso}</p>

      <div className={cx(styles.kpis)}>
        <div className={cx(commonStyles.card, styles.kpi)}>
          <span className={cx(styles.kpiLabel)}>Dinero invertido</span>
          <span className={cx(styles.kpiValor)}>{monto(invertido)}</span>
        </div>
        <div className={cx(commonStyles.card, styles.kpi)}>
          <span className={cx(styles.kpiLabel)}>Materiales comprados</span>
          <span className={cx(styles.kpiValor)}>{entero(totalLibras)} lb</span>
        </div>
        <div className={cx(commonStyles.card, styles.kpi)}>
          <span className={cx(styles.kpiLabel)}>Ventas</span>
          <span className={cx(styles.kpiValor)}>{monto(vendido)}</span>
        </div>
        <div className={cx(commonStyles.card, styles.kpi)}>
          <span className={cx(styles.kpiLabel)}>Facturas del lapso</span>
          <span className={cx(styles.kpiValor)}>{facturasDelLapso}</span>
        </div>
      </div>

      <div className={cx(styles.rejillaReportes)}>
        <section className={cx(commonStyles.card, commonStyles.bloque)}>
          <h2>Material comprado en el lapso</h2>
          <div className={cx(commonStyles.tablaScroll)}>
            <table className={cx(commonStyles.tablaGenerica)}>
              <thead>
                <tr>
                  <th>Material</th>
                  <th className={cx(commonStyles.der)}>Libras</th>
                  <th className={cx(commonStyles.der)}>Invertido</th>
                </tr>
              </thead>
              <tbody>
                {compradosEnLapso.map((x) => (
                  <tr key={x.material.id}>
                    <td>{x.material.nombre}</td>
                    <td className={cx(commonStyles.der)}>
                      {entero(x.libras)} {x.material.unidad}
                    </td>
                    <td className={cx(commonStyles.der)}>{monto(x.invertido)}</td>
                  </tr>
                ))}
                {compradosEnLapso.length === 0 && (
                  <tr>
                    <td colSpan={3}>
                      <span className={cx(commonStyles.ayuda)}>No hubo compras en este lapso.</span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className={cx(commonStyles.card, commonStyles.bloque)}>
          <h2>Inventario actual</h2>
          <div className={cx(commonStyles.tablaScroll)}>
            <table className={cx(commonStyles.tablaGenerica)}>
              <thead>
                <tr>
                  <th>Material</th>
                  <th className={cx(commonStyles.der)}>En bodega</th>
                </tr>
              </thead>
              <tbody>
                {materiales.map((m) => {
                  const stock = stockDeMaterial(comprobantes, m.id, m.unidad, ajustes)
                  return (
                    <tr key={m.id}>
                      <td>{m.nombre}</td>
                      <td className={cx(commonStyles.der)}>
                        {stock > 0 ? (
                          `${entero(stock)} ${m.unidad}`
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
      </div>

      <section className={cx(commonStyles.card, commonStyles.bloque)} style={{ marginBottom: 18 }}>
        <h2>Proveedores que más nos vendieron</h2>
        {ranking.length === 0 ? (
          <p className={cx(commonStyles.ayuda)}>No hubo compras en este lapso.</p>
        ) : (
          <ol className={cx(styles.ranking)}>
            {ranking.map((r, i) => (
              <li key={r.nombre}>
                <span className={cx(styles.rankPuesto)}>{i + 1}</span>
                <span className={cx(styles.rankNombre)}>{r.nombre}</span>
                <span className={cx(styles.rankDetalle)}>
                  {r.facturas} {r.facturas === 1 ? 'factura' : 'facturas'}
                </span>
                <span className={cx(styles.rankTotal)}>{monto(r.total)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className={cx(commonStyles.card, commonStyles.bloque)} style={{ marginBottom: 18 }}>
        <h2>Precios por proveedor</h2>
        <div className={cx(uiStyles.formFila, styles.filtroMatriz)}>
          <label htmlFor="filtro-material">Filtrar por material</label>
          <select
            id="filtro-material"
            className={cx(uiStyles.campo)}
            value={filtroMaterial}
            onChange={(e) => setFiltroMaterial(e.target.value)}
          >
            <option value="">Todos los materiales</option>
            {materiales.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className={cx(styles.matrizScroll)}>
          <table className={cx(styles.matriz)}>
            <thead>
              <tr>
                <th>Material</th>
                {clientes.map((p) => (
                  <th key={p.id}>{p.nombre}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filasMatriz.map((m) => {
                const valores = clientes.map((p) => ({
                  proveedor: p,
                  valor: precioEfectivo(precios, p.id, m.id),
                }))
                const mejor = Math.max(...valores.map((v) => v.valor ?? -1))
                const cuantosMejor = valores.filter((v) => v.valor !== null && v.valor === mejor).length
                return (
                  <tr key={m.id}>
                    <td>{m.nombre}</td>
                    {valores.map(({ proveedor, valor }) => {
                      const esMejor = cuantosMejor === 1 && valor !== null && mejor > 0 && valor === mejor
                      return (
                        <td key={proveedor.id} className={cx(esMejor && styles.celdaMejor)}>
                          {valor === null ? '—' : monto(valor)}
                          {esMejor && (
                            <>
                              {' '}
                              <Icon name="estrella" size={14} />
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className={cx(styles.matrizPie)}>
          La estrella marca el precio más alto de cada material: el proveedor que mejor paga.
          La sucursal CrisMetal no entra en esta matriz.
        </p>
      </section>

      <section className={cx(commonStyles.card, commonStyles.bloque)} style={{ marginBottom: 18 }}>
        <h2>Precios de la sucursal (CrisMetal · Tipitapa)</h2>
        <p className={cx(commonStyles.ayuda)}>
          Aparte de los clientes: la sucursal tiene siempre sus propios precios, por eso no
          compite en la matriz de arriba.
        </p>
        <div className={cx(commonStyles.tablaScroll)}>
          <table className={cx(commonStyles.tablaGenerica)}>
            <thead>
              <tr>
                <th>Material</th>
                <th className={cx(commonStyles.der)}>Precio de la sucursal</th>
                <th className={cx(commonStyles.der)}>Mejor precio de cliente</th>
              </tr>
            </thead>
            <tbody>
              {materiales.map((m) => {
                const precioSucursal = precioEfectivo(precios, SUCURSAL_ID, m.id)
                const mejorCliente = Math.max(
                  ...clientes.map((p) => precioEfectivo(precios, p.id, m.id) ?? -1),
                )
                return (
                  <tr key={m.id}>
                    <td>{m.nombre}</td>
                    <td className={cx(commonStyles.der)}>
                      {precioSucursal === null ? (
                        <span className={cx(commonStyles.vacio)}>—</span>
                      ) : (
                        <strong>{monto(precioSucursal)}</strong>
                      )}
                    </td>
                    <td className={cx(commonStyles.der)}>
                      {mejorCliente > 0 ? monto(mejorCliente) : <span className={cx(commonStyles.vacio)}>—</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
