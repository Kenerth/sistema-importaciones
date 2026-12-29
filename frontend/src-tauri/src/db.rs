use serde_json::{Map, Value as JsonValue};
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqliteJournalMode};
use sqlx::{Column, Connection, Row, TypeInfo, Value, ValueRef};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::async_runtime::Mutex;
use tauri::{Manager, State};

const DB_FILE_NAME: &str = "recicladora.db";

/// Single SQLite connection shared by every command. SQLite transactions are connection
/// scoped, so BEGIN / statements / COMMIT must never be split across a pool.
pub struct Database {
    conn: Mutex<SqliteConnection>,
}

fn connect_options(path: &Path) -> SqliteConnectOptions {
    SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_millis(5000))
        .foreign_keys(true)
}

fn bind_params<'q>(
    mut query: sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments>,
    params: &'q [JsonValue],
) -> Result<sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments>, String> {
    for (index, param) in params.iter().enumerate() {
        query = match param {
            JsonValue::Null => query.bind(Option::<String>::None),
            JsonValue::String(text) => query.bind(text.clone()),
            JsonValue::Number(number) => {
                let value = number
                    .as_i64()
                    .ok_or_else(|| format!("El parámetro {index} debe ser entero, texto o nulo"))?;
                query.bind(value)
            }
            _ => return Err(format!("El parámetro {index} debe ser entero, texto o nulo")),
        };
    }
    Ok(query)
}

fn row_to_json(row: &sqlx::sqlite::SqliteRow) -> Result<JsonValue, String> {
    let mut object = Map::new();
    for (index, column) in row.columns().iter().enumerate() {
        let raw = row.try_get_raw(index).map_err(|error| error.to_string())?;
        object.insert(column.name().to_string(), value_to_json(raw)?);
    }
    Ok(JsonValue::Object(object))
}

fn value_to_json(value: sqlx::sqlite::SqliteValueRef<'_>) -> Result<JsonValue, String> {
    if value.is_null() {
        return Ok(JsonValue::Null);
    }
    let kind = value.type_info().name().to_string();
    let owned = value.try_to_owned().map_err(|error| error.to_string())?;
    match kind.as_str() {
        "TEXT" => owned
            .try_decode::<String>()
            .map(JsonValue::String)
            .map_err(|error| error.to_string()),
        "INTEGER" | "NUMERIC" | "INT4" | "BOOLEAN" => owned
            .try_decode::<i64>()
            .map(|number| JsonValue::Number(number.into()))
            .map_err(|error| error.to_string()),
        "REAL" => owned
            .try_decode::<f64>()
            .map(|number| {
                serde_json::Number::from_f64(number)
                    .map(JsonValue::Number)
                    .unwrap_or(JsonValue::Null)
            })
            .map_err(|error| error.to_string()),
        "BLOB" => owned
            .try_decode::<Vec<u8>>()
            .map(|bytes| {
                JsonValue::Array(
                    bytes
                        .into_iter()
                        .map(|byte| JsonValue::Number(byte.into()))
                        .collect(),
                )
            })
            .map_err(|error| error.to_string()),
        "NULL" => Ok(JsonValue::Null),
        other => Err(format!("Tipo de dato SQLite no soportado: {other}")),
    }
}

async fn execute_on(
    conn: &mut SqliteConnection,
    sql: &str,
    params: &[JsonValue],
) -> Result<u64, String> {
    let query = bind_params(sqlx::query(sqlx::AssertSqlSafe(sql)), params)?;
    let result = query
        .execute(&mut *conn)
        .await
        .map_err(|error| error.to_string())?;
    Ok(result.rows_affected())
}

async fn select_on(
    conn: &mut SqliteConnection,
    sql: &str,
    params: &[JsonValue],
) -> Result<Vec<JsonValue>, String> {
    let query = bind_params(sqlx::query(sqlx::AssertSqlSafe(sql)), params)?;
    let rows = query
        .fetch_all(&mut *conn)
        .await
        .map_err(|error| error.to_string())?;
    rows.iter().map(row_to_json).collect()
}

/// Resolves the same `recicladora.db` location that the old plugin and backups use.
pub fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| format!("No se pudo resolver la carpeta de datos de la app: {error}"))?;
    fs::create_dir_all(&dir)
        .map_err(|error| format!("No se pudo crear la carpeta de datos de la app: {error}"))?;
    Ok(dir.join(DB_FILE_NAME))
}

impl Database {
    pub async fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent).map_err(|error| {
                    format!("No se pudo crear la carpeta de la base local: {error}")
                })?;
            }
        }
        let conn = SqliteConnection::connect_with(&connect_options(path))
            .await
            .map_err(|error| format!("No se pudo abrir la base local: {error}"))?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub async fn execute(&self, sql: &str, params: &[JsonValue]) -> Result<u64, String> {
        let mut conn = self.conn.lock().await;
        execute_on(&mut conn, sql, params).await
    }

    pub async fn select(
        &self,
        sql: &str,
        params: &[JsonValue],
    ) -> Result<Vec<JsonValue>, String> {
        let mut conn = self.conn.lock().await;
        select_on(&mut conn, sql, params).await
    }

    pub async fn begin(&self) -> Result<(), String> {
        let mut conn = self.conn.lock().await;
        execute_on(&mut conn, "BEGIN IMMEDIATE", &[])
            .await
            .map(|_| ())
    }

    pub async fn commit(&self) -> Result<(), String> {
        let mut conn = self.conn.lock().await;
        execute_on(&mut conn, "COMMIT", &[]).await.map(|_| ())
    }

    pub async fn rollback(&self) -> Result<(), String> {
        let mut conn = self.conn.lock().await;
        execute_on(&mut conn, "ROLLBACK", &[]).await.map(|_| ())
    }
}

#[tauri::command]
pub async fn db_execute(
    state: State<'_, Database>,
    sql: String,
    params: Vec<JsonValue>,
) -> Result<u64, String> {
    state.execute(&sql, &params).await
}

#[tauri::command]
pub async fn db_select(
    state: State<'_, Database>,
    sql: String,
    params: Vec<JsonValue>,
) -> Result<Vec<JsonValue>, String> {
    state.select(&sql, &params).await
}

#[tauri::command]
pub async fn db_begin(state: State<'_, Database>) -> Result<(), String> {
    state.begin().await
}

#[tauri::command]
pub async fn db_commit(state: State<'_, Database>) -> Result<(), String> {
    state.commit().await
}

#[tauri::command]
pub async fn db_rollback(state: State<'_, Database>) -> Result<(), String> {
    state.rollback().await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use sqlx::sqlite::SqliteConnectOptions;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new() -> Self {
            let unique = format!(
                "recicladora-db-test-{}-{}",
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

    fn run_async<F: std::future::Future<Output = T>, T>(future: F) -> T {
        tauri::async_runtime::block_on(future)
    }

    #[test]
    fn two_connections_begin_immediate_blocks_other_write_with_code_5() {
        let temp = TempDir::new();
        let db_path = temp.path.join("recicladora.db");
        run_async(async move {
            let options = || {
                SqliteConnectOptions::new()
                    .filename(&db_path)
                    .create_if_missing(true)
                    .busy_timeout(Duration::from_millis(0))
            };
            let mut first = SqliteConnection::connect_with(&options()).await.unwrap();
            let mut second = SqliteConnection::connect_with(&options()).await.unwrap();
            sqlx::query("CREATE TABLE comprobante (id TEXT PRIMARY KEY NOT NULL)")
                .execute(&mut first)
                .await
                .unwrap();

            sqlx::query("BEGIN IMMEDIATE")
                .execute(&mut first)
                .await
                .unwrap();
            let error = sqlx::query("INSERT INTO comprobante (id) VALUES (?)")
                .bind("c-2")
                .execute(&mut second)
                .await
                .unwrap_err();
            let db_error = error
                .as_database_error()
                .expect("the lock error must come from SQLite");
            assert_eq!(db_error.code().as_deref(), Some("5"));
            assert_eq!(db_error.message(), "database is locked");

            sqlx::query("ROLLBACK")
                .execute(&mut first)
                .await
                .unwrap();
            sqlx::query("INSERT INTO comprobante (id) VALUES (?)")
                .bind("c-2")
                .execute(&mut second)
                .await
                .unwrap();
            first.close().await.unwrap();
            second.close().await.unwrap();
        });
    }

    #[test]
    fn single_connection_transaction_commits_across_separate_commands() {
        let temp = TempDir::new();
        let db_path = temp.path.join("recicladora.db");
        run_async(async move {
            let db = Database::open(&db_path).await.unwrap();
            db.execute(
                "CREATE TABLE comprobante (id TEXT PRIMARY KEY NOT NULL, numero INTEGER NOT NULL, nota TEXT)",
                &[],
            )
            .await
            .unwrap();
            db.begin().await.unwrap();
            let affected = db
                .execute(
                    "INSERT INTO comprobante (id, numero, nota) VALUES (?, ?, ?)",
                    &[json!("c-1"), json!(1000), JsonValue::Null],
                )
                .await
                .unwrap();
            assert_eq!(affected, 1);
            db.commit().await.unwrap();

            let rows = db
                .select(
                    "SELECT id, numero, nota FROM comprobante WHERE id = ?",
                    &[json!("c-1")],
                )
                .await
                .unwrap();
            assert_eq!(
                rows,
                vec![json!({"id": "c-1", "numero": 1000, "nota": null})]
            );
        });
    }

    #[test]
    fn rollback_reverts_the_transaction_and_rollback_without_transaction_fails() {
        let temp = TempDir::new();
        let db_path = temp.path.join("recicladora.db");
        run_async(async move {
            let db = Database::open(&db_path).await.unwrap();
            db.execute(
                "CREATE TABLE comprobante (id TEXT PRIMARY KEY NOT NULL)",
                &[],
            )
            .await
            .unwrap();
            db.begin().await.unwrap();
            db.execute(
                "INSERT INTO comprobante (id) VALUES (?)",
                &[json!("c-rollback")],
            )
            .await
            .unwrap();
            db.rollback().await.unwrap();
            let rows = db.select("SELECT id FROM comprobante", &[]).await.unwrap();
            assert!(rows.is_empty());
            assert!(db.rollback().await.is_err());
        });
    }

    #[test]
    fn sets_wal_busy_timeout_and_foreign_keys_pragmas() {
        let temp = TempDir::new();
        let db_path = temp.path.join("recicladora.db");
        run_async(async move {
            let db = Database::open(&db_path).await.unwrap();
            let journal = db.select("PRAGMA journal_mode", &[]).await.unwrap();
            assert_eq!(journal[0]["journal_mode"], json!("wal"));
            let timeout = db.select("PRAGMA busy_timeout", &[]).await.unwrap();
            assert_eq!(timeout[0]["timeout"], json!(5000));
            let foreign = db.select("PRAGMA foreign_keys", &[]).await.unwrap();
            assert_eq!(foreign[0]["foreign_keys"], json!(1));
        });
    }
}
