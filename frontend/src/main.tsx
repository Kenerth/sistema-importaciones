import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/global.css'
import App from '@/App'
import { StoreProvider } from '@/context/store'
import { BackupProvider } from '@/context/BackupProvider'
import type { AppState } from '@/data/mock'
import {
  isTauriRuntime,
  openLocalDatabase,
  type LocalRepository,
  type NumberingRangeRow,
} from '@/db'
import { BACKUP_LAST_PARAM_KEY, BackupService } from '@/db/backup'
import { createTauriBackupFs } from '@/db/backup-tauri'
import { SESSION_PARAM_KEY } from '@/sync'

const raiz = document.getElementById('root')
if (!raiz) throw new Error('Falta el nodo #root en index.html')

interface BackupBoot {
  service: BackupService | null
  available: boolean
  lastBackupAt: string | null
  initialError: string | null
  initialMessage: string | null
}

function envString(name: string): string | null {
  const meta = import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  const raw = meta.env?.[name]
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null
}

async function prepareBackup(repository: LocalRepository): Promise<BackupBoot> {
  const available = isTauriRuntime()
  const boot: BackupBoot = {
    service: null,
    available,
    lastBackupAt: null,
    initialError: null,
    initialMessage: null,
  }
  try {
    boot.lastBackupAt = await repository.getParametro(BACKUP_LAST_PARAM_KEY)
  } catch {
    boot.lastBackupAt = null
  }
  if (!available) return boot
  try {
    const fs = createTauriBackupFs()
    const primaryDir = envString('VITE_BACKUP_DIR') ?? (await fs.defaultDir())
    const externalDir = envString('VITE_BACKUP_EXTERNAL_DIR')
    const service = new BackupService({ repository, fs, primaryDir, externalDir })
    boot.service = service
    try {
      const auto = await service.runAutomaticIfDue()
      if (auto) {
        boot.lastBackupAt = auto.lastBackupAt
        boot.initialMessage = auto.skipped
          ? `Ya existe el respaldo de hoy: ${auto.fileName}`
          : `Respaldo guardado: ${auto.fileName}`
        if (auto.externalError) boot.initialError = auto.externalError
      }
    } catch (error) {
      console.error('No se pudo hacer el respaldo automático', error)
      const detail = error instanceof Error ? error.message : String(error)
      boot.initialError = `No se pudo hacer el respaldo automático: ${detail}`
    }
    return boot
  } catch (error) {
    console.error('No se pudo preparar el respaldo local', error)
    const detail = error instanceof Error ? error.message : String(error)
    boot.initialError = `No se pudo preparar el respaldo local: ${detail}`
    return boot
  }
}

async function iniciar() {
  let repository: LocalRepository | null = null
  let initialState: AppState | undefined
  let initialRanges: NumberingRangeRow[] = []
  let initialLinked = false
  try {
    repository = await openLocalDatabase()
    initialState = await repository.loadState()
    initialRanges = await repository.listNumberingRanges()
    const session = await repository.getParametro(SESSION_PARAM_KEY)
    initialLinked = session !== null && session.trim() !== ''
  } catch (error) {
    console.error('No se pudo abrir la base local SQLite', error)
  }

  const backup: BackupBoot = repository
    ? await prepareBackup(repository)
    : {
        service: null,
        available: isTauriRuntime(),
        lastBackupAt: null,
        initialError: null,
        initialMessage: null,
      }

  createRoot(raiz as HTMLElement).render(
    <StrictMode>
      <StoreProvider
        initialState={initialState}
        repository={repository}
        initialRanges={initialRanges}
        initialLinked={initialLinked}
      >
        <BackupProvider
          service={backup.service}
          available={backup.available}
          lastBackupAt={backup.lastBackupAt}
          initialError={backup.initialError}
          initialMessage={backup.initialMessage}
        >
          <App />
        </BackupProvider>
      </StoreProvider>
    </StrictMode>,
  )
}

void iniciar()
