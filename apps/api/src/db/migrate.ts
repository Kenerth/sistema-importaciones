import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { fileURLToPath } from 'node:url'
import type { Db } from './db.js'

/** Carpeta de migraciones versionadas: `apps/api/drizzle` (misma profundidad en `src/` y `dist/`). */
export const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url))

export async function runMigrations(db: Db, folder: string = migrationsFolder): Promise<void> {
  await migrate(db, { migrationsFolder: folder })
}
