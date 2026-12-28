import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { SqlDriver, SqlValue } from './driver'

/** Test-only driver on Node's built-in SQLite (no external dependency). */
export class NodeSqliteDriver implements SqlDriver {
  private readonly db: DatabaseSync

  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA foreign_keys = ON')
  }

  async execute(sql: string, params: SqlValue[] = []): Promise<number> {
    const statement = this.db.prepare(sql)
    const result = statement.run(...(params as SQLInputValue[]))
    return Number(result.changes)
  }

  async query<T = Record<string, SqlValue>>(
    sql: string,
    params: SqlValue[] = [],
  ): Promise<T[]> {
    const statement = this.db.prepare(sql)
    return statement.all(...(params as SQLInputValue[])) as T[]
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    this.db.exec('BEGIN')
    try {
      const result = await work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  async close(): Promise<void> {
    this.db.close()
  }
}
