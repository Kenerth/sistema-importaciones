import { useState, type ReactNode } from 'react'
import type { BackupService } from '@/db/backup'
import { BackupStatusContext } from './backupStatus'

export const BACKUP_DESKTOP_ONLY_MESSAGE =
  'Los respaldos solo están disponibles en la app de escritorio.'

interface BackupProviderProps {
  children: ReactNode
  service: BackupService | null
  available: boolean
  lastBackupAt: string | null
  initialError?: string | null
  initialMessage?: string | null
}

export function BackupProvider({
  children,
  service,
  available,
  lastBackupAt: initialLastBackupAt,
  initialError = null,
  initialMessage = null,
}: BackupProviderProps) {
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(initialLastBackupAt)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(initialMessage)
  const [error, setError] = useState<string | null>(initialError)

  async function backupNow(): Promise<void> {
    if (!service || !available) {
      setMessage(null)
      setError(BACKUP_DESKTOP_ONLY_MESSAGE)
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const result = await service.runBackup()
      setLastBackupAt(result.lastBackupAt)
      if (result.skipped) {
        setMessage(`Ya existe el respaldo de hoy: ${result.fileName}`)
      } else {
        setMessage(`Respaldo guardado: ${result.fileName}`)
      }
      if (result.externalError) setError(result.externalError)
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause)
      setError(`No se pudo hacer el respaldo: ${detail}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <BackupStatusContext.Provider
      value={{ available, lastBackupAt, busy, message, error, backupNow }}
    >
      {children}
    </BackupStatusContext.Provider>
  )
}
