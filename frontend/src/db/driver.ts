export type SqlValue = string | number | null

/**
 * Minimal SQL surface shared by the Tauri plugin, the Node tests and the in-browser
 * fallback. Queries use positional `?` placeholders so the same SQL runs everywhere.
 */
export interface SqlDriver {
  /** Runs a statement and returns the number of affected rows. */
  execute(sql: string, params?: SqlValue[]): Promise<number>
  query<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): Promise<T[]>
  transaction<T>(work: () => Promise<T>): Promise<T>
  close(): Promise<void>
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  )
}

export async function createSqlDriver(): Promise<SqlDriver> {
  if (isTauriRuntime()) {
    const { TauriSqlDriver } = await import('./tauri-driver')
    return TauriSqlDriver.create()
  }
  const { MemorySqlDriver } = await import('./memory-driver')
  return new MemorySqlDriver()
}
