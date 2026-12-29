import styles from './App.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import type { CompraDraft } from '@/lib/draft'
import { parsearRutaHash, type Pantalla, type Ruta } from '@/lib/navegacion'
import { useStore } from '@/context/store'
import { usePestanas } from '@/context/usePestanas'
import { useAccionesRapidas } from '@/context/useAccionesRapidas'
import { Sidebar } from '@/components/layout/Sidebar'
import { MobileNav } from '@/components/layout/MobileNav'
import { AccionesRapidas } from '@/components/layout/AccionesRapidas'
import { RutaActual } from '@/components/layout/RutaActual'
import { Icon } from '@/components/common/ui'

export default function App() {
  const store = useStore()
  const [ruta, setRuta] = useState<Ruta>(() => parsearRutaHash())
  const [barraAbierta, setBarraAbierta] = useState(true)
  const pestanas = usePestanas(store.state.materiales, store.state.precios)
  const acciones = useAccionesRapidas({
    ir: (pantalla) => setRuta({ pantalla }),
    agregarPestana: pestanas.agregar,
    activarVistaPrevia: pestanas.activarVistaPrevia,
    quitarVistaPrevia: pestanas.quitarVistaPrevia,
  })

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [ruta.pantalla])

  function navegar(pantalla: Pantalla) {
    acciones.consumir()
    setRuta({ pantalla })
  }

  function corregirDesdeFactura(draft: CompraDraft) {
    pestanas.corregirDesdeFactura(draft)
    setRuta({ pantalla: 'compra' })
  }

  return (
    <div
      className={cx(styles.appShell)}
      data-barra={ruta.pantalla === 'compra' || ruta.pantalla === 'crismetal' ? 'true' : undefined}
      data-barra-lateral={barraAbierta ? undefined : 'oculta'}
    >
      {barraAbierta ? (
        <Sidebar pantalla={ruta.pantalla} onNavegar={navegar} onOcultar={() => setBarraAbierta(false)} />
      ) : (
        <div className={cx(styles.barraRiel)}>
          <button
            type="button"
            className={cx(styles.barraRielBoton)}
            aria-label="Mostrar menú"
            title="Mostrar menú"
            onClick={() => setBarraAbierta(true)}
          >
            <Icon name="chevron" />
          </button>
        </div>
      )}
      <MobileNav pantalla={ruta.pantalla} onNavegar={navegar} onAcciones={acciones.abrir} />

      <main className={cx(styles.content)}>
        <RutaActual
          ruta={ruta}
          pestanas={pestanas}
          acciones={acciones}
          onVerFactura={(doc) => setRuta({ pantalla: 'facturas', buscar: String(doc.numero) })}
          onCorregir={corregirDesdeFactura}
        />
      </main>

      {store.toast && (
        <div className={cx(styles.toast)} role="status" aria-live="polite">
          {store.toast}
        </div>
      )}

      <AccionesRapidas
        abierto={acciones.abiertas}
        onCerrar={acciones.cerrar}
        onAccion={acciones.ejecutar}
      />
    </div>
  )
}
