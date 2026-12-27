import { createContext, useContext, useRef, type ReactNode } from 'react'
import { useState } from 'react'
import type {
  AppState,
  ComprobanteCompra,
  ComprobanteVenta,
  CompraItem,
  Proveedor,
  VentaItem,
} from '../data/mock'
import { crearEstadoInicial } from '../data/mock'
import { cantidadDeCompraItem, nuevoId, totalCentavos } from '../lib/calc'

export interface NuevaCompraInput {
  proveedorId: string
  proveedorNombre: string
  fecha: string
  items: CompraItem[]
  corrigeA?: number
}

export interface StoreApi {
  state: AppState
  toast: string | null
  notify: (mensaje: string) => void
  agregarCompra: (input: NuevaCompraInput) => ComprobanteCompra
  agregarVenta: (items: VentaItem[], fecha: string) => ComprobanteVenta
  anularComprobante: (id: string, motivo: string) => void
  guardarPrecios: (
    clienteId: string,
    cambios: Array<{ materialId: string; precioCentavos: number }>,
  ) => void
  crearProveedor: (nombre: string) => Proveedor
}

const StoreContext = createContext<StoreApi | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => crearEstadoInicial())
  const [toast, setToast] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)

  function notify(mensaje: string) {
    setToast(mensaje)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setToast(null), 6000)
  }

  function agregarCompra(input: NuevaCompraInput): ComprobanteCompra {
    const numero = state.nextCompraNumero
    const total = input.items.reduce(
      (acc, it) => acc + totalCentavos(cantidadDeCompraItem(it), it.precioCentavos),
      0,
    )
    const doc: ComprobanteCompra = {
      id: nuevoId(),
      numero,
      tipo: 'compra',
      fecha: input.fecha,
      proveedorId: input.proveedorId,
      proveedorNombre: input.proveedorNombre,
      estado: 'vigente',
      items: input.items,
      totalCentavos: total,
      ...(input.corrigeA ? { corrigeA: input.corrigeA } : {}),
    }
    setState((prev) => {
      const comprobantes = prev.comprobantes.map((c) => {
        if (input.corrigeA && c.tipo === 'compra' && c.numero === input.corrigeA) {
          return { ...c, reemplazadaPor: numero }
        }
        return c
      })
      return {
        ...prev,
        comprobantes: [...comprobantes, doc],
        nextCompraNumero: prev.nextCompraNumero + 1,
      }
    })
    return doc
  }

  function agregarVenta(items: VentaItem[], fecha: string): ComprobanteVenta {
    const numero = state.nextVentaNumero
    const total = items.reduce((acc, it) => acc + totalCentavos(it.cantidad, it.precioCentavos), 0)
    const doc: ComprobanteVenta = {
      id: nuevoId(),
      numero,
      tipo: 'venta',
      fecha,
      estado: 'vigente',
      items,
      totalCentavos: total,
    }
    setState((prev) => ({
      ...prev,
      comprobantes: [...prev.comprobantes, doc],
      nextVentaNumero: prev.nextVentaNumero + 1,
    }))
    return doc
  }

  function anularComprobante(id: string, motivo: string) {
    const anuladoEn = new Date().toISOString()
    setState((prev) => ({
      ...prev,
      comprobantes: prev.comprobantes.map((c) => {
        if (c.id !== id) return c
        const estado = 'anulada' as const
        if (c.tipo === 'compra') {
          return { ...c, estado, motivoAnulacion: motivo, anuladoEn }
        }
        return { ...c, estado, motivoAnulacion: motivo, anuladoEn }
      }),
    }))
  }

  function guardarPrecios(
    clienteId: string,
    cambios: Array<{ materialId: string; precioCentavos: number }>,
  ) {
    setState((prev) => {
      let precios = prev.precios
      for (const cambio of cambios) {
        const existe = precios.some(
          (p) => p.clienteId === clienteId && p.materialId === cambio.materialId,
        )
        // En el backend real esto es un INSERT nuevo con `vigente_desde` (append-only).
        precios = existe
          ? precios.map((p) =>
              p.clienteId === clienteId && p.materialId === cambio.materialId
                ? { ...p, precioCentavos: cambio.precioCentavos }
                : p,
            )
          : [
              ...precios,
              {
                clienteId,
                materialId: cambio.materialId,
                precioCentavos: cambio.precioCentavos,
              },
            ]
      }
      return { ...prev, precios }
    })
  }

  function crearProveedor(nombre: string): Proveedor {
    const proveedor: Proveedor = { id: nuevoId(), nombre: nombre.trim() }
    setState((prev) => ({ ...prev, proveedores: [...prev.proveedores, proveedor] }))
    return proveedor
  }

  const api: StoreApi = {
    state,
    toast,
    notify,
    agregarCompra,
    agregarVenta,
    anularComprobante,
    guardarPrecios,
    crearProveedor,
  }

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>
}

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore debe usarse dentro de StoreProvider')
  return ctx
}
