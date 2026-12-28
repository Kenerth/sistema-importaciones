import type { LocalRepository } from './repository'

export const BACKUP_LAST_PARAM_KEY = 'respaldo_ultimo'
export const BACKUP_RETENTION_DAYS = 30
export const BACKUP_MIN_INTERVAL_MS = 24 * 60 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000
const BACKUP_FILE_PATTERN = /^sistema-(\d{4})-(\d{2})-(\d{2})\.db$/

/** Filesystem operations used by the backup service (Node tests and Tauri adapter). */
export interface BackupFs {
  ensureDir(dir: string): Promise<void>
  exists(dir: string, name: string): Promise<boolean>
  listFiles(dir: string): Promise<string[]>
  removeFile(dir: string, name: string): Promise<void>
  copyFile(sourceDir: string, name: string, destDir: string): Promise<void>
  resolvePath(dir: string, name: string): Promise<string>
}

export interface BackupServiceOptions {
  repository: LocalRepository
  fs: BackupFs
  primaryDir: string
  externalDir?: string | null
  now?: () => Date
  retentionDays?: number
  intervalMs?: number
}

export interface BackupResult {
  fileName: string
  created: boolean
  skipped: boolean
  primaryPath: string
  externalPath: string | null
  externalError: string | null
  removed: string[]
  lastBackupAt: string
}

function datePrefixFrom(value: Date | string): string {
  if (typeof value === 'string') {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/)
    if (match) return match[1]
  }
  const date = value instanceof Date ? value : new Date(value)
  return date.toISOString().slice(0, 10)
}

function dateOnlyMs(value: Date | string): number {
  const prefix = datePrefixFrom(value)
  const [year, month, day] = prefix.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/** `sistema-AAAA-MM-DD.db` using the UTC calendar date. */
export function backupFileName(now: Date | string = new Date()): string {
  return `sistema-${datePrefixFrom(now)}.db`
}

/** Returns the backup file names in `names` that are older than the retention window. */
export function expiredBackupFiles(
  names: string[],
  now: Date | string = new Date(),
  retentionDays: number = BACKUP_RETENTION_DAYS,
): string[] {
  const today = dateOnlyMs(now)
  return names.filter((name) => {
    const match = name.match(BACKUP_FILE_PATTERN)
    if (!match) return false
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const fileDate = Date.UTC(year, month - 1, day)
    if (!Number.isFinite(fileDate)) return false
    const ageDays = Math.floor((today - fileDate) / DAY_MS)
    return ageDays > retentionDays
  })
}

/** Automatic backups run at startup only when at least 24 h passed since the last one. */
export function shouldRunAutomaticBackup(
  lastBackupAt: string | null | undefined,
  now: Date | string = new Date(),
  intervalMs: number = BACKUP_MIN_INTERVAL_MS,
): boolean {
  if (lastBackupAt === null || lastBackupAt === undefined || lastBackupAt.trim() === '') {
    return true
  }
  const lastMs = Date.parse(lastBackupAt)
  const nowMs = (now instanceof Date ? now : new Date(now)).getTime()
  if (!Number.isFinite(lastMs) || !Number.isFinite(nowMs)) return true
  return nowMs - lastMs >= intervalMs
}

export class BackupService {
  private readonly repository: LocalRepository
  private readonly fs: BackupFs
  private readonly primaryDir: string
  private readonly externalDir: string | null
  private readonly now: () => Date
  private readonly retentionDays: number
  private readonly intervalMs: number

  constructor(options: BackupServiceOptions) {
    this.repository = options.repository
    this.fs = options.fs
    this.primaryDir = options.primaryDir
    this.externalDir =
      options.externalDir && options.externalDir.trim() !== '' ? options.externalDir.trim() : null
    this.now = options.now ?? (() => new Date())
    this.retentionDays = options.retentionDays ?? BACKUP_RETENTION_DAYS
    this.intervalMs = options.intervalMs ?? BACKUP_MIN_INTERVAL_MS
  }

  async lastBackupAt(): Promise<string | null> {
    return this.repository.getParametro(BACKUP_LAST_PARAM_KEY)
  }

  async runAutomaticIfDue(): Promise<BackupResult | null> {
    const last = await this.lastBackupAt()
    if (!shouldRunAutomaticBackup(last, this.now(), this.intervalMs)) return null
    return this.runBackup()
  }

  private async cleanupDir(dir: string, now: Date, removed: string[]): Promise<void> {
    let names: string[]
    try {
      names = await this.fs.listFiles(dir)
    } catch {
      return
    }
    for (const name of expiredBackupFiles(names, now, this.retentionDays)) {
      try {
        await this.fs.removeFile(dir, name)
        removed.push(name)
      } catch {
        // A file that cannot be deleted stays on disk; the current backup already succeeded.
      }
    }
  }

  async runBackup(): Promise<BackupResult> {
    const now = this.now()
    const fileName = backupFileName(now)
    const primaryDir = this.primaryDir
    await this.fs.ensureDir(primaryDir)
    const primaryPath = await this.fs.resolvePath(primaryDir, fileName)

    let created = false
    let skipped = false
    if (await this.fs.exists(primaryDir, fileName)) {
      skipped = true
    } else {
      await this.repository.vacuumInto(primaryPath)
      created = true
    }

    let externalPath: string | null = null
    let externalError: string | null = null
    if (this.externalDir !== null) {
      try {
        await this.fs.ensureDir(this.externalDir)
        if (await this.fs.exists(this.externalDir, fileName)) {
          externalPath = await this.fs.resolvePath(this.externalDir, fileName)
        } else {
          await this.fs.copyFile(primaryDir, fileName, this.externalDir)
          externalPath = await this.fs.resolvePath(this.externalDir, fileName)
        }
      } catch {
        externalError =
          'No se pudo copiar al disco externo. Verificá que esté conectado e intentá de nuevo.'
      }
    }

    const removed: string[] = []
    await this.cleanupDir(primaryDir, now, removed)
    if (this.externalDir !== null && externalError === null) {
      await this.cleanupDir(this.externalDir, now, removed)
    }

    const lastBackupAt = now.toISOString()
    await this.repository.setParametro(BACKUP_LAST_PARAM_KEY, lastBackupAt)
    return {
      fileName,
      created,
      skipped,
      primaryPath,
      externalPath,
      externalError,
      removed,
      lastBackupAt,
    }
  }
}
