import { invoke } from '@tauri-apps/api/core'
import type { BackupFs } from './backup'

export interface TauriBackupFs extends BackupFs {
  /** Default backups folder under the desktop app data directory. */
  defaultDir(): Promise<string>
}

/** Filesystem adapter backed by the minimal Rust commands in `src-tauri/src/lib.rs`. */
export function createTauriBackupFs(): TauriBackupFs {
  return {
    defaultDir: () => invoke<string>('backup_default_dir'),
    ensureDir: (dir) => invoke<void>('backup_ensure_dir', { dir }),
    exists: (dir, name) => invoke<boolean>('backup_file_exists', { dir, name }),
    listFiles: (dir) => invoke<string[]>('backup_list_files', { dir }),
    removeFile: (dir, name) => invoke<void>('backup_remove_file', { dir, name }),
    copyFile: (sourceDir, name, destDir) =>
      invoke<void>('backup_copy_file', { sourceDir, name, destDir }),
    resolvePath: (dir, name) => invoke<string>('backup_resolve_path', { dir, name }),
  }
}
