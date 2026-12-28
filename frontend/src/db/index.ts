export type { SqlDriver, SqlValue } from './driver'
export { createSqlDriver, isTauriRuntime } from './driver'
export { MemorySqlDriver } from './memory-driver'
export { uuidv7 } from './ids'
export { DDL_STATEMENTS } from './schema'
export {
  LocalRepository,
  NumberRangeExhaustedError,
  SIN_NUMEROS_DISPONIBLES,
  type AppendPrecioInput,
  type CounterKey,
  type DispositivoRow,
  type NumberingCounters,
  type NumberingRangeRow,
  type NumberingSerie,
  type OutboxResultEntry,
  type OutboxRow,
  type PrecioRow,
  type PullChange,
  type SaveCompraOptions,
  type SaveVentaOptions,
} from './repository'
export { seedDatabaseIfEmpty } from './seed'

import type { SqlDriver } from './driver'
import { createSqlDriver } from './driver'
import { LocalRepository } from './repository'

export interface OpenLocalDatabaseOptions {
  driver?: SqlDriver
  seed?: boolean
  now?: () => string
}

/** Opens the local database: runs the idempotent migration and seeds an empty database. */
export async function openLocalDatabase(
  options: OpenLocalDatabaseOptions = {},
): Promise<LocalRepository> {
  const driver = options.driver ?? (await createSqlDriver())
  const repository = new LocalRepository(driver)
  await repository.migrate()
  if (options.seed !== false) {
    await repository.seedIfEmpty(options.now ? options.now() : new Date().toISOString())
  }
  return repository
}
