import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { AppState } from 'react-native'
import type { MovimientoAnticipo } from '@sistema/shared'
import type { SessionTokens } from '../api/tokenStorage'
import type {
  FacturaDto,
  InventarioDto,
  MaterialDto,
  PrecioDto,
  ProveedorDto,
} from '../api/types'
import { formatOfflineNotice } from '../lib/notices'
import { createMobileRuntime, type MobileRuntime } from '../runtime'

export interface AppContextValue {
  ready: boolean
  session: SessionTokens | null
  online: boolean
  syncing: boolean
  banner: string | null
  outboxWarning: string | null
  lastSyncAt: string | null
  proveedores: ProveedorDto[]
  materiales: MaterialDto[]
  precios: PrecioDto[]
  inventario: InventarioDto[]
  facturas: FacturaDto[]
  anticipos: MovimientoAnticipo[]
  login: (identifier: string, password: string) => Promise<void>
  logout: () => Promise<void>
  syncNow: () => Promise<void>
  changePrice: (input: { clienteId: string; materialId: string; precioCentavos: number }) => Promise<void>
  addProvider: (nombre: string) => Promise<string>
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({
  children,
  runtime: injectedRuntime,
}: {
  children: ReactNode
  runtime?: MobileRuntime
}) {
  const runtimeRef = useRef<MobileRuntime | null>(injectedRuntime ?? null)
  if (!runtimeRef.current) runtimeRef.current = createMobileRuntime()
  const { api, store, engine } = runtimeRef.current

  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<SessionTokens | null>(null)
  const [online, setOnline] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [outboxWarning, setOutboxWarning] = useState<string | null>(null)
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null)
  const [proveedores, setProveedores] = useState<ProveedorDto[]>([])
  const [materiales, setMateriales] = useState<MaterialDto[]>([])
  const [precios, setPrecios] = useState<PrecioDto[]>([])
  const [inventario, setInventario] = useState<InventarioDto[]>([])
  const [facturas, setFacturas] = useState<FacturaDto[]>([])
  const [anticipos, setAnticipos] = useState<MovimientoAnticipo[]>([])
  const syncingRef = useRef(false)
  const resyncRequestedRef = useRef(false)

  const loadCache = useCallback(async () => {
    const [
      proveedoresSnap,
      materialesSnap,
      preciosSnap,
      inventarioSnap,
      facturasSnap,
      movimientos,
      savedLastSync,
    ] = await Promise.all([
      store.getSnapshot('proveedores'),
      store.getSnapshot('materiales'),
      store.getSnapshot('precios'),
      store.getSnapshot('inventario'),
      store.getSnapshot('facturas'),
      store.listAnticipos(),
      store.getLastSyncAt(),
    ])
    setProveedores(proveedoresSnap?.data ?? [])
    setMateriales(materialesSnap?.data ?? [])
    setPrecios(preciosSnap?.data ?? [])
    setInventario(inventarioSnap?.data ?? [])
    setFacturas(facturasSnap?.data ?? [])
    setAnticipos(movimientos)
    setLastSyncAt(savedLastSync ?? proveedoresSnap?.fetchedAt ?? null)
  }, [store])

  const syncNow = useCallback(async (): Promise<void> => {
    if (syncingRef.current) {
      resyncRequestedRef.current = true
      return
    }
    syncingRef.current = true
    setSyncing(true)
    try {
      const result = await engine.sync()
      await loadCache()
      setOnline(result.online)
      setOutboxWarning(result.warning)
      if (!result.online) {
        const cachedAt = await store.getLastSyncAt()
        setBanner(formatOfflineNotice(cachedAt, Date.now()))
      } else if (result.errors.length > 0) {
        const first = result.errors[0]
        setBanner(`No se pudo guardar: ${first?.message ?? first?.code ?? 'Error del servidor'}`)
      } else if (result.error) {
        setBanner(result.error.message)
      } else {
        setBanner(null)
      }
    } finally {
      syncingRef.current = false
      setSyncing(false)
      if (resyncRequestedRef.current) {
        resyncRequestedRef.current = false
        void syncNow()
      }
    }
  }, [engine, loadCache, store])

  const login = useCallback(
    async (identifier: string, password: string): Promise<void> => {
      const tokens = await api.login(identifier, password)
      setSession(tokens)
      await loadCache()
      await syncNow()
    },
    [api, loadCache, syncNow],
  )

  const logout = useCallback(async (): Promise<void> => {
    await api.logout(async () => {
      await store.clearCache()
    })
    setSession(null)
    setProveedores([])
    setMateriales([])
    setPrecios([])
    setInventario([])
    setFacturas([])
    setAnticipos([])
    setBanner(null)
    setOutboxWarning(null)
    setOnline(true)
    setLastSyncAt(null)
  }, [api, store])

  const changePrice = useCallback(
    async (input: { clienteId: string; materialId: string; precioCentavos: number }): Promise<void> => {
      if (!Number.isInteger(input.precioCentavos) || input.precioCentavos <= 0) {
        setBanner('El precio debe ser un entero positivo en centavos')
        return
      }
      await store.enqueuePriceChange({
        clienteId: input.clienteId,
        materialId: input.materialId,
        precioCentavos: input.precioCentavos,
        motivo: 'Cambio desde el móvil',
      })
      await loadCache()
      await syncNow()
    },
    [store, loadCache, syncNow],
  )

  const addProvider = useCallback(
    async (nombre: string): Promise<string> => {
      const trimmed = nombre.trim()
      if (trimmed === '') {
        setBanner('Debe indicar el nombre del cliente')
        return ''
      }
      const created = await store.enqueueNewProvider({ nombre: trimmed })
      await loadCache()
      await syncNow()
      return created.id
    },
    [store, loadCache, syncNow],
  )

  useEffect(() => {
    let alive = true
    void (async () => {
      await store.initialize()
      const saved = await api.getSession()
      if (!alive) return
      if (saved) {
        setSession(saved)
        await loadCache()
        setReady(true)
        void syncNow()
      } else {
        setReady(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [api, store, loadCache, syncNow])

  useEffect(() => {
    if (!session) return
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNow()
    })
    return () => subscription.remove()
  }, [session, syncNow])

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      session,
      online,
      syncing,
      banner,
      outboxWarning,
      lastSyncAt,
      proveedores,
      materiales,
      precios,
      inventario,
      facturas,
      anticipos,
      login,
      logout,
      syncNow,
      changePrice,
      addProvider,
    }),
    [
      ready,
      session,
      online,
      syncing,
      banner,
      outboxWarning,
      lastSyncAt,
      proveedores,
      materiales,
      precios,
      inventario,
      facturas,
      anticipos,
      login,
      logout,
      syncNow,
      changePrice,
      addProvider,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp debe usarse dentro de AppProvider')
  return context
}
