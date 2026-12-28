use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::Connection;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const APP_IDENTIFIER: &str = "com.recicladora.mostrador";
const DB_FILE_NAME: &str = "recicladora.db";
const BACKUP_DIR_NAME: &str = "respaldos";
const LAST_BACKUP_PARAM_KEY: &str = "respaldo_ultimo";
const RETENTION_DAYS: i64 = 30;
const DAY_MS: i64 = 24 * 60 * 60 * 1000;

#[derive(Debug, Clone)]
pub struct BackupPaths {
    pub db_path: PathBuf,
    pub backup_dir: PathBuf,
}

#[allow(dead_code)]
#[derive(Debug, Clone)]
pub struct BackupOutcome {
    pub file_name: String,
    pub created: bool,
    pub skipped: bool,
    pub path: PathBuf,
    pub removed: Vec<String>,
    pub last_backup_at: String,
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = if year >= 0 { year } else { year - 399 } / 400;
    let yoe = year - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    (year, month, day)
}

fn utc_parts(now_ms: i64) -> (i64, i64, i64, i64, i64, i64, i64) {
    let days = now_ms.div_euclid(DAY_MS);
    let rem = now_ms.rem_euclid(DAY_MS);
    let (year, month, day) = civil_from_days(days);
    let total_seconds = rem / 1000;
    let millis = rem % 1000;
    let hour = total_seconds / 3600;
    let minute = (total_seconds % 3600) / 60;
    let second = total_seconds % 60;
    (year, month, day, hour, minute, second, millis)
}

pub fn backup_file_name_for(now_ms: i64) -> String {
    let (year, month, day, _, _, _, _) = utc_parts(now_ms);
    format!("sistema-{:04}-{:02}-{:02}.db", year, month, day)
}

pub fn iso_utc_for(now_ms: i64) -> String {
    let (year, month, day, hour, minute, second, millis) = utc_parts(now_ms);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        year, month, day, hour, minute, second, millis
    )
}

fn backup_file_day_ms(name: &str) -> Option<i64> {
    let prefix = name.strip_prefix("sistema-")?;
    let date = prefix.strip_suffix(".db")?;
    if date.len() != 10 {
        return None;
    }
    let bytes = date.as_bytes();
    if bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let digits: String = [
        bytes[0] as char,
        bytes[1] as char,
        bytes[2] as char,
        bytes[3] as char,
        bytes[5] as char,
        bytes[6] as char,
        bytes[8] as char,
        bytes[9] as char,
    ]
    .iter()
    .collect();
    if !digits.chars().all(|ch| ch.is_ascii_digit()) {
        return None;
    }
    let year: i64 = date[0..4].parse().ok()?;
    let month: i64 = date[5..7].parse().ok()?;
    let day: i64 = date[8..10].parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let days = days_from_civil(year, month, day);
    let (check_year, check_month, check_day) = civil_from_days(days);
    if (check_year, check_month, check_day) != (year, month, day) {
        return None;
    }
    Some(days * DAY_MS)
}

pub fn expired_backup_files(names: &[String], now_ms: i64, retention_days: i64) -> Vec<String> {
    let today = now_ms.div_euclid(DAY_MS);
    let mut expired: Vec<String> = names
        .iter()
        .filter(|name| match backup_file_day_ms(name) {
            Some(file_ms) => {
                let file_day = file_ms.div_euclid(DAY_MS);
                today - file_day > retention_days
            }
            None => false,
        })
        .cloned()
        .collect();
    expired.sort();
    expired
}

fn connect_options(db_path: &Path) -> SqliteConnectOptions {
    SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(false)
        .busy_timeout(Duration::from_secs(10))
}

fn vacuum_into(db_path: &Path, backup_path: &Path) -> Result<(), String> {
    let escaped = backup_path.to_string_lossy().replace('\'', "''");
    let sql = format!("VACUUM INTO '{}'", escaped);
    let db_path = db_path.to_path_buf();
    tauri::async_runtime::block_on(async move {
        let options = connect_options(&db_path);
        let mut conn = SqliteConnection::connect_with(&options)
            .await
            .map_err(|error| format!("No se pudo abrir la base local: {error}"))?;
        let result = sqlx::query(sqlx::AssertSqlSafe(sql))
            .execute(&mut conn)
            .await;
        let _ = conn.close().await;
        result
            .map(|_| ())
            .map_err(|error| format!("No se pudo escribir el respaldo: {error}"))
    })
}

fn record_last_backup(db_path: &Path, now_iso: &str) -> Result<(), String> {
    let db_path = db_path.to_path_buf();
    let now_iso = now_iso.to_string();
    tauri::async_runtime::block_on(async move {
        let options = connect_options(&db_path);
        let mut conn = SqliteConnection::connect_with(&options)
            .await
            .map_err(|error| format!("No se pudo abrir la base local: {error}"))?;
        let result = sqlx::query(
            "INSERT INTO parametro (clave, valor) VALUES (?, ?) \
             ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor",
        )
        .bind(LAST_BACKUP_PARAM_KEY)
        .bind(&now_iso)
        .execute(&mut conn)
        .await;
        let _ = conn.close().await;
        result
            .map(|_| ())
            .map_err(|error| format!("No se pudo registrar el respaldo en la base local: {error}"))
    })
}

fn cleanup_backup_dir(backup_dir: &Path, now_ms: i64) -> Result<Vec<String>, String> {
    let entries = match fs::read_dir(backup_dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => {
            return Err(format!(
                "No se pudo leer la carpeta de respaldos: {error}"
            ))
        }
    };
    let mut names = Vec::new();
    for entry in entries.flatten() {
        let is_file = entry
            .file_type()
            .map(|kind| kind.is_file())
            .unwrap_or(false);
        if is_file {
            names.push(entry.file_name().to_string_lossy().to_string());
        }
    }
    let mut removed = Vec::new();
    for name in expired_backup_files(&names, now_ms, RETENTION_DAYS) {
        match fs::remove_file(backup_dir.join(&name)) {
            Ok(()) => removed.push(name),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => removed.push(name),
            Err(_) => {
                // A file that cannot be deleted stays on disk; the current backup already succeeded.
            }
        }
    }
    Ok(removed)
}

pub fn run_backup_at(
    db_path: &Path,
    backup_dir: &Path,
    now_ms: i64,
) -> Result<BackupOutcome, String> {
    let file_name = backup_file_name_for(now_ms);
    fs::create_dir_all(backup_dir)
        .map_err(|error| format!("No se pudo crear la carpeta de respaldos: {error}"))?;
    let backup_path = backup_dir.join(&file_name);

    let mut created = false;
    let mut skipped = false;
    if backup_path.exists() {
        skipped = true;
    } else {
        vacuum_into(db_path, &backup_path)?;
        created = true;
    }

    let removed = cleanup_backup_dir(backup_dir, now_ms)?;
    let last_backup_at = iso_utc_for(now_ms);
    record_last_backup(db_path, &last_backup_at)?;

    Ok(BackupOutcome {
        file_name,
        created,
        skipped,
        path: backup_path,
        removed,
        last_backup_at,
    })
}

fn env_non_empty(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

pub fn resolve_default_paths() -> Result<BackupPaths, String> {
    #[cfg(target_os = "windows")]
    let (config_root, data_root) = {
        let root = env_non_empty("APPDATA")
            .map(PathBuf::from)
            .or_else(|| {
                env_non_empty("USERPROFILE").map(|home| {
                    PathBuf::from(home)
                        .join("AppData")
                        .join("Roaming")
                })
            })
            .ok_or_else(|| {
                "No se encontró la carpeta de datos de Windows (APPDATA)".to_string()
            })?;
        (root.clone(), root)
    };
    #[cfg(target_os = "macos")]
    let (config_root, data_root) = {
        let home = env_non_empty("HOME")
            .ok_or_else(|| "No se encontró la carpeta personal del usuario".to_string())?;
        let base = PathBuf::from(home)
            .join("Library")
            .join("Application Support");
        (base.clone(), base)
    };
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let (config_root, data_root) = {
        let home = env_non_empty("HOME")
            .ok_or_else(|| "No se encontró la carpeta personal del usuario".to_string())?;
        let home = PathBuf::from(home);
        let config_root = env_non_empty("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"));
        let data_root = env_non_empty("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".local").join("share"));
        (config_root, data_root)
    };

    let app_config = config_root.join(APP_IDENTIFIER);
    let app_data = data_root.join(APP_IDENTIFIER);
    Ok(BackupPaths {
        db_path: app_config.join(DB_FILE_NAME),
        backup_dir: app_data.join(BACKUP_DIR_NAME),
    })
}

pub fn is_backup_requested() -> bool {
    std::env::args().skip(1).any(|arg| arg == "--backup")
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

pub fn run_cli() -> i32 {
    let result = resolve_default_paths()
        .and_then(|paths| run_backup_at(&paths.db_path, &paths.backup_dir, now_ms()));
    match result {
        Ok(outcome) => {
            if outcome.skipped {
                println!("Ya existe el respaldo de hoy: {}", outcome.file_name);
            } else {
                println!("Respaldo guardado: {}", outcome.file_name);
            }
            0
        }
        Err(error) => {
            eprintln!("No se pudo hacer el respaldo automático: {error}");
            1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
    use sqlx::Connection;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new() -> Self {
            let unique = format!(
                "recicladora-backup-test-{}-{}",
                std::process::id(),
                TEMP_COUNTER.fetch_add(1, Ordering::Relaxed)
            );
            let path = std::env::temp_dir().join(unique);
            fs::create_dir_all(&path).unwrap();
            Self { path }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
        let year = if month <= 2 { year - 1 } else { year };
        let era = if year >= 0 { year } else { year - 399 } / 400;
        let yoe = year - era * 400;
        let mp = (month + 9) % 12;
        let doy = (153 * mp + 2) / 5 + day - 1;
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        era * 146097 + doe - 719468
    }

    fn utc_ms(
        year: i64,
        month: i64,
        day: i64,
        hour: i64,
        minute: i64,
        second: i64,
        millis: i64,
    ) -> i64 {
        days_from_civil(year, month, day) * 24 * 60 * 60 * 1000
            + hour * 60 * 60 * 1000
            + minute * 60 * 1000
            + second * 1000
            + millis
    }

    fn run_async<F: std::future::Future<Output = T>, T>(future: F) -> T {
        tauri::async_runtime::block_on(future)
    }

    fn create_database(path: &Path, now_iso: &str) {
        let path = path.to_path_buf();
        let now_iso = now_iso.to_string();
        run_async(async move {
            let options = SqliteConnectOptions::new()
                .filename(&path)
                .create_if_missing(true);
            let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::query(
                "CREATE TABLE parametro (clave TEXT PRIMARY KEY NOT NULL, valor TEXT NOT NULL)",
            )
            .execute(&mut conn)
            .await
            .unwrap();
            sqlx::query(
                "CREATE TABLE material (id TEXT PRIMARY KEY NOT NULL, nombre TEXT NOT NULL)",
            )
            .execute(&mut conn)
            .await
            .unwrap();
            sqlx::query("INSERT INTO material (id, nombre) VALUES (?, ?)")
                .bind("m-cobre")
                .bind("Cobre No. 2")
                .execute(&mut conn)
                .await
                .unwrap();
            sqlx::query("INSERT INTO parametro (clave, valor) VALUES (?, ?)")
                .bind("inicializado")
                .bind(now_iso)
                .execute(&mut conn)
                .await
                .unwrap();
            conn.close().await.unwrap();
        });
    }

    fn insert_material(path: &Path, id: &str, name: &str) {
        let path = path.to_path_buf();
        let id = id.to_string();
        let name = name.to_string();
        run_async(async move {
            let options = SqliteConnectOptions::new().filename(&path);
            let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::query("INSERT INTO material (id, nombre) VALUES (?, ?)")
                .bind(id)
                .bind(name)
                .execute(&mut conn)
                .await
                .unwrap();
            conn.close().await.unwrap();
        });
    }

    fn read_material_ids(path: &Path) -> Vec<String> {
        let path = path.to_path_buf();
        run_async(async move {
            let options = SqliteConnectOptions::new().filename(&path);
            let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
            let rows: Vec<(String,)> = sqlx::query_as("SELECT id FROM material ORDER BY id")
                .fetch_all(&mut conn)
                .await
                .unwrap();
            conn.close().await.unwrap();
            rows.into_iter().map(|row| row.0).collect()
        })
    }

    fn read_param(path: &Path, key: &str) -> Option<String> {
        let path = path.to_path_buf();
        let key = key.to_string();
        run_async(async move {
            let options = SqliteConnectOptions::new().filename(&path);
            let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
            let row: Option<(String,)> =
                sqlx::query_as("SELECT valor FROM parametro WHERE clave = ?")
                    .bind(key)
                    .fetch_optional(&mut conn)
                    .await
                    .unwrap();
            conn.close().await.unwrap();
            row.map(|value| value.0)
        })
    }

    #[test]
    fn names_backups_by_utc_date_and_expires_after_thirty_days() {
        assert_eq!(
            backup_file_name_for(utc_ms(2026, 12, 28, 15, 30, 0, 0)),
            "sistema-2026-12-28.db"
        );
        assert_eq!(
            iso_utc_for(utc_ms(2026, 12, 28, 15, 30, 5, 42)),
            "2026-12-28T15:30:05.042Z"
        );
        let now = utc_ms(2026, 2, 1, 12, 0, 0, 0);
        let files = vec![
            "sistema-2026-01-01.db".to_string(),
            "sistema-2026-01-02.db".to_string(),
            "sistema-2026-01-31.db".to_string(),
            "notas.txt".to_string(),
            "sistema-2026-02-01.db".to_string(),
        ];
        assert_eq!(
            expired_backup_files(&files, now, 30),
            vec!["sistema-2026-01-01.db".to_string()]
        );
    }

    #[test]
    fn creates_vacuum_into_backup_updates_last_backup_and_never_overwrites_same_day() {
        let temp = TempDir::new();
        let db_path = temp.path.join("recicladora.db");
        let backup_dir = temp.path.join("respaldos");
        let now_ms = utc_ms(2026, 12, 28, 10, 0, 0, 0);
        let now_iso = "2026-12-28T10:00:00.000Z";
        create_database(&db_path, now_iso);
        fs::create_dir_all(&backup_dir).unwrap();
        fs::write(backup_dir.join("sistema-2026-11-27.db"), "expired").unwrap();
        fs::write(backup_dir.join("sistema-2026-11-28.db"), "keep").unwrap();
        fs::write(backup_dir.join("notas.txt"), "keep").unwrap();

        let first = run_backup_at(&db_path, &backup_dir, now_ms).unwrap();
        assert_eq!(first.file_name, "sistema-2026-12-28.db");
        assert!(first.created);
        assert!(!first.skipped);
        assert_eq!(first.path, backup_dir.join("sistema-2026-12-28.db"));
        assert_eq!(first.removed, vec!["sistema-2026-11-27.db".to_string()]);
        assert_eq!(first.last_backup_at, now_iso);
        assert_eq!(read_param(&db_path, "respaldo_ultimo"), Some(now_iso.to_string()));
        assert_eq!(read_material_ids(&first.path), vec!["m-cobre".to_string()]);
        assert!(!backup_dir.join("sistema-2026-11-27.db").exists());
        assert!(backup_dir.join("sistema-2026-11-28.db").exists());
        assert!(backup_dir.join("notas.txt").exists());

        let backup_before = fs::read(&first.path).unwrap();
        insert_material(&db_path, "m-new", "Nuevo");
        let second = run_backup_at(&db_path, &backup_dir, now_ms).unwrap();
        assert_eq!(second.file_name, "sistema-2026-12-28.db");
        assert!(!second.created);
        assert!(second.skipped);
        assert_eq!(fs::read(&first.path).unwrap(), backup_before);
        assert_eq!(read_material_ids(&first.path), vec!["m-cobre".to_string()]);
        assert_eq!(read_param(&db_path, "respaldo_ultimo"), Some(now_iso.to_string()));

        let real_now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or(Duration::ZERO);
        assert!(real_now.as_secs() > 0);
    }
}
