import * as SQLite from 'expo-sqlite'
import type { MovimientoAnticipo } from '@sistema/shared'
import type { CacheDriver, CachedSnapshot, OutboxRow } from '../lib/cache'

const DDL = `
CREATE TABLE IF NOT EXISTS snapshot (
  key TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  op_id TEXT PRIMARY KEY NOT NULL,
  entidad TEXT NOT NULL,
  entidad_id TEXT NOT NULL,
  operacion TEXT NOT NULL,
  payload TEXT NOT NULL,
  creado_en TEXT NOT NULL,
  intentos INTEGER NOT NULL DEFAULT 0,
  ultimo_error TEXT
);
CREATE TABLE IF NOT EXISTS anticipo (
  id TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`

interface SnapshotRow {
  payload: string
  fetched_at: string
}

interface OutboxDbRow {
  op_id: string
  entidad: string
  entidad_id: string
  operacion: string
  payload: string
  creado_en: string
  intentos: number
  ultimo_error: string | null
}

interface AnticipoRow {
  payload: string
}

interface StateRow {
  value: string
}

/** expo-sqlite implementation of the offline cache and outbox queue. */
export class SqliteCacheDriver implements CacheDriver {
  private dbPromise: Promise<SQLite.SQLiteDatabase> | null = null

  constructor(private readonly databaseName = 'sistema-mobile.db') {}

  private getDb(): Promise<SQLite.SQLiteDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = (async () => {
        const db = await SQLite.openDatabaseAsync(this.databaseName)
        await db.execAsync(DDL)
        return db
      })()
    }
    return this.dbPromise
  }

  async initialize(): Promise<void> {
    await this.getDb()
  }

  async getSnapshot<T>(key: string): Promise<CachedSnapshot<T> | null> {
    const db = await this.getDb()
    const row = await db.getFirstAsync<SnapshotRow>(
      'SELECT payload, fetched_at FROM snapshot WHERE key = ?',
      [key],
    )
    if (!row) return null
    try {
      return { data: JSON.parse(row.payload) as T, fetchedAt: row.fetched_at }
    } catch {
      return null
    }
  }

  async setSnapshot<T>(key: string, data: T, fetchedAt: string): Promise<void> {
    const db = await this.getDb()
    await db.runAsync(
      `INSERT INTO snapshot (key, payload, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
      [key, JSON.stringify(data), fetchedAt],
    )
  }

  async listOutbox(): Promise<OutboxRow[]> {
    const db = await this.getDb()
    const rows = await db.getAllAsync<OutboxDbRow>(
      `SELECT op_id, entidad, entidad_id, operacion, payload, creado_en, intentos, ultimo_error
       FROM outbox ORDER BY creado_en ASC, op_id ASC`,
    )
    return rows.map((row) => ({
      opId: row.op_id,
      entidad: row.entidad,
      entidadId: row.entidad_id,
      operacion: row.operacion,
      payload: JSON.parse(row.payload) as Record<string, unknown>,
      creadoEn: row.creado_en,
      intentos: row.intentos,
      ultimoError: row.ultimo_error,
    }))
  }

  async insertOutbox(row: OutboxRow): Promise<void> {
    const db = await this.getDb()
    await db.runAsync(
      `INSERT OR REPLACE INTO outbox
       (op_id, entidad, entidad_id, operacion, payload, creado_en, intentos, ultimo_error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.opId,
        row.entidad,
        row.entidadId,
        row.operacion,
        JSON.stringify(row.payload),
        row.creadoEn,
        row.intentos,
        row.ultimoError,
      ],
    )
  }

  async deleteOutbox(opId: string): Promise<void> {
    const db = await this.getDb()
    await db.runAsync('DELETE FROM outbox WHERE op_id = ?', [opId])
  }

  async markOutboxError(opId: string, intentos: number, error: string): Promise<void> {
    const db = await this.getDb()
    await db.runAsync('UPDATE outbox SET intentos = ?, ultimo_error = ? WHERE op_id = ?', [
      intentos,
      error,
      opId,
    ])
  }

  async getState(key: string): Promise<string | null> {
    const db = await this.getDb()
    const row = await db.getFirstAsync<StateRow>('SELECT value FROM app_state WHERE key = ?', [
      key,
    ])
    return row?.value ?? null
  }

  async setState(key: string, value: string): Promise<void> {
    const db = await this.getDb()
    await db.runAsync(
      `INSERT INTO app_state (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    )
  }

  async listAnticipos(): Promise<MovimientoAnticipo[]> {
    const db = await this.getDb()
    const rows = await db.getAllAsync<AnticipoRow>('SELECT payload FROM anticipo ORDER BY id ASC')
    const result: MovimientoAnticipo[] = []
    for (const row of rows) {
      try {
        result.push(JSON.parse(row.payload) as MovimientoAnticipo)
      } catch {
        // Skip malformed cached rows instead of breaking the cached read.
      }
    }
    return result
  }

  async upsertAnticipos(items: MovimientoAnticipo[]): Promise<void> {
    const db = await this.getDb()
    for (const item of items) {
      await db.runAsync(
        `INSERT INTO anticipo (id, payload) VALUES (?, ?)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`,
        [item.id, JSON.stringify(item)],
      )
    }
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb()
    await db.execAsync(
      'DELETE FROM snapshot; DELETE FROM outbox; DELETE FROM anticipo; DELETE FROM app_state;',
    )
  }
}
