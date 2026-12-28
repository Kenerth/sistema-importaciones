import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import type {
  AppState,
  Comprobante,
  ComprobanteCompra,
  ComprobanteVenta,
  CompraItem,
  Material,
  MovimientoAjuste,
  MovimientoAnticipo,
  Proveedor,
  Unidad,
  VentaItem,
} from '@/data/mock'
import { crearEstadoInicial } from '@/data/mock'
import type { LocalRepository, NumberingCounters } from '@/db/repository'
import { uuidv7 } from '@/db/ids'
import {
  aGramos,
  cantidadDeCompraItem,
  materialPorId,
  saldoAnticipo,
  totalCentavos,
} from '@sistema/shared'

export interface NuevaCompraInput {
  proveedorId: string
  proveedorNombre: string
  fecha: string
  items: CompraItem[]
  corrigeA?: number
  /** `sucursal` = compra de CrisMetal (serie T-, el total va a la cuenta de la sucursal). */
  origen?: 'sucursal'
  /** Anticipo que se aplica a esta factura (se recorta al total y al saldo). */
  anticipoAplicadoCentavos?: number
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
  entregarAnticipo: (clienteId: string, montoCentavos: number, nota?: string) => void
  agregarMaterial: (nombre: string, unidad: Unidad, precioGeneralCentavos: number) => Material
  registrarInventarioInicial: (materialId: string, cantidad: number, nota?: string) => void
}

const StoreContext = createContext<StoreApi | null>(null)

interface StoreProviderProps {
  children: ReactNode
  initialState?: AppState
  repository?: LocalRepository | null
}

export function StoreProvider({ children, initialState, repository = null }: StoreProviderProps) {
  const [state, setState] = useState<AppState>(() => initialState ?? crearEstadoInicial())
  const [toast, setToast] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve())

  function enqueueWrite(work: (repo: LocalRepository) => Promise<void>) {
    if (!repository) return
    writeQueueRef.current = writeQueueRef.current
      .then(() => work(repository))
      .catch((error: unknown) => {
        console.error('No se pudo guardar en la base local', error)
      })
  }

  function numberingAfter(next: Partial<NumberingCounters>): NumberingCounters {
    return {
      compraEmpresa: next.compraEmpresa ?? state.nextCompraNumero,
      compraSucursal: next.compraSucursal ?? state.nextCompraSucursalNumero,
      venta: next.venta ?? state.nextVentaNumero,
    }
  }

  function notify(mensaje: string) {
    setToast(mensaje)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setToast(null), 6000)
  }

  function agregarCompra(input: NuevaCompraInput): ComprobanteCompra {
    const esSucursal = input.origen === 'sucursal'
    const numero = esSucursal ? state.nextCompraSucursalNumero : state.nextCompraNumero
    const total = input.items.reduce(
      (acc, it) => acc + totalCentavos(cantidadDeCompraItem(it), it.precioCentavos),
      0,
    )
    const saldo = saldoAnticipo(state.anticipos, input.proveedorId)
    const aplicado = esSucursal
      ? total
      : Math.max(0, Math.min(input.anticipoAplicadoCentavos ?? 0, total, saldo))
    const doc: ComprobanteCompra = {
      id: uuidv7(),
      numero,
      tipo: 'compra',
      fecha: input.fecha,
      proveedorId: input.proveedorId,
      proveedorNombre: input.proveedorNombre,
      estado: 'vigente',
      items: input.items,
      totalCentavos: total,
      ...(input.corrigeA ? { corrigeA: input.corrigeA } : {}),
      ...(aplicado > 0 ? { anticipoAplicadoCentavos: aplicado } : {}),
      ...(esSucursal ? { origen: 'sucursal' as const } : {}),
    }
    const aplicacion: MovimientoAnticipo[] =
      aplicado > 0
        ? [
            {
              id: uuidv7(),
              clienteId: input.proveedorId,
              fecha: input.fecha,
              tipo: 'aplicacion',
              montoCentavos: aplicado,
              facturaNumero: numero,
            },
          ]
        : []
    const numbering = numberingAfter(
      esSucursal
        ? { compraSucursal: state.nextCompraSucursalNumero + 1 }
        : { compraEmpresa: state.nextCompraNumero + 1 },
    )
    setState((prev) => {
      const comprobantes = prev.comprobantes.map((c: Comprobante) => {
        if (
          input.corrigeA !== undefined &&
          c.tipo === 'compra' &&
          c.numero === input.corrigeA &&
          (c.origen === 'sucursal') === esSucursal
        ) {
          return { ...c, reemplazadaPor: numero }
        }
        return c
      })
      return {
        ...prev,
        comprobantes: [...comprobantes, doc],
        anticipos: aplicacion.length > 0 ? [...prev.anticipos, ...aplicacion] : prev.anticipos,
        ...(esSucursal
          ? { nextCompraSucursalNumero: prev.nextCompraSucursalNumero + 1 }
          : { nextCompraNumero: prev.nextCompraNumero + 1 }),
      }
    })
    enqueueWrite((repo) =>
      repo.saveCompra(doc, { movimientos: aplicacion, numbering }),
    )
    return doc
  }

  function agregarVenta(items: VentaItem[], fecha: string): ComprobanteVenta {
    const numero = state.nextVentaNumero
    const total = items.reduce((acc, it) => acc + totalCentavos(it.cantidad, it.precioCentavos), 0)
    const doc: ComprobanteVenta = {
      id: uuidv7(),
      numero,
      tipo: 'venta',
      fecha,
      estado: 'vigente',
      items,
      totalCentavos: total,
    }
    const numbering = numberingAfter({ venta: state.nextVentaNumero + 1 })
    setState((prev) => ({
      ...prev,
      comprobantes: [...prev.comprobantes, doc],
      nextVentaNumero: prev.nextVentaNumero + 1,
    }))
    enqueueWrite((repo) => repo.saveVenta(doc, { numbering }))
    return doc
  }

  function anularComprobante(id: string, motivo: string) {
    const anuladoEn = new Date().toISOString()
    const objetivo = state.comprobantes.find((c) => c.id === id)
    const aplicado = objetivo?.tipo === 'compra' ? (objetivo.anticipoAplicadoCentavos ?? 0) : 0
    // Anular devuelve a la cuenta lo que la factura había aplicado.
    const reverso: MovimientoAnticipo[] =
      objetivo &&
      objetivo.tipo === 'compra' &&
      objetivo.estado === 'vigente' &&
      aplicado > 0
        ? [
            {
              id: uuidv7(),
              clienteId: objetivo.proveedorId,
              fecha: anuladoEn,
              tipo: 'reverso',
              montoCentavos: aplicado,
              facturaNumero: objetivo.numero,
            },
          ]
        : []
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
      anticipos: reverso.length > 0 ? [...prev.anticipos, ...reverso] : prev.anticipos,
    }))
    if (objetivo) {
      enqueueWrite((repo) => repo.anularComprobante(id, motivo, anuladoEn, reverso[0]))
    }
  }

  function guardarPrecios(
    clienteId: string,
    cambios: Array<{ materialId: string; precioCentavos: number }>,
  ) {
    const now = new Date().toISOString()
    const appendidos = cambios.map((cambio) => ({
      id: uuidv7(),
      clienteId,
      materialId: cambio.materialId,
      precioCentavos: cambio.precioCentavos,
      vigenteDesde: now,
    }))
    setState((prev) => {
      let precios = prev.precios
      for (const cambio of cambios) {
        const existe = precios.some(
          (p) => p.clienteId === clienteId && p.materialId === cambio.materialId,
        )
        // In the database this is a new INSERT with `vigente_desde` (append-only); the
        // in-memory mirror keeps only the current price for each key.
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
    if (appendidos.length > 0) {
      enqueueWrite(async (repo) => {
        for (const precio of appendidos) {
          await repo.appendPrecio(precio)
        }
      })
    }
  }

  function crearProveedor(nombre: string): Proveedor {
    const proveedor: Proveedor = { id: uuidv7(), nombre: nombre.trim() }
    setState((prev) => ({ ...prev, proveedores: [...prev.proveedores, proveedor] }))
    enqueueWrite((repo) => repo.createProveedor(proveedor))
    return proveedor
  }

  function entregarAnticipo(clienteId: string, montoCentavos: number, nota?: string) {
    if (montoCentavos <= 0) return
    const movimiento: MovimientoAnticipo = {
      id: uuidv7(),
      clienteId,
      fecha: new Date().toISOString(),
      tipo: 'entrega',
      montoCentavos,
      ...(nota && nota.trim() !== '' ? { nota: nota.trim() } : {}),
    }
    setState((prev) => ({ ...prev, anticipos: [...prev.anticipos, movimiento] }))
    enqueueWrite((repo) => repo.saveMovimientoAnticipo(movimiento))
  }

  function agregarMaterial(nombre: string, unidad: Unidad, precioGeneralCentavos: number): Material {
    const limpio = nombre.trim()
    const material: Material = {
      id: uuidv7(),
      codigo: limpio.slice(0, 3).toUpperCase(),
      nombre: limpio,
      unidad,
    }
    setState((prev) => ({
      ...prev,
      materiales: [...prev.materiales, material],
      precios:
        precioGeneralCentavos > 0
          ? [
              ...prev.precios,
              { clienteId: 'general', materialId: material.id, precioCentavos: precioGeneralCentavos },
            ]
          : prev.precios,
    }))
    enqueueWrite((repo) => repo.createMaterial(material, precioGeneralCentavos))
    return material
  }

  function registrarInventarioInicial(materialId: string, cantidad: number, nota?: string) {
    const material = materialPorId(state.materiales, materialId)
    if (!material || cantidad <= 0) return
    const ajuste: MovimientoAjuste = {
      id: uuidv7(),
      materialId,
      fecha: new Date().toISOString(),
      cantidadGramos: aGramos(cantidad, material.unidad),
      ...(nota && nota.trim() !== '' ? { nota: nota.trim() } : {}),
    }
    setState((prev) => ({ ...prev, ajustes: [...prev.ajustes, ajuste] }))
    enqueueWrite((repo) => repo.saveAjuste(ajuste))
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
    entregarAnticipo,
    agregarMaterial,
    registrarInventarioInicial,
  }

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>
}

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore debe usarse dentro de StoreProvider')
  return ctx
}
