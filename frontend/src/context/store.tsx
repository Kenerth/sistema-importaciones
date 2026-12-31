import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type {
  AppState,
  Comprobante,
  ComprobanteCompra,
  ComprobanteVenta,
  CompraItem,
  Material,
  MovimientoAjuste,
  MovimientoAnticipo,
  MovimientoPrestamo,
  Proveedor,
  Unidad,
  VentaItem,
} from '@/data/mock'
import { crearEstadoInicial } from '@/data/mock'
import type {
  LocalRepository,
  NumberingCounters,
  NumberingRangeRow,
} from '@/db/repository'
import { NumberRangeExhaustedError } from '@/db/repository'
import { uuidv7 } from '@/db/ids'
import {
  EMPTY_SYNC_STATUS,
  SESSION_PARAM_KEY,
  SIN_NUMEROS_MESSAGE,
  SyncApiError,
  allocateNumberFromRanges,
  buildSyncStatus,
  createConfiguredSyncClient,
  isSyncConfigured,
  type NumberingSerie,
  type SyncClient,
  type SyncStatus,
} from '@/sync'
import { SyncStatusContext, type SyncStatusApi } from './syncStatus'
import bannerStyles from './SyncBanner.module.css'
import {
  abonadoAPrestamoDeFactura,
  abonoPrestamoAplicable,
  aGramos,
  cantidadDeCompraItem,
  materialPorId,
  saldoAnticipo,
  saldoPrestamo,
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
  editarProveedor: (
    id: string,
    datos: { nombre: string; telefono?: string; notas?: string },
  ) => void
  entregarAnticipo: (clienteId: string, montoCentavos: number, nota?: string) => void
  editarAnticipo: (id: string, montoCentavos: number, nota?: string) => void
  borrarAnticipo: (id: string) => void
  darPrestamo: (clienteId: string, montoCentavos: number, nota?: string) => void
  editarPrestamo: (id: string, montoCentavos: number, nota?: string) => void
  borrarPrestamo: (id: string) => void
  abonarPrestamoDesdeFactura: (comprobanteId: string, montoCentavos: number, nota?: string) => void
  agregarMaterial: (nombre: string, unidad: Unidad, precioGeneralCentavos: number) => Material
  registrarInventarioInicial: (materialId: string, cantidad: number, nota?: string) => void
  leerParametro: (clave: string) => Promise<string | null>
  guardarParametro: (clave: string, valor: string) => Promise<void>
}

const StoreContext = createContext<StoreApi | null>(null)

interface StoreProviderProps {
  children: ReactNode
  initialState?: AppState
  repository?: LocalRepository | null
  initialRanges?: NumberingRangeRow[]
  initialLinked?: boolean
}

export function StoreProvider({
  children,
  initialState,
  repository = null,
  initialRanges = [],
  initialLinked = false,
}: StoreProviderProps) {
  const [state, setState] = useState<AppState>(() => initialState ?? crearEstadoInicial())
  const [toast, setToast] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(EMPTY_SYNC_STATUS)
  const [syncing, setSyncing] = useState(false)
  const timerRef = useRef<number | null>(null)
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve())
  const syncConfigured = isSyncConfigured()
  const rangesRef = useRef<NumberingRangeRow[]>(initialRanges)
  const linkedRef = useRef<boolean>(syncConfigured && initialLinked)
  const numberingBlockedRef = useRef(false)
  const syncClientRef = useRef<SyncClient | null>(null)
  if (syncClientRef.current === null && repository && syncConfigured) {
    syncClientRef.current = createConfiguredSyncClient(repository)
  }

  async function refreshStatus(options?: {
    numberingBlocked?: boolean
    lastError?: string | null
    online?: boolean
    lastSyncAt?: string | null
  }): Promise<void> {
    if (!repository) return
    try {
      const next = await buildSyncStatus(repository, {
        numberingBlocked: options?.numberingBlocked ?? numberingBlockedRef.current,
        lastError: options?.lastError ?? null,
        online: options?.online ?? true,
        lastSyncAt: options?.lastSyncAt ?? null,
      })
      setSyncStatus(next)
    } catch (error) {
      console.error('No se pudo leer el estado de sincronización', error)
    }
  }

  function applyNumberingBlocked(blocked: boolean) {
    numberingBlockedRef.current = blocked
    setSyncStatus((prev) => ({
      ...prev,
      numberingBlocked: blocked,
      numberingWarning: blocked ? SIN_NUMEROS_MESSAGE : null,
    }))
  }

  async function syncNow(): Promise<void> {
    const client = syncClientRef.current
    if (!client || !repository) return
    setSyncing(true)
    try {
      const result = await client.syncOnce()
      rangesRef.current = await repository.listNumberingRanges()
      const session = await repository.getParametro(SESSION_PARAM_KEY)
      linkedRef.current = syncConfigured && session !== null && session.trim() !== ''
      const hasActiveRange = rangesRef.current.some((range) => range.siguiente <= range.hasta)
      if (hasActiveRange && numberingBlockedRef.current) applyNumberingBlocked(false)
      setSyncStatus(result.status)
      if (numberingBlockedRef.current) applyNumberingBlocked(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const offline = error instanceof SyncApiError && error.code === 'SIN_CONEXION'
      await refreshStatus({ lastError: message, online: !offline })
    } finally {
      setSyncing(false)
    }
  }

  async function reserveRange(serie: NumberingSerie, cantidad?: number): Promise<void> {
    const client = syncClientRef.current
    if (!client || !repository) return
    await client.reserveNumberRange(serie, cantidad ?? 20)
    rangesRef.current = await repository.listNumberingRanges()
    if (rangesRef.current.some((range) => range.serie === serie && range.siguiente <= range.hasta)) {
      applyNumberingBlocked(false)
    }
    await refreshStatus()
  }

  function allocateNumero(serie: NumberingSerie): {
    numero?: number
    rangeUpdate?: { id: string; siguiente: number }
  } {
    const usingRanges = linkedRef.current || rangesRef.current.length > 0
    if (!usingRanges) return {}
    const allocation = allocateNumberFromRanges(rangesRef.current, serie)
    if (!allocation) {
      applyNumberingBlocked(true)
      const client = syncClientRef.current
      if (client) {
        void client
          .ensureNumberRange(serie)
          .then(async () => {
            if (repository) rangesRef.current = await repository.listNumberingRanges()
            if (
              rangesRef.current.some(
                (range) => range.serie === serie && range.siguiente <= range.hasta,
              )
            ) {
              applyNumberingBlocked(false)
            }
          })
          .catch(() => {
            applyNumberingBlocked(true)
          })
      }
      throw new NumberRangeExhaustedError()
    }
    rangesRef.current = allocation.ranges
    if (numberingBlockedRef.current) applyNumberingBlocked(false)
    return { numero: allocation.numero, rangeUpdate: allocation.rangeUpdate }
  }

  useEffect(() => {
    if (!repository) return
    let active = true
    const load = async () => {
      try {
        const [ranges, session] = await Promise.all([
          repository.listNumberingRanges(),
          repository.getParametro(SESSION_PARAM_KEY),
        ])
        if (!active) return
        rangesRef.current = ranges
        linkedRef.current = syncConfigured && session !== null && session.trim() !== ''
        await refreshStatus()
        if (linkedRef.current && syncClientRef.current) void syncNow()
      } catch (error) {
        console.error('No se pudo preparar la sincronización', error)
      }
    }
    void load()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repository])

  function enqueueWrite(work: (repo: LocalRepository) => Promise<void>): Promise<void> {
    if (!repository) return Promise.resolve()
    const next = writeQueueRef.current
      .then(() => work(repository))
      .then(() => refreshStatus())
      .catch((error: unknown) => {
        console.error('No se pudo guardar en la base local', error)
        notify('No se pudo guardar en la base local')
      })
    writeQueueRef.current = next
    return next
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
    const allocation = allocateNumero(esSucursal ? 'T' : 'C')
    const numero =
      allocation.numero ??
      (esSucursal ? state.nextCompraSucursalNumero : state.nextCompraNumero)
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
        ? { compraSucursal: numero + 1 }
        : { compraEmpresa: numero + 1 },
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
          ? { nextCompraSucursalNumero: numero + 1 }
          : { nextCompraNumero: numero + 1 }),
      }
    })
    enqueueWrite((repo) =>
      repo.saveCompra(doc, {
        movimientos: aplicacion,
        numbering,
        ...(allocation.rangeUpdate ? { numberingRange: allocation.rangeUpdate } : {}),
      }),
    )
    return doc
  }

  function agregarVenta(items: VentaItem[], fecha: string): ComprobanteVenta {
    const allocation = allocateNumero('V')
    const numero = allocation.numero ?? state.nextVentaNumero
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
    const numbering = numberingAfter({ venta: numero + 1 })
    setState((prev) => ({
      ...prev,
      comprobantes: [...prev.comprobantes, doc],
      nextVentaNumero: numero + 1,
    }))
    enqueueWrite((repo) =>
      repo.saveVenta(doc, {
        numbering,
        ...(allocation.rangeUpdate ? { numberingRange: allocation.rangeUpdate } : {}),
      }),
    )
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
    // Anular también devuelve lo que la factura había abonado a un préstamo.
    const abonosPrestamo =
      objetivo && objetivo.tipo === 'compra' && objetivo.estado === 'vigente'
        ? state.prestamos.filter((p) => p.tipo === 'abono' && p.comprobanteId === objetivo.id)
        : []
    const reversosPrestamo: MovimientoPrestamo[] = abonosPrestamo.map((a) => ({
      id: uuidv7(),
      clienteId: a.clienteId,
      fecha: anuladoEn,
      tipo: 'reverso',
      montoCentavos: a.montoCentavos,
      ...(a.comprobanteId ? { comprobanteId: a.comprobanteId } : {}),
      ...(a.facturaNumero !== undefined ? { facturaNumero: a.facturaNumero } : {}),
    }))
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
      prestamos:
        reversosPrestamo.length > 0 ? [...prev.prestamos, ...reversosPrestamo] : prev.prestamos,
    }))
    if (objetivo) {
      enqueueWrite((repo) =>
        repo.anularComprobante(id, motivo, anuladoEn, reverso[0], reversosPrestamo),
      )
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

  function editarProveedor(
    id: string,
    datos: { nombre: string; telefono?: string; notas?: string },
  ) {
    const actual = state.proveedores.find((p) => p.id === id)
    const nombre = datos.nombre.trim()
    if (!actual || nombre === '') return
    const telefono = datos.telefono?.trim() ?? ''
    const notas = datos.notas?.trim() ?? ''
    const actualizado: Proveedor = {
      id: actual.id,
      nombre,
      ...(actual.esGeneral ? { esGeneral: true } : {}),
      ...(actual.esSucursal ? { esSucursal: true } : {}),
      ...(telefono !== '' ? { telefono } : {}),
      ...(notas !== '' ? { notas } : {}),
    }
    setState((prev) => ({
      ...prev,
      proveedores: prev.proveedores.map((p) => (p.id === id ? actualizado : p)),
    }))
    enqueueWrite((repo) => repo.updateProveedor(actualizado))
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

  function editarAnticipo(id: string, montoCentavos: number, nota?: string) {
    if (montoCentavos <= 0) return
    const actual = state.anticipos.find((a) => a.id === id)
    if (!actual || actual.tipo !== 'entrega') return
    const limpia = nota?.trim() ?? ''
    const actualizado: MovimientoAnticipo = {
      id: actual.id,
      clienteId: actual.clienteId,
      fecha: actual.fecha,
      tipo: 'entrega',
      montoCentavos,
      ...(limpia !== '' ? { nota: limpia } : {}),
    }
    setState((prev) => ({
      ...prev,
      anticipos: prev.anticipos.map((a) => (a.id === id ? actualizado : a)),
    }))
    enqueueWrite((repo) => repo.actualizarMovimientoAnticipo(actualizado))
  }

  function borrarAnticipo(id: string) {
    const actual = state.anticipos.find((a) => a.id === id)
    if (!actual || actual.tipo !== 'entrega') return
    setState((prev) => ({
      ...prev,
      anticipos: prev.anticipos.filter((a) => a.id !== id),
    }))
    enqueueWrite((repo) => repo.borrarMovimientoAnticipo(id))
  }

  function darPrestamo(clienteId: string, montoCentavos: number, nota?: string) {
    if (montoCentavos <= 0) return
    const limpia = nota?.trim() ?? ''
    const movimiento: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId,
      fecha: new Date().toISOString(),
      tipo: 'prestamo',
      montoCentavos,
      ...(limpia !== '' ? { nota: limpia } : {}),
    }
    setState((prev) => ({ ...prev, prestamos: [...prev.prestamos, movimiento] }))
    enqueueWrite((repo) => repo.saveMovimientoPrestamo(movimiento))
  }

  function editarPrestamo(id: string, montoCentavos: number, nota?: string) {
    if (montoCentavos <= 0) return
    const actual = state.prestamos.find((p) => p.id === id)
    if (!actual || actual.tipo !== 'prestamo') return
    const limpia = nota?.trim() ?? ''
    const actualizado: MovimientoPrestamo = {
      id: actual.id,
      clienteId: actual.clienteId,
      fecha: actual.fecha,
      tipo: 'prestamo',
      montoCentavos,
      ...(limpia !== '' ? { nota: limpia } : {}),
    }
    setState((prev) => ({
      ...prev,
      prestamos: prev.prestamos.map((p) => (p.id === id ? actualizado : p)),
    }))
    enqueueWrite((repo) => repo.actualizarMovimientoPrestamo(actualizado))
  }

  function borrarPrestamo(id: string) {
    const actual = state.prestamos.find((p) => p.id === id)
    if (!actual || actual.tipo !== 'prestamo') return
    setState((prev) => ({
      ...prev,
      prestamos: prev.prestamos.filter((p) => p.id !== id),
    }))
    enqueueWrite((repo) => repo.borrarMovimientoPrestamo(id))
  }

  function abonarPrestamoDesdeFactura(comprobanteId: string, montoCentavos: number, nota?: string) {
    const factura = state.comprobantes.find((c) => c.id === comprobanteId)
    if (!factura || factura.tipo !== 'compra' || factura.estado !== 'vigente') return
    const deuda = saldoPrestamo(state.prestamos, factura.proveedorId)
    const abonado = abonadoAPrestamoDeFactura(state.prestamos, factura.id)
    const maximo = abonoPrestamoAplicable(factura, abonado, deuda)
    const monto = Math.min(montoCentavos, maximo)
    if (monto <= 0) return
    const limpia = nota?.trim() ?? ''
    const movimiento: MovimientoPrestamo = {
      id: uuidv7(),
      clienteId: factura.proveedorId,
      fecha: new Date().toISOString(),
      tipo: 'abono',
      montoCentavos: monto,
      comprobanteId: factura.id,
      facturaNumero: factura.numero,
      ...(limpia !== '' ? { nota: limpia } : {}),
    }
    setState((prev) => ({ ...prev, prestamos: [...prev.prestamos, movimiento] }))
    enqueueWrite((repo) => repo.saveMovimientoPrestamo(movimiento))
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

  async function leerParametro(clave: string): Promise<string | null> {
    if (!repository) return null
    try {
      return await repository.getParametro(clave)
    } catch (error) {
      console.error('No se pudo leer el parámetro', error)
      notify('No se pudo leer la configuración')
      return null
    }
  }

  function guardarParametro(clave: string, valor: string): Promise<void> {
    return enqueueWrite((repo) => repo.setParametro(clave, valor))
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
    editarProveedor,
    entregarAnticipo,
    editarAnticipo,
    borrarAnticipo,
    darPrestamo,
    editarPrestamo,
    borrarPrestamo,
    abonarPrestamoDesdeFactura,
    agregarMaterial,
    registrarInventarioInicial,
    leerParametro,
    guardarParametro,
  }

  const syncApi: SyncStatusApi = {
    status: syncStatus,
    syncing,
    syncNow,
    refreshStatus: () => refreshStatus(),
    setNumberingBlocked: applyNumberingBlocked,
    reserveRange,
  }

  const warnings: string[] = []
  if (syncStatus.numberingWarning) warnings.push(syncStatus.numberingWarning)
  if (syncStatus.warning) warnings.push(syncStatus.warning)

  return (
    <StoreContext.Provider value={api}>
      <SyncStatusContext.Provider value={syncApi}>
        {children}
        {warnings.length > 0 && (
          <div className={bannerStyles.banner} role="alert" aria-live="assertive">
            {warnings.map((warning, index) => (
              <p key={`${warning}-${index}`} className={bannerStyles.line}>
                {warning}
              </p>
            ))}
          </div>
        )}
      </SyncStatusContext.Provider>
    </StoreContext.Provider>
  )
}

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore debe usarse dentro de StoreProvider')
  return ctx
}
