mod backup;
mod db;
mod escpos;
mod logo_empresa;
mod transport;

use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

fn backup_target(dir: &str, name: &str) -> Result<PathBuf, String> {
    if dir.trim().is_empty() {
        return Err("La carpeta de respaldos no es válida".to_string());
    }
    if name.trim().is_empty()
        || name.contains('/')
        || name.contains('\\')
        || name.contains("..")
    {
        return Err("El nombre del respaldo no es válido".to_string());
    }
    Ok(Path::new(dir).join(name))
}

#[tauri::command]
fn backup_default_dir(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("respaldos");
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
fn backup_ensure_dir(dir: String) -> Result<(), String> {
    if dir.trim().is_empty() {
        return Err("La carpeta de respaldos no es válida".to_string());
    }
    fs::create_dir_all(&dir).map_err(|error| error.to_string())
}

#[tauri::command]
fn backup_file_exists(dir: String, name: String) -> Result<bool, String> {
    Ok(backup_target(&dir, &name)?.exists())
}

#[tauri::command]
fn backup_list_files(dir: String) -> Result<Vec<String>, String> {
    let entries = match fs::read_dir(&dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    let mut names = Vec::new();
    for entry in entries.flatten() {
        let is_file = entry.file_type().map(|kind| kind.is_file()).unwrap_or(false);
        if is_file {
            names.push(entry.file_name().to_string_lossy().to_string());
        }
    }
    Ok(names)
}

#[tauri::command]
fn backup_remove_file(dir: String, name: String) -> Result<(), String> {
    let path = backup_target(&dir, &name)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
fn backup_copy_file(source_dir: String, name: String, dest_dir: String) -> Result<(), String> {
    let source = backup_target(&source_dir, &name)?;
    let destination = backup_target(&dest_dir, &name)?;
    fs::create_dir_all(&dest_dir).map_err(|error| error.to_string())?;
    if destination.exists() {
        return Err("Ya existe un respaldo con ese nombre en el destino".to_string());
    }
    fs::copy(&source, &destination).map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn backup_resolve_path(dir: String, name: String) -> Result<String, String> {
    Ok(backup_target(&dir, &name)?.to_string_lossy().to_string())
}


#[tauri::command]
async fn imprimir_comprobante(
    payload: escpos::TicketPayload,
) -> Result<transport::ResultadoImpresion, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = transport::load_config();
        let bytes = escpos::build_ticket(&payload, &config);
        transport::print_ticket(&config, &bytes)
    })
    .await
    .map_err(|error| format!("No se pudo preparar la impresión: {error}"))?
}

#[tauri::command]
async fn probar_impresion() -> Result<transport::ResultadoImpresion, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let config = transport::load_config();
        let bytes = escpos::build_test_ticket(&config);
        transport::print_ticket(&config, &bytes)
    })
    .await
    .map_err(|error| format!("No se pudo preparar la prueba de impresión: {error}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if backup::is_backup_requested() {
        let code = backup::run_cli();
        if code != 0 {
            std::process::exit(code);
        }
        return;
    }

    tauri::Builder::default()
        .setup(|app| {
            let path = db::database_path(app.handle())?;
            let database = tauri::async_runtime::block_on(db::Database::open(&path))?;
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            backup_default_dir,
            backup_ensure_dir,
            backup_file_exists,
            backup_list_files,
            backup_remove_file,
            backup_copy_file,
            backup_resolve_path,
            db::db_execute,
            db::db_select,
            db::db_begin,
            db::db_commit,
            db::db_rollback,
            imprimir_comprobante,
            probar_impresion
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
