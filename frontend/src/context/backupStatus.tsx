import { createContext, useContext } from 'react'

export interface BackupStatusApi {
  available: boolean
  lastBackupAt: string | null
  busy: boolean
  message: string | null
  error: string | null
  backupNow: () => Promise<void>
}

export const BackupStatusContext = createContext<BackupStatusApi | null>(null)

export function useBackupStatus(): BackupStatusApi {
  const ctx = useContext(BackupStatusContext)
  if (!ctx) throw new Error('useBackupStatus debe usarse dentro de BackupProvider')
  return ctx
}
