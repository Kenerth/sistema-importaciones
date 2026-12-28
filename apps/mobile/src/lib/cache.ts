import type { MovimientoAnticipo } from '@sistema/shared'
import type { ProveedorDto, PullChange, PrecioDto } from '../api/types'
import { uuidv7 } from './ids'

export interface CachedSnapshot<T> {
  data: T
  fetchedAt: string
}

export interface OutboxRow {
  opId: string
  entidad: string
  entidadId: string
  operacion: string
  payload: Record<string, unknown>
  creadoEn: string
  intentos: number
  ultimoError: string | null
}

export interface OutboxResultEntry {
  opId: string
  ok: boolean
  error?: string | null
}

export interface CacheDriver {
  initialize(): Promise<void>
  getSnapshot<T>(key: string): Promise<CachedSnapshot<T> | null>
  setSnapshot<T>(key: string, data: T, fetchedAt: string): Promise<void>
  listOutbox(): Promise<OutboxRow[]>
  insertOutbox(row: OutboxRow): Promise<void>
  deleteOutbox(opId: string): Promise<void>
  markOutboxError(opId: string, intentos: number, error: string): Promise<void>
  getState(key: string): Promise<string | null>
  setState(key: string, value: string): Promise<void>
  listAnticipos(): Promise<MovimientoAnticipo[]>
  upsertAnticipos(items: MovimientoAnticipo[]): Promise<void>
  clearAll(): Promise<void>
}

export const CURSOR_STATE_KEY = 'sync_cursor'
export const LAST_SYNC_STATE_KEY = 'last_sync_at'

export interface SnapshotMap {
  proveedores: ProveedorDto[]
  materiales: import('../api/types').MaterialDto[]
  precios: PrecioDto[]
  inventario: import('../api/types').InventarioDto[]
  facturas: import('../api/types').FacturaDto[]
}

export type SnapshotKey = keyof SnapshotMap

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function toMovimientoAnticipo(payload: unknown): MovimientoAnticipo | null {
  if (!isRecord(payload)) return null
  const id = nonEmptyString(payload.id)
  const clienteId = nonEmptyString(payload.proveedorId) ?? nonEmptyString(payload.clienteId)
  const fecha = nonEmptyString(payload.fecha)
  const tipo = payload.tipo
  const montoRaw = payload.montoCentavos
  const montoCentavos =
    typeof montoRaw === 'number' ? montoRaw : typeof montoRaw === 'string' ? Number(montoRaw) : NaN
  if (
    !id ||
    !clienteId ||
    !fecha ||
    (tipo !== 'entrega' && tipo !== 'aplicacion' && tipo !== 'reverso') ||
    !Number.isInteger(montoCentavos)
  ) {
    return null
  }
  const nota = nonEmptyString(payload.nota)
  return {
    id,
    clienteId,
    fecha,
    tipo,
    montoCentavos,
    ...(nota ? { nota } : {}),
  }
}

/**
 * Local offline store shared by the screens and the sync engine.
 * Snapshots hold the last server version of each allowed read (with its fetch time for the
 * «sin conexión, datos de hace X» notice); the outbox queues allowed mobile writes.
 */
export class OfflineStore {
  constructor(
    private readonly driver: CacheDriver,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async initialize(): Promise<void> {
    await this.driver.initialize()
  }

  async getSnapshot<K extends SnapshotKey>(key: K): Promise<CachedSnapshot<SnapshotMap[K]> | null>
  async getSnapshot<T>(key: string): Promise<CachedSnapshot<T> | null>
  async getSnapshot<T>(key: string): Promise<CachedSnapshot<T> | null> {
    return this.driver.getSnapshot<T>(key)
  }

  async setSnapshot<K extends SnapshotKey>(
    key: K,
    data: SnapshotMap[K],
    fetchedAt?: string,
  ): Promise<void>
  async setSnapshot<T>(key: string, data: T, fetchedAt?: string): Promise<void>
  async setSnapshot<T>(key: string, data: T, fetchedAt?: string): Promise<void> {
    await this.driver.setSnapshot(key, data, fetchedAt ?? this.now().toISOString())
  }

  async getCursor(): Promise<number> {
    const raw = await this.driver.getState(CURSOR_STATE_KEY)
    const parsed = raw ? Number(raw) : 0
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0
  }

  async setCursor(cursor: number): Promise<void> {
    await this.driver.setState(CURSOR_STATE_KEY, String(Math.max(0, Math.trunc(cursor))))
  }

  async getLastSyncAt(): Promise<string | null> {
    return this.driver.getState(LAST_SYNC_STATE_KEY)
  }

  async setLastSyncAt(iso: string): Promise<void> {
    await this.driver.setState(LAST_SYNC_STATE_KEY, iso)
  }

  async listOutbox(): Promise<OutboxRow[]> {
    return this.driver.listOutbox()
  }

  async pendingErrorCodes(): Promise<string[]> {
    const rows = await this.driver.listOutbox()
    return rows
      .map((row) => row.ultimoError)
      .filter((code): code is string => typeof code === 'string' && code.trim() !== '')
  }

  async resolveOutboxResults(entries: OutboxResultEntry[]): Promise<void> {
    const rows = await this.driver.listOutbox()
    const byId = new Map(rows.map((row) => [row.opId, row]))
    for (const entry of entries) {
      const row = byId.get(entry.opId)
      if (!row) continue
      if (entry.ok) {
        await this.driver.deleteOutbox(entry.opId)
      } else {
        const error = nonEmptyString(entry.error) ?? 'ERROR_DESCONOCIDO'
        await this.driver.markOutboxError(entry.opId, row.intentos + 1, error)
      }
    }
  }

  async enqueuePriceChange(input: {
    clienteId: string
    materialId: string
    precioCentavos: number
    motivo?: string
  }): Promise<OutboxRow> {
    const nowIso = this.now().toISOString()
    const id = uuidv7()
    const opId = uuidv7()
    const payload: Record<string, unknown> = {
      id,
      clienteId: input.clienteId,
      materialId: input.materialId,
      precioCentavos: input.precioCentavos,
      vigenteDesde: nowIso,
    }
    if (input.motivo && input.motivo.trim() !== '') payload.motivo = input.motivo.trim()
    const row: OutboxRow = {
      opId,
      entidad: 'precio',
      entidadId: id,
      operacion: 'upsert',
      payload,
      creadoEn: nowIso,
      intentos: 0,
      ultimoError: null,
    }
    await this.driver.insertOutbox(row)

    const cached = await this.driver.getSnapshot<PrecioDto[]>('precios')
    if (cached) {
      const optimistic: PrecioDto = {
        id,
        clienteId: input.clienteId,
        materialId: input.materialId,
        precioCentavos: input.precioCentavos,
        vigenteDesde: nowIso,
        motivo: input.motivo?.trim() || null,
      }
      await this.driver.setSnapshot('precios', [...cached.data, optimistic], cached.fetchedAt)
    }
    return row
  }

  async enqueueNewProvider(input: { nombre: string }): Promise<{ row: OutboxRow; id: string }> {
    const nowIso = this.now().toISOString()
    const id = uuidv7()
    const opId = uuidv7()
    const payload: Record<string, unknown> = { id, nombre: input.nombre.trim() }
    const row: OutboxRow = {
      opId,
      entidad: 'proveedor',
      entidadId: id,
      operacion: 'upsert',
      payload,
      creadoEn: nowIso,
      intentos: 0,
      ultimoError: null,
    }
    await this.driver.insertOutbox(row)

    const cached = await this.driver.getSnapshot<ProveedorDto[]>('proveedores')
    if (cached) {
      const optimistic: ProveedorDto = {
        id,
        nombre: input.nombre.trim(),
        esGeneral: false,
        esSucursal: false,
        telefono: null,
        notas: null,
        activo: true,
        creadoEn: nowIso,
      }
      await this.driver.setSnapshot('proveedores', [...cached.data, optimistic], cached.fetchedAt)
    }
    return { row, id }
  }

  /** Applies sync pull changes relevant to the mobile read model (advance movements). */
  async applyPullChanges(changes: PullChange[]): Promise<void> {
    const movimientos: MovimientoAnticipo[] = []
    for (const change of changes) {
      if (change.operacion !== 'upsert') continue
      if (change.entidad === 'movimiento_anticipo' || change.entidad === 'anticipo') {
        const movimiento = toMovimientoAnticipo(change.payload)
        if (movimiento) movimientos.push(movimiento)
      }
    }
    if (movimientos.length > 0) await this.driver.upsertAnticipos(movimientos)
  }

  async listAnticipos(): Promise<MovimientoAnticipo[]> {
    return this.driver.listAnticipos()
  }

  /** Logout wipes the local cache of the user: snapshots, outbox, movements and cursors. */
  async clearCache(): Promise<void> {
    await this.driver.clearAll()
  }
}
