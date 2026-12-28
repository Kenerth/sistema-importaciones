import { useState } from 'react'
import type { AccionRapida } from '@/lib/acciones'
import type { Pantalla } from '@/lib/navegacion'

export interface AccionPendiente {
  tipo: AccionRapida
  nonce: number
}

interface Dependencias {
  ir: (pantalla: Pantalla) => void
  agregarPestana: () => void
  activarVistaPrevia: () => void
  quitarVistaPrevia: () => void
}

export function useAccionesRapidas({
  ir,
  agregarPestana,
  activarVistaPrevia,
  quitarVistaPrevia,
}: Dependencias) {
  const [abiertas, setAbiertas] = useState(false)
  const [pendiente, setPendiente] = useState<AccionPendiente | null>(null)

  function abrir() {
    setAbiertas(true)
  }

  function cerrar() {
    setAbiertas(false)
  }

  function consumir() {
    setPendiente(null)
  }

  function ejecutar(tipo: AccionRapida) {
    setAbiertas(false)
    const nonce = Date.now()
    if (tipo === 'nueva-compra') {
      agregarPestana()
      ir('compra')
      return
    }
    if (tipo === 'vista-previa') {
      activarVistaPrevia()
      ir('compra')
      return
    }
    if (tipo === 'venta') {
      ir('ventas')
      return
    }
    if (tipo === 'nuevo-proveedor') {
      quitarVistaPrevia()
      setPendiente({ tipo, nonce })
      ir('compra')
      return
    }
    if (tipo === 'anticipo' || tipo === 'nuevo-cliente') {
      setPendiente({ tipo, nonce })
      ir('clientes')
      return
    }
    setPendiente({ tipo, nonce })
    ir('inventario')
  }

  const accionCompra = pendiente?.tipo === 'nuevo-proveedor' ? pendiente : null
  const accionClientes =
    pendiente && (pendiente.tipo === 'anticipo' || pendiente.tipo === 'nuevo-cliente')
      ? pendiente
      : null
  const accionInventario =
    pendiente &&
    (pendiente.tipo === 'nuevo-material' || pendiente.tipo === 'inventario-inicial')
      ? pendiente
      : null

  return {
    abiertas,
    abrir,
    cerrar,
    ejecutar,
    consumir,
    accionCompra,
    accionClientes,
    accionInventario,
  }
}

export type AccionesApi = ReturnType<typeof useAccionesRapidas>
