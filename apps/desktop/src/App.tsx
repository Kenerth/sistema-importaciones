import { useEffect, useState } from 'react'
import type { ComprobanteCompra } from './data/mock'
import {
  cargarDraft,
  crearDraft,
  guardarDraft,
  type CompraDraft,
} from './state/draft'
import { useStore } from './state/store'
import { CompraScreen } from './screens/CompraScreen'
import { VistaPreviaScreen } from './screens/VistaPreviaScreen'
import { FacturasScreen } from './screens/FacturasScreen'
import { ClientesScreen } from './screens/ClientesScreen'
import { InventarioScreen } from './screens/InventarioScreen'
import { VentasScreen } from './screens/VentasScreen'
import { ReportesScreen } from './screens/ReportesScreen'
import { Icon, type IconName } from './components/ui'

type Pantalla = 'compra' | 'vista' | 'facturas' | 'clientes' | 'inventario' | 'ventas' | 'reportes'

interface Ruta {
  pantalla: Pantalla
  buscar?: string
  materialId?: string
}

const NAV: Array<{ id: Pantalla; etiqueta: string; icono: IconName }> = [
  { id: 'compra', etiqueta: 'Compra', icono: 'compra' },
  { id: 'facturas', etiqueta: 'Facturas', icono: 'facturas' },
  { id: 'clientes', etiqueta: 'Clientes', icono: 'clientes' },
  { id: 'inventario', etiqueta: 'Inventario', icono: 'inventario' },
  { id: 'ventas', etiqueta: 'Ventas', icono: 'ventas' },
  { id: 'reportes', etiqueta: 'Reportes', icono: 'reportes' },
]

function parsearHash(): Ruta {
  const hash = window.location.hash.replace(/^#\/?/, '')
  const [pantalla, arg] = hash.split('/')
  if (pantalla === 'facturas') return { pantalla: 'facturas', buscar: arg || undefined }
  if (pantalla === 'clientes') return { pantalla: 'clientes' }
  if (pantalla === 'inventario') return { pantalla: 'inventario', materialId: arg || undefined }
  if (pantalla === 'ventas') return { pantalla: 'ventas' }
  if (pantalla === 'reportes') return { pantalla: 'reportes' }
  return { pantalla: 'compra' }
}

export default function App() {
  const store = useStore()
  const [ruta, setRuta] = useState<Ruta>(() => parsearHash())
  const [emitida, setEmitida] = useState<ComprobanteCompra | null>(null)
  const [draft, setDraft] = useState<CompraDraft>(() => {
    const guardado = cargarDraft()
    if (guardado) return guardado
    return crearDraft('general', store.state.materiales, store.state.precios)
  })

  useEffect(() => {
    guardarDraft(draft)
  }, [draft])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [ruta.pantalla])

  function irACompraLimpia() {
    setEmitida(null)
    setDraft(crearDraft('general', store.state.materiales, store.state.precios))
    setRuta({ pantalla: 'compra' })
  }

  function irAVistaPrevia() {
    setEmitida(null)
    setRuta({ pantalla: 'vista' })
  }

  const activa: Pantalla = ruta.pantalla === 'vista' ? 'compra' : ruta.pantalla

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-marca">
          <span className="sidebar-logo">
            <Icon name="reciclar" size={26} />
          </span>
          <span className="sidebar-texto">
            Empresa Recicladora de Metales
            <span>Materiales no ferrosos</span>
          </span>
        </div>
        <nav className="sidebar-nav" aria-label="Secciones">
          {NAV.map((item) => (
            <button
              key={item.id}
              className={`nav-item${activa === item.id ? ' activo' : ''}`}
              aria-current={activa === item.id ? 'page' : undefined}
              onClick={() => {
                setEmitida(null)
                setRuta({ pantalla: item.id })
              }}
            >
              <Icon name={item.icono} />
              {item.etiqueta}
            </button>
          ))}
        </nav>
      </aside>

      <main className="content">
        {ruta.pantalla === 'compra' && (
          <CompraScreen draft={draft} onDraft={setDraft} onVistaPrevia={irAVistaPrevia} />
        )}

        {ruta.pantalla === 'vista' && (
          <VistaPreviaScreen
            draft={draft}
            emitida={emitida}
            onVolver={() => setRuta({ pantalla: 'compra' })}
            onEmitida={setEmitida}
            onNuevaCompra={irACompraLimpia}
            onVerFactura={(doc) =>
              setRuta({ pantalla: 'facturas', buscar: String(doc.numero) })
            }
          />
        )}

        {ruta.pantalla === 'facturas' && (
          <FacturasScreen
            buscarInicial={ruta.buscar}
            onCorregir={(nuevoDraft) => {
              setDraft(nuevoDraft)
              setRuta({ pantalla: 'compra' })
            }}
          />
        )}

        {ruta.pantalla === 'clientes' && <ClientesScreen />}

        {ruta.pantalla === 'inventario' && (
          <InventarioScreen materialInicial={ruta.materialId} />
        )}

        {ruta.pantalla === 'ventas' && <VentasScreen />}

        {ruta.pantalla === 'reportes' && <ReportesScreen />}
      </main>

      {store.toast && (
        <div className="toast" role="status" aria-live="polite">
          {store.toast}
        </div>
      )}
    </div>
  )
}
