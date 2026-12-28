import { SIN_NUMEROS_DISPONIBLES, type LocalRepository } from '@/db/repository'
import { SESSION_PARAM_KEY } from './constants'

export interface SyncStatus {
  linked: boolean
  online: boolean
  pending: number
  failed: number
  errorCodes: string[]
  warning: string | null
  numberingBlocked: boolean
  numberingWarning: string | null
  lastError: string | null
  lastSyncAt: string | null
}

export interface SyncStatusOptions {
  numberingBlocked?: boolean
  lastError?: string | null
  online?: boolean
  lastSyncAt?: string | null
}

export const EMPTY_SYNC_STATUS: SyncStatus = {
  linked: false,
  online: true,
  pending: 0,
  failed: 0,
  errorCodes: [],
  warning: null,
  numberingBlocked: false,
  numberingWarning: null,
  lastError: null,
  lastSyncAt: null,
}

/** Builds the exact warning copy from the operations that remain in error. */
export function formatOutboxErrorWarning(errorCodes: string[]): string | null {
  const codes = errorCodes.filter((code) => typeof code === 'string' && code.trim() !== '')
  if (codes.length === 0) return null
  if (codes.length === 1) return `1 operación no se pudo sincronizar: ${codes[0]}`
  const unique = Array.from(new Set(codes))
  return `${codes.length} operaciones no se pudieron sincronizar: ${unique.join(', ')}`
}

export async function buildSyncStatus(
  repository: LocalRepository,
  options: SyncStatusOptions = {},
): Promise<SyncStatus> {
  const [outbox, session] = await Promise.all([
    repository.listOutbox(),
    repository.getParametro(SESSION_PARAM_KEY),
  ])
  const failedRows = outbox.filter((row) => row.ultimo_error !== null)
  const errorCodes = failedRows.map((row) => row.ultimo_error as string)
  const numberingBlocked = options.numberingBlocked === true
  return {
    linked: session !== null && session.trim() !== '',
    online: options.online ?? true,
    pending: outbox.length,
    failed: failedRows.length,
    errorCodes,
    warning: formatOutboxErrorWarning(errorCodes),
    numberingBlocked,
    numberingWarning: numberingBlocked ? SIN_NUMEROS_DISPONIBLES : null,
    lastError: options.lastError ?? null,
    lastSyncAt: options.lastSyncAt ?? null,
  }
}
