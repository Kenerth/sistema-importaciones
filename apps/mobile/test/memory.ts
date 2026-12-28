import type { CacheDriver, CachedSnapshot, OutboxRow } from '../src/lib/cache'
import type { MovimientoAnticipo } from '@sistema/shared'
import type { SessionTokens, TokenStorage } from '../src/api/tokenStorage'

export class MemoryTokenStorage implements TokenStorage {
  private session: SessionTokens | null = null

  async load(): Promise<SessionTokens | null> {
    return this.session === null ? null : { ...this.session, usuario: { ...this.session.usuario } }
  }

  async save(tokens: SessionTokens): Promise<void> {
    this.session = { ...tokens, usuario: { ...tokens.usuario } }
  }

  async clear(): Promise<void> {
    this.session = null
  }

  peek(): SessionTokens | null {
    return this.session
  }
}

export class MemoryCacheDriver implements CacheDriver {
  readonly snapshots = new Map<string, CachedSnapshot<unknown>>()
  readonly outbox = new Map<string, OutboxRow>()
  readonly state = new Map<string, string>()
  readonly anticipos = new Map<string, MovimientoAnticipo>()
  initialized = false

  async initialize(): Promise<void> {
    this.initialized = true
  }

  async getSnapshot<T>(key: string): Promise<CachedSnapshot<T> | null> {
    const found = this.snapshots.get(key)
    return found ? { data: found.data as T, fetchedAt: found.fetchedAt } : null
  }

  async setSnapshot<T>(key: string, data: T, fetchedAt: string): Promise<void> {
    this.snapshots.set(key, { data, fetchedAt })
  }

  async listOutbox(): Promise<OutboxRow[]> {
    return [...this.outbox.values()]
      .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.opId.localeCompare(b.opId))
      .map((row) => ({ ...row, payload: { ...row.payload } }))
  }

  async insertOutbox(row: OutboxRow): Promise<void> {
    this.outbox.set(row.opId, { ...row, payload: { ...row.payload } })
  }

  async deleteOutbox(opId: string): Promise<void> {
    this.outbox.delete(opId)
  }

  async markOutboxError(opId: string, intentos: number, error: string): Promise<void> {
    const row = this.outbox.get(opId)
    if (row) this.outbox.set(opId, { ...row, intentos, ultimoError: error })
  }

  async getState(key: string): Promise<string | null> {
    return this.state.get(key) ?? null
  }

  async setState(key: string, value: string): Promise<void> {
    this.state.set(key, value)
  }

  async listAnticipos(): Promise<MovimientoAnticipo[]> {
    return [...this.anticipos.values()].map((item) => ({ ...item }))
  }

  async upsertAnticipos(items: MovimientoAnticipo[]): Promise<void> {
    for (const item of items) this.anticipos.set(item.id, { ...item })
  }

  async clearAll(): Promise<void> {
    this.snapshots.clear()
    this.outbox.clear()
    this.state.clear()
    this.anticipos.clear()
  }
}
