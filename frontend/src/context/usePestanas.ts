import { useEffect, useState } from 'react'
import { hayPesadas, type CompraDraft } from '@/lib/draft'
import { cargarPestanas, guardarPestanas, nuevaPestana, type Pestana } from '@/lib/tabs'
import type { Material, Precio } from '@/data/mock'

interface EstadoPestanas {
  pestanas: Pestana[]
  activaId: string
}

export function usePestanas(materiales: Material[], precios: Precio[]) {
  const [estado, setEstado] = useState<EstadoPestanas>(() => {
    const guardadas = cargarPestanas(materiales, precios)
    if (guardadas) return guardadas
    const primera = nuevaPestana(materiales, precios)
    return { pestanas: [primera], activaId: primera.id }
  })

  useEffect(() => {
    guardarPestanas(estado.pestanas, estado.activaId)
  }, [estado])

  function activar(id: string) {
    setEstado((prev) => ({ ...prev, activaId: id }))
  }

  function agregar() {
    const nueva = nuevaPestana(materiales, precios)
    setEstado((prev) => ({ pestanas: [...prev.pestanas, nueva], activaId: nueva.id }))
  }

  function cerrar(id: string) {
    setEstado((prev) => {
      const resto = prev.pestanas.filter((p) => p.id !== id)
      if (resto.length === 0) {
        const nueva = nuevaPestana(materiales, precios)
        return { pestanas: [nueva], activaId: nueva.id }
      }
      const siguienteActiva = prev.activaId === id ? resto[resto.length - 1].id : prev.activaId
      return { pestanas: resto, activaId: siguienteActiva }
    })
  }

  function actualizar(id: string, cambios: Partial<Pestana>) {
    setEstado((prev) => ({
      ...prev,
      pestanas: prev.pestanas.map((p) => (p.id === id ? { ...p, ...cambios } : p)),
    }))
  }

  function corregirDesdeFactura(draft: CompraDraft) {
    setEstado((prev) => {
      const vacia = prev.pestanas.find(
        (p) => !p.emitida && !p.enVistaPrevia && !hayPesadas(p.draft),
      )
      if (vacia) {
        return {
          pestanas: prev.pestanas.map((p) =>
            p.id === vacia.id ? { ...p, draft, enVistaPrevia: false, emitida: null } : p,
          ),
          activaId: vacia.id,
        }
      }
      const nueva = nuevaPestana(materiales, precios, draft)
      return { pestanas: [...prev.pestanas, nueva], activaId: nueva.id }
    })
  }

  function activarVistaPrevia() {
    setEstado((prev) => ({
      ...prev,
      pestanas: prev.pestanas.map((p) =>
        p.id === prev.activaId ? { ...p, enVistaPrevia: true } : p,
      ),
    }))
  }

  function quitarVistaPrevia() {
    setEstado((prev) => ({
      ...prev,
      pestanas: prev.pestanas.map((p) =>
        p.id === prev.activaId ? { ...p, enVistaPrevia: false } : p,
      ),
    }))
  }

  return {
    pestanas: estado.pestanas,
    activaId: estado.activaId,
    activar,
    agregar,
    cerrar,
    actualizar,
    corregirDesdeFactura,
    activarVistaPrevia,
    quitarVistaPrevia,
  }
}

export type PestanasApi = ReturnType<typeof usePestanas>
