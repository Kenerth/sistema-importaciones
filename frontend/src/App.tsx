import s from './App.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import { hayPesadas, type CompraDraft } from '@/lib/draft'
import { cargarPestanas, guardarPestanas, nuevaPestana, type Pestana } from '@/lib/tabs'
import { useStore } from '@/context/store'
import { Sidebar, type Pantalla } from '@/components/layout/Sidebar'
import { MobileNav } from '@/components/layout/MobileNav'
import { AccionesRapidas, type AccionRapida } from '@/components/layout/AccionesRapidas'
import { ComprasScreen } from '@/pages/ComprasScreen'
import { FacturasScreen } from '@/pages/FacturasScreen'
import { ClientesScreen } from '@/pages/ClientesScreen'
import { InventarioScreen } from '@/pages/InventarioScreen'
import { VentasScreen } from '@/pages/VentasScreen'
import { ReportesScreen } from '@/pages/ReportesScreen'
import { CrisMetalScreen } from '@/pages/CrisMetalScreen'

interface Ruta {
  pantalla: Pantalla
  buscar?: string
  materialId?: string
}

interface AccionPendiente {
  tipo: AccionRapida
  nonce: number
}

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
  const [accionesAbiertas, setAccionesAbiertas] = useState(false)
  const [accionPendiente, setAccionPendiente] = useState<AccionPendiente | null>(null)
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

  function navegar(pantalla: Pantalla) {
    setAccionPendiente(null)
    setRuta({ pantalla })
  }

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

  function ejecutarAccion(tipo: AccionRapida) {
    setAccionesAbiertas(false)
    const nonce = Date.now()
    if (tipo === 'nueva-compra') {
      agregarPestana()
      setRuta({ pantalla: 'compra' })
      return
    }
    if (tipo === 'vista-previa') {
      setEstadoPestanas((prev) => ({
        ...prev,
        pestanas: prev.pestanas.map((p) =>
          p.id === prev.activaId ? { ...p, enVistaPrevia: true } : p,
        ),
      }))
      setRuta({ pantalla: 'compra' })
      return
    }
    if (tipo === 'venta') {
      setRuta({ pantalla: 'ventas' })
      return
    }
    if (tipo === 'nuevo-proveedor') {
      setEstadoPestanas((prev) => ({
        ...prev,
        pestanas: prev.pestanas.map((p) =>
          p.id === prev.activaId ? { ...p, enVistaPrevia: false } : p,
        ),
      }))
      setAccionPendiente({ tipo, nonce })
      setRuta({ pantalla: 'compra' })
      return
    }
    if (tipo === 'anticipo' || tipo === 'nuevo-cliente') {
      setAccionPendiente({ tipo, nonce })
      setRuta({ pantalla: 'clientes' })
      return
    }
    setAccionPendiente({ tipo, nonce })
    setRuta({ pantalla: 'inventario' })
  }

  const accionClientes =
    accionPendiente && (accionPendiente.tipo === 'anticipo' || accionPendiente.tipo === 'nuevo-cliente')
      ? accionPendiente
      : null
  const accionInventario =
    accionPendiente &&
    (accionPendiente.tipo === 'nuevo-material' || accionPendiente.tipo === 'inventario-inicial')
      ? accionPendiente
      : null
  const accionCompra = accionPendiente?.tipo === 'nuevo-proveedor' ? accionPendiente : null

  return (
    <div
      className={cx(s.appShell)}
      data-barra={ruta.pantalla === 'compra' || ruta.pantalla === 'crismetal' ? 'true' : undefined}
    >
      <Sidebar pantalla={ruta.pantalla} onNavegar={navegar} />
      <MobileNav
        pantalla={ruta.pantalla}
        onNavegar={navegar}
        onAcciones={() => setAccionesAbiertas(true)}
      />

      <main className={cx(s.content)}>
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
            accionInicial={accionCompra}
            onAccionConsumida={() => setAccionPendiente(null)}
          />
        )}

        {ruta.pantalla === 'facturas' && (
          <FacturasScreen buscarInicial={ruta.buscar} onCorregir={corregirDesdeFactura} />
        )}

        {ruta.pantalla === 'clientes' && (
          <ClientesScreen
            accionInicial={accionClientes}
            onAccionConsumida={() => setAccionPendiente(null)}
          />
        )}

        {ruta.pantalla === 'inventario' && (
          <InventarioScreen
            materialInicial={ruta.materialId}
            accionInicial={accionInventario}
            onAccionConsumida={() => setAccionPendiente(null)}
          />
        )}

        {ruta.pantalla === 'ventas' && <VentasScreen />}

        {ruta.pantalla === 'reportes' && <ReportesScreen />}

        {ruta.pantalla === 'crismetal' && <CrisMetalScreen />}
      </main>

      {store.toast && (
        <div className={cx(s.toast)} role="status" aria-live="polite">
          {store.toast}
        </div>
      )}

      <AccionesRapidas
        abierto={accionesAbiertas}
        onCerrar={() => setAccionesAbiertas(false)}
        onAccion={ejecutarAccion}
      />
    </div>
  )
}
