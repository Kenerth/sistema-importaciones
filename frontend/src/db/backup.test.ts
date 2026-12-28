import { afterEach, describe, expect, it } from 'vitest'
import { constants as fsConstants } from 'node:fs'
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { NodeSqliteDriver } from './node-driver'
import { LocalRepository } from './repository'
import {
  BACKUP_LAST_PARAM_KEY,
  BackupService,
  backupFileName,
  expiredBackupFiles,
  shouldRunAutomaticBackup,
  type BackupFs,
} from './backup'

const FIXED_NOW = '2026-11-15T12:00:00.000Z'

const drivers: Array<{ close: () => Promise<void> }> = []
const tempDirs: string[] = []

afterEach(async () => {
  while (drivers.length > 0) {
    const driver = drivers.pop()
    await driver?.close()
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) await rm(dir, { recursive: true, force: true })
  }
})

async function openSeeded() {
  const driver = new NodeSqliteDriver(':memory:')
  drivers.push(driver)
  const repo = new LocalRepository(driver)
  await repo.migrate()
  await repo.seedIfEmpty(FIXED_NOW)
  return { driver, repo }
}

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'recicladora-backup-'))
  tempDirs.push(dir)
  return dir
}

function nodeBackupFs(): BackupFs {
  return {
    async ensureDir(dir) {
      await mkdir(dir, { recursive: true })
    },
    async exists(dir, name) {
      try {
        await access(path.join(dir, name))
        return true
      } catch {
        return false
      }
    },
    async listFiles(dir) {
      try {
        const entries = await readdir(dir, { withFileTypes: true })
        return entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw error
      }
    },
    async removeFile(dir, name) {
      await rm(path.join(dir, name), { force: true })
    },
    async copyFile(sourceDir, name, destDir) {
      await mkdir(destDir, { recursive: true })
      await copyFile(path.join(sourceDir, name), path.join(destDir, name), fsConstants.COPYFILE_EXCL)
    },
    async resolvePath(dir, name) {
      return path.join(dir, name)
    },
  }
}

async function existsOnDisk(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

describe('backup naming and retention rules', () => {
  it('names backups by date and purges files older than 30 days only', () => {
    expect(backupFileName(new Date('2026-12-28T15:30:00.000Z'))).toBe('sistema-2026-12-28.db')
    expect(backupFileName('2026-01-05T00:00:00.000Z')).toBe('sistema-2026-01-05.db')

    const files = [
      'sistema-2026-01-01.db',
      'sistema-2026-01-02.db',
      'sistema-2026-01-31.db',
      'notas.txt',
      'sistema-2026-02-01.db',
    ]
    expect(
      expiredBackupFiles(files, '2026-02-01T12:00:00.000Z', 30),
    ).toEqual(['sistema-2026-01-01.db'])
  })

  it('gates automatic backups to at least 24 hours since the last one', () => {
    expect(shouldRunAutomaticBackup(null, '2026-02-01T12:00:00.000Z')).toBe(true)
    expect(shouldRunAutomaticBackup('', '2026-02-01T12:00:00.000Z')).toBe(true)
    expect(shouldRunAutomaticBackup('2026-02-01T12:00:00.000Z', '2026-02-01T12:00:00.000Z')).toBe(
      false,
    )
    expect(shouldRunAutomaticBackup('2026-02-01T12:00:00.000Z', '2026-02-02T11:59:59.000Z')).toBe(
      false,
    )
    expect(shouldRunAutomaticBackup('2026-02-01T12:00:00.000Z', '2026-02-02T12:00:00.000Z')).toBe(
      true,
    )
    expect(shouldRunAutomaticBackup('2026-02-01T12:00:00.000Z', '2026-02-02T12:00:01.000Z')).toBe(
      true,
    )
  })
})

describe('local SQLite backup', () => {
  it('writes a consistent VACUUM INTO copy, records the date and never overwrites it', async () => {
    const { driver, repo } = await openSeeded()
    const root = await tempDir()
    const primaryDir = path.join(root, 'respaldos')
    const nowIso = '2026-12-28T10:00:00.000Z'
    const service = new BackupService({
      repository: repo,
      fs: nodeBackupFs(),
      primaryDir,
      now: () => new Date(nowIso),
    })

    const result = await service.runBackup()
    expect(result.fileName).toBe('sistema-2026-12-28.db')
    expect(result.created).toBe(true)
    expect(result.skipped).toBe(false)
    expect(result.primaryPath).toBe(path.join(primaryDir, 'sistema-2026-12-28.db'))
    expect(result.externalPath).toBeNull()
    expect(result.externalError).toBeNull()
    expect(await repo.getParametro(BACKUP_LAST_PARAM_KEY)).toBe(nowIso)

    const backupPath = result.primaryPath
    const backupDriver = new NodeSqliteDriver(backupPath)
    drivers.push(backupDriver)
    const materials = await backupDriver.query<{ nombre: string }>('SELECT nombre FROM material')
    expect(materials).toHaveLength(13)

    const before = await readFile(backupPath)

    // New data after the first backup must not leak into it on a second run the same day.
    await driver.execute(
      'INSERT INTO material (id, codigo, nombre, unidad, activo) VALUES (?, ?, ?, ?, ?)',
      ['m-marker', 'MRK', 'Marcador', 'kg', 1],
    )
    const second = await service.runBackup()
    expect(second.created).toBe(false)
    expect(second.skipped).toBe(true)
    expect(second.fileName).toBe('sistema-2026-12-28.db')
    expect(await readFile(backupPath)).toEqual(before)

    const copyDriver = new NodeSqliteDriver(backupPath)
    drivers.push(copyDriver)
    const marker = await copyDriver.query<{ id: string }>(
      'SELECT id FROM material WHERE id = ?',
      ['m-marker'],
    )
    expect(marker).toHaveLength(0)
  })

  it('copies to the optional external destination and reports a clear failure when it is missing', async () => {
    const { repo } = await openSeeded()
    const root = await tempDir()
    const primaryDir = path.join(root, 'respaldos')
    const externalDir = path.join(root, 'usb', 'respaldos')
    const service = new BackupService({
      repository: repo,
      fs: nodeBackupFs(),
      primaryDir,
      externalDir,
      now: () => new Date('2026-12-28T10:00:00.000Z'),
    })

    const result = await service.runBackup()
    expect(result.externalError).toBeNull()
    expect(result.externalPath).toBe(path.join(externalDir, 'sistema-2026-12-28.db'))
    expect(await readFile(result.primaryPath)).toEqual(await readFile(result.externalPath as string))

    // A path that cannot be a directory simulates a disconnected external disk.
    const blocker = path.join(root, 'not-a-directory')
    await writeFile(blocker, 'x')
    const failingService = new BackupService({
      repository: repo,
      fs: nodeBackupFs(),
      primaryDir: path.join(root, 'respaldos-2'),
      externalDir: path.join(blocker, 'respaldos'),
      now: () => new Date('2026-12-29T10:00:00.000Z'),
    })
    const partial = await failingService.runBackup()
    expect(partial.created).toBe(true)
    expect(partial.externalPath).toBeNull()
    expect(partial.externalError).toContain('disco externo')
  })

  it('deletes backups older than 30 days and keeps recent ones', async () => {
    const { repo } = await openSeeded()
    const root = await tempDir()
    const primaryDir = path.join(root, 'respaldos')
    await mkdir(primaryDir, { recursive: true })
    const oldName = 'sistema-2026-01-05.db'
    const keepName = 'sistema-2026-01-06.db'
    await writeFile(path.join(primaryDir, oldName), 'old')
    await writeFile(path.join(primaryDir, keepName), 'recent')

    const service = new BackupService({
      repository: repo,
      fs: nodeBackupFs(),
      primaryDir,
      now: () => new Date('2026-02-05T12:00:00.000Z'),
    })
    const result = await service.runBackup()
    expect(result.removed).toEqual([oldName])
    expect(await existsOnDisk(path.join(primaryDir, oldName))).toBe(false)
    expect(await existsOnDisk(path.join(primaryDir, keepName))).toBe(true)
    expect(await existsOnDisk(path.join(primaryDir, result.fileName))).toBe(true)
  })

  it('runs the automatic backup at startup only after 24 hours since the last one', async () => {
    const { repo } = await openSeeded()
    const root = await tempDir()
    const primaryDir = path.join(root, 'respaldos')
    let current = new Date('2026-12-28T10:00:00.000Z')
    const service = new BackupService({
      repository: repo,
      fs: nodeBackupFs(),
      primaryDir,
      now: () => current,
    })

    const first = await service.runAutomaticIfDue()
    expect(first?.fileName).toBe('sistema-2026-12-28.db')
    expect(first?.created).toBe(true)
    expect(await repo.getParametro(BACKUP_LAST_PARAM_KEY)).toBe('2026-12-28T10:00:00.000Z')

    current = new Date(current.getTime() + 23 * 60 * 60 * 1000)
    expect(await service.runAutomaticIfDue()).toBeNull()

    current = new Date(current.getTime() + 60 * 60 * 1000)
    const second = await service.runAutomaticIfDue()
    expect(second?.fileName).toBe('sistema-2026-12-29.db')
    expect(second?.created).toBe(true)
    expect(await repo.getParametro(BACKUP_LAST_PARAM_KEY)).toBe('2026-12-29T10:00:00.000Z')
  })
})
