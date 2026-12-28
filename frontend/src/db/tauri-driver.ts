import type { SqlDriver, SqlValue } from './driver'

interface TauriDatabase {
  execute(sql: string, values?: unknown[]): Promise<unknown>
  select<T>(sql: string, values?: unknown[]): Promise<T>
  close(): Promise<unknown>
}

/** Driver backed by `tauri-plugin-sql` (SQLite inside the desktop app). */
export class TauriSqlDriver implements SqlDriver {
  private constructor(private readonly db: TauriDatabase) {}

  static async create(path = 'sqlite:recicladora.db'): Promise<TauriSqlDriver> {
    const mod = await import('@tauri-apps/plugin-sql')
    const Database = mod.default
    const db = await Database.load(path)
    return new TauriSqlDriver(db as unknown as TauriDatabase)
  }

  async execute(sql: string, params: SqlValue[] = []): Promise<number> {
    const result = await this.db.execute(sql, params)
    if (result && typeof result === 'object' && 'rowsAffected' in result) {
      return Number((result as { rowsAffected?: number }).rowsAffected ?? 0)
    }
    return 0
  }

  async query<T = Record<string, SqlValue>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T[]> {
    return this.db.select<T[]>(sql, params)
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    await this.db.execute('BEGIN IMMEDIATE')
    try {
      const result = await work()
      await this.db.execute('COMMIT')
      return result
    } catch (error) {
      try {
        await this.db.execute('ROLLBACK')
      } catch {
        // the original error is the one worth surfacing
      }
      throw error
    }
  }

  async close(): Promise<void> {
    await this.db.close()
  }
}
