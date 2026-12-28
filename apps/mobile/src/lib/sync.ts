import { ApiError } from '../api/client'
import type {
  FacturaDto,
  InventarioDto,
  MaterialDto,
  PrecioDto,
  ProveedorDto,
  PullChange,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  SyncPushResult,
} from '../api/types'
import type { OfflineStore, OutboxResultEntry, OutboxRow } from './cache'
import { formatOutboxErrorWarning } from './notices'

export const MAX_PUSH_BATCH = 200

export interface SyncApi {
  pushSync(body: SyncPushRequest): Promise<SyncPushResponse>
  pullSync(cursor: number): Promise<SyncPullResponse>
  getProveedores(incluirSucursal?: boolean): Promise<ProveedorDto[]>
  getMateriales(): Promise<MaterialDto[]>
  getPrecios(): Promise<PrecioDto[]>
  getInventario(): Promise<InventarioDto[]>
  getFacturas(): Promise<FacturaDto[]>
}

export interface SyncEngineOptions {
  api: SyncApi
  store: OfflineStore
  now?: () => Date
  batchSize?: number
}

export interface PushSummary {
  batches: number
  sent: number
  applied: number
  failed: number
  errors: Array<{ opId: string; code: string; message: string }>
}

export interface PullSummary {
  pages: number
  applied: number
  cursor: number
}

export interface SyncResult {
  online: boolean
  pushed: PushSummary
  pulled: PullSummary | null
  refreshedAt: string | null
  warning: string | null
  error: { code: string; message: string } | null
  errors: Array<{ opId: string; code: string; message: string }>
}

function normalizePushResults(response: SyncPushResponse): SyncPushResult[] {
  if (Array.isArray(response.resultados)) return response.resultados
  if (Array.isArray(response.results)) return response.results
  return []
}

function buildEntries(
  chunk: OutboxRow[],
  results: SyncPushResult[],
): { entries: OutboxResultEntry[]; errors: PushSummary['errors'] } {
  const entries: OutboxResultEntry[] = []
  const errors: PushSummary['errors'] = []
  chunk.forEach((row, index) => {
    const match =
      results.find((result) => (result.opId ?? result.op_id) === row.opId) ?? results[index]
    if (!match) {
      entries.push({ opId: row.opId, ok: false, error: 'SIN_RESPUESTA' })
      errors.push({
        opId: row.opId,
        code: 'SIN_RESPUESTA',
        message: 'El servidor no respondió por esta operación',
      })
      return
    }
    const ok = match.ok === true || match.status === 'ok' || match.estado === 'ok'
    if (ok) {
      entries.push({ opId: row.opId, ok: true })
      return
    }
    const code = match.code ?? match.message ?? 'ERROR_DESCONOCIDO'
    const message = match.message ?? code
    entries.push({ opId: row.opId, ok: false, error: code })
    errors.push({ opId: row.opId, code, message })
  })
  return { entries, errors }
}

export class SyncEngine {
  private readonly api: SyncApi
  private readonly store: OfflineStore
  private readonly now: () => Date
  private readonly batchSize: number

  constructor(options: SyncEngineOptions) {
    this.api = options.api
    this.store = options.store
    this.now = options.now ?? (() => new Date())
    const requested = options.batchSize ?? MAX_PUSH_BATCH
    this.batchSize = Math.max(1, Math.min(MAX_PUSH_BATCH, Math.trunc(requested)))
  }

  private async pushOutbox(): Promise<PushSummary> {
    const rows = await this.store.listOutbox()
    const summary: PushSummary = {
      batches: 0,
      sent: 0,
      applied: 0,
      failed: 0,
      errors: [],
    }
    for (let start = 0; start < rows.length; start += this.batchSize) {
      const chunk = rows.slice(start, start + this.batchSize)
      const response = await this.api.pushSync({
        opIds: chunk.map((row) => row.opId),
        operaciones: chunk.map((row) => ({
          entidad: row.entidad,
          entidadId: row.entidadId,
          operacion: row.operacion,
          payload: row.payload,
        })),
      })
      const { entries, errors } = buildEntries(chunk, normalizePushResults(response))
      await this.store.resolveOutboxResults(entries)
      summary.batches += 1
      summary.sent += chunk.length
      summary.applied += entries.filter((entry) => entry.ok).length
      summary.failed += entries.filter((entry) => !entry.ok).length
      summary.errors.push(...errors)
    }
    return summary
  }

  private async pullChanges(): Promise<PullSummary> {
    let cursor = await this.store.getCursor()
    let pages = 0
    let applied = 0
    for (;;) {
      const response = await this.api.pullSync(cursor)
      const cambios: PullChange[] = Array.isArray(response.cambios) ? response.cambios : []
      await this.store.applyPullChanges(cambios)
      const nextCursor =
        typeof response.cursor === 'number' &&
        Number.isInteger(response.cursor) &&
        response.cursor >= 0
          ? response.cursor
          : cursor
      await this.store.setCursor(nextCursor)
      applied += cambios.length
      pages += 1
      const progressed = nextCursor > cursor
      cursor = nextCursor
      if (response.hayMas !== true || cambios.length === 0 || !progressed) break
    }
    return { pages, applied, cursor }
  }

  private async refreshSnapshots(nowIso: string): Promise<void> {
    const [proveedores, materiales, precios, inventario, facturas] = await Promise.all([
      this.api.getProveedores(true),
      this.api.getMateriales(),
      this.api.getPrecios(),
      this.api.getInventario(),
      this.api.getFacturas(),
    ])
    await this.store.setSnapshot('proveedores', proveedores, nowIso)
    await this.store.setSnapshot('materiales', materiales, nowIso)
    await this.store.setSnapshot('precios', precios, nowIso)
    await this.store.setSnapshot('inventario', inventario, nowIso)
    await this.store.setSnapshot('facturas', facturas, nowIso)
    await this.store.setLastSyncAt(nowIso)
  }

  async sync(): Promise<SyncResult> {
    const emptyPush: PushSummary = { batches: 0, sent: 0, applied: 0, failed: 0, errors: [] }
    let pushed = emptyPush
    try {
      pushed = await this.pushOutbox()
      const pulled = await this.pullChanges()
      const nowIso = this.now().toISOString()
      await this.refreshSnapshots(nowIso)
      const warning = formatOutboxErrorWarning(await this.store.pendingErrorCodes())
      return {
        online: true,
        pushed,
        pulled,
        refreshedAt: nowIso,
        warning,
        error: null,
        errors: pushed.errors,
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SIN_CONEXION') {
        return {
          online: false,
          pushed,
          pulled: null,
          refreshedAt: null,
          warning: null,
          error: { code: error.code, message: error.message },
          errors: pushed.errors,
        }
      }
      const apiError =
        error instanceof ApiError
          ? { code: error.code, message: error.message }
          : { code: 'ERROR_DESCONOCIDO', message: 'No se pudo sincronizar con el servidor' }
      return {
        online: true,
        pushed,
        pulled: null,
        refreshedAt: null,
        warning: null,
        error: apiError,
        errors: pushed.errors,
      }
    }
  }
}
