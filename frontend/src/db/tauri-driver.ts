import { invoke } from '@tauri-apps/api/core'
import type { SqlDriver, SqlValue } from './driver'

/**
 * Driver backed by the single serialized SQLite connection in Rust (`db.rs`).
 * Every call lands on the same connection, so BEGIN IMMEDIATE / work / COMMIT
 * cannot be split across pooled connections.
 */
export class TauriSqlDriver implements SqlDriver {
  private constructor() {}

  static async create(): Promise<TauriSqlDriver> {
    return new TauriSqlDriver()
  }

  async execute(sql: string, params: SqlValue[] = []): Promise<number> {
    const affected = await invoke<number>('db_execute', { sql, params })
    return Number(affected ?? 0)
  }

  async query<T = Record<string, SqlValue>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T[]> {
    return invoke<T[]>('db_select', { sql, params })
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    await invoke<void>('db_begin')
    try {
      const result = await work()
      await invoke<void>('db_commit')
      return result
    } catch (error) {
      try {
        await invoke<void>('db_rollback')
      } catch {
        // the original error is the one worth surfacing
      }
      throw error
    }
  }

  async close(): Promise<void> {
    // The Rust-side connection lives for the whole app session.
  }
}
