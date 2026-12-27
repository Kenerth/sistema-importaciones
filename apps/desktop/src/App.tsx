import { useEffect, useState } from 'react'
import { hayPesadas, type CompraDraft } from './state/draft'
import { cargarPestanas, guardarPestanas, nuevaPestana, type Pestana } from './state/tabs'
import { useStore } from './state/store'
import { ComprasScreen } from './screens/ComprasScreen'
import { FacturasScreen } from './screens/FacturasScreen'
import { ClientesScreen } from './screens/ClientesScreen'
import { InventarioScreen } from './screens/InventarioScreen'
import { VentasScreen } from './screens/VentasScreen'
import { ReportesScreen } from './screens/ReportesScreen'
import { CrisMetalScreen } from './screens/CrisMetalScreen'
import { Icon, type IconName } from './components/ui'

type Pantalla = 'compra' | 'facturas' | 'clientes' | 'inventario' | 'ventas' | 'reportes' | 'crismetal'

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
  if (pantalla === 'crismetal') return { pantalla: 'crismetal' }
  return { pantalla: 'compra' }
}

export default function App() {
  const store = useStore()
  const [ruta, setRuta] = useState<Ruta>(() => parsearHash())
  const [estadoPestanas, setEstadoPestanas] = useState<{ pestanas: Pestana[]; activaId: string }>(
    () => {
      const guardadas = cargarPestanas(store.state.materiales, store.state.precios)
      if (guardadas) return guardadas
      const primera = nuevaPestana(store.state.materiales, store.state.precios)
      return { pestanas: [primera], activaId: primera.id }
    },
  )

  const { pestanas, activaId } = estadoPestanas

  useEffect(() => {
    guardarPestanas(pestanas, activaId)
  }, [pestanas, activaId])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [ruta.pantalla])

  function activarPestana(id: string) {
    setEstadoPestanas((prev) => ({ ...prev, activaId: id }))
  }

  function agregarPestana() {
    const nueva = nuevaPestana(store.state.materiales, store.state.precios)
    setEstadoPestanas({ pestanas: [...pestanas, nueva], activaId: nueva.id })
  }

  function cerrarPestana(id: string) {
    const resto = pestanas.filter((p) => p.id !== id)
    if (resto.length === 0) {
      const nueva = nuevaPestana(store.state.materiales, store.state.precios)
      setEstadoPestanas({ pestanas: [nueva], activaId: nueva.id })
      return
    }
    const siguienteActiva = activaId === id ? resto[resto.length - 1].id : activaId
    setEstadoPestanas({ pestanas: resto, activaId: siguienteActiva })
  }

  function actualizarPestana(id: string, cambios: Partial<Pestana>) {
    setEstadoPestanas((prev) => ({
      ...prev,
      pestanas: prev.pestanas.map((p) => (p.id === id ? { ...p, ...cambios } : p)),
    }))
  }

  function corregirDesdeFactura(draft: CompraDraft) {
    const vacia = pestanas.find((p) => !p.emitida && !p.enVistaPrevia && !hayPesadas(p.draft))
    if (vacia) {
      setEstadoPestanas({
        pestanas: pestanas.map((p) =>
          p.id === vacia.id ? { ...p, draft, enVistaPrevia: false, emitida: null } : p,
        ),
        activaId: vacia.id,
      })
    } else {
      const nueva = nuevaPestana(store.state.materiales, store.state.precios, draft)
      setEstadoPestanas({ pestanas: [...pestanas, nueva], activaId: nueva.id })
    }
    setRuta({ pantalla: 'compra' })
  }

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
              className={`nav-item${ruta.pantalla === item.id ? ' activo' : ''}`}
              aria-current={ruta.pantalla === item.id ? 'page' : undefined}
              onClick={() => setRuta({ pantalla: item.id })}
            >
              <Icon name={item.icono} />
              {item.etiqueta}
            </button>
          ))}
        </nav>
        <div className="sidebar-pie">
          <button
            className={`nav-item${ruta.pantalla === 'crismetal' ? ' activo' : ''}`}
            aria-current={ruta.pantalla === 'crismetal' ? 'page' : undefined}
            onClick={() => setRuta({ pantalla: 'crismetal' })}
          >
            <Icon name="compra" />
            CrisMetal
          </button>
        </div>
      </aside>

      <main className="content">
        {ruta.pantalla === 'compra' && (
          <ComprasScreen
            pestanas={pestanas}
            activaId={activaId}
            onActivar={activarPestana}
            onNueva={agregarPestana}
            onCerrar={cerrarPestana}
            onPestana={actualizarPestana}
            onVerFactura={(doc) =>
              setRuta({ pantalla: 'facturas', buscar: String(doc.numero) })
            }
          />
        )}

        {ruta.pantalla === 'facturas' && (
          <FacturasScreen buscarInicial={ruta.buscar} onCorregir={corregirDesdeFactura} />
        )}

        {ruta.pantalla === 'clientes' && <ClientesScreen />}

        {ruta.pantalla === 'inventario' && (
          <InventarioScreen materialInicial={ruta.materialId} />
        )}

        {ruta.pantalla === 'ventas' && <VentasScreen />}

        {ruta.pantalla === 'reportes' && <ReportesScreen />}

        {ruta.pantalla === 'crismetal' && <CrisMetalScreen />}
      </main>

      {store.toast && (
        <div className="toast" role="status" aria-live="polite">
          {store.toast}
        </div>
      )}
    </div>
  )
}
