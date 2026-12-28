import { createContext, useContext } from 'react'
import type { NumberingSerie, SyncStatus } from '@/sync'

export interface SyncStatusApi {
  status: SyncStatus
  syncing: boolean
  syncNow: () => Promise<void>
  refreshStatus: () => Promise<void>
  setNumberingBlocked: (blocked: boolean) => void
  reserveRange: (serie: NumberingSerie, cantidad?: number) => Promise<void>
}

export const SyncStatusContext = createContext<SyncStatusApi | null>(null)

export function useSyncStatus(): SyncStatusApi {
  const ctx = useContext(SyncStatusContext)
  if (!ctx) throw new Error('useSyncStatus debe usarse dentro de StoreProvider')
  return ctx
}
