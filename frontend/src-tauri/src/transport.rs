use crate::escpos::PrinterConfig;
use serde::Serialize;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::Connection;
use std::io::Write;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::Path;
use std::time::Duration;

const CONFIG_QUERY: &str =
    "SELECT clave, valor FROM parametro WHERE clave LIKE 'impresora_%' ORDER BY clave";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ResultadoImpresion {
    pub via: String,
    pub destino: String,
}

fn read_config_from_database(db_path: &Path) -> PrinterConfig {
    let db_path = db_path.to_path_buf();
    let entries = tauri::async_runtime::block_on(async move {
        let options = SqliteConnectOptions::new()
            .filename(&db_path)
            .create_if_missing(false)
            .busy_timeout(Duration::from_secs(2));
        let mut conn = SqliteConnection::connect_with(&options).await.ok()?;
        let rows: Result<Vec<(String, String)>, _> = sqlx::query_as(CONFIG_QUERY)
            .fetch_all(&mut conn)
            .await;
        let _ = conn.close().await;
        rows.ok()
    });
    match entries {
        Some(rows) => PrinterConfig::from_parametros(&rows),
        None => PrinterConfig::default(),
    }
}

/// Reads printer settings from the local `parametro` table, falling back to defaults.
pub fn load_config() -> PrinterConfig {
    match crate::backup::resolve_default_paths() {
        Ok(paths) => read_config_from_database(&paths.db_path),
        Err(_) => PrinterConfig::default(),
    }
}

/// Sends raw ESC/POS bytes to a network printer on the given port (usually 9100).
pub fn send_tcp(ip: &str, port: u16, bytes: &[u8], timeout_ms: u64) -> Result<(), String> {
    let address = format!("{ip}:{port}");
    let timeout = Duration::from_millis(timeout_ms.max(100));
    let socket_addr = address
        .to_socket_addrs()
        .map_err(|error| format!("No se pudo resolver la dirección de la impresora {address}: {error}"))?
        .next()
        .ok_or_else(|| format!("La dirección de la impresora {address} no es válida"))?;
    let mut stream = TcpStream::connect_timeout(&socket_addr, timeout).map_err(|_| {
        format!(
            "La impresora no responde en {address}. Verificá que esté encendida y conectada a la red."
        )
    })?;
    stream.set_write_timeout(Some(timeout)).ok();
    stream
        .write_all(bytes)
        .and_then(|_| stream.flush())
        .map_err(|error| format!("No se pudo enviar el ticket a la impresora: {error}"))
}

#[cfg(windows)]
mod windows_spooler {
    use std::ffi::{CStr, CString};
    use std::ptr;

    type Handle = *mut std::ffi::c_void;
    type Bool = i32;
    type Dword = u32;

    #[repr(C)]
    struct DocInfoA {
        doc_name: *const i8,
        output_file: *const i8,
        datatype: *const i8,
    }

    #[link(name = "winspool")]
    extern "system" {
        fn OpenPrinterA(printer_name: *const i8, handle: *mut Handle, defaults: *mut std::ffi::c_void) -> Bool;
        fn GetDefaultPrinterA(buffer: *mut i8, size: *mut Dword) -> Bool;
        fn StartDocPrinterA(handle: Handle, level: Dword, doc_info: *mut DocInfoA) -> Dword;
        fn StartPagePrinter(handle: Handle) -> Bool;
        fn WritePrinter(handle: Handle, buffer: *mut std::ffi::c_void, count: Dword, written: *mut Dword) -> Bool;
        fn EndPagePrinter(handle: Handle) -> Bool;
        fn EndDocPrinter(handle: Handle) -> Bool;
        fn ClosePrinter(handle: Handle) -> Bool;
    }

    pub fn send(printer_name: Option<&str>, bytes: &[u8]) -> Result<String, String> {
        let printer = match printer_name.map(str::trim).filter(|name| !name.is_empty()) {
            Some(name) => CString::new(name)
                .map_err(|_| "El nombre de la impresora no es válido".to_string())?,
            None => {
                let mut buffer = vec![0i8; 1024];
                let mut size = buffer.len() as Dword;
                let ok = unsafe { GetDefaultPrinterA(buffer.as_mut_ptr(), &mut size) };
                if ok == 0 {
                    return Err(
                        "No hay impresora predeterminada en Windows. Configurá impresora_nombre o impresora_ip en la tabla parametro."
                            .to_string(),
                    );
                }
                let name = unsafe { CStr::from_ptr(buffer.as_ptr()) };
                name.to_owned()
            }
        };

        let mut handle: Handle = ptr::null_mut();
        let opened = unsafe { OpenPrinterA(printer.as_ptr(), &mut handle, ptr::null_mut()) };
        if opened == 0 || handle.is_null() {
            return Err(format!(
                "No se pudo abrir la impresora «{}». Verificá que esté instalada en Windows.",
                printer.to_string_lossy()
            ));
        }

        let doc_name = CString::new("Comprobante").unwrap();
        let output_file = CString::new("").unwrap();
        let datatype = CString::new("RAW").unwrap();
        let mut doc_info = DocInfoA {
            doc_name: doc_name.as_ptr(),
            output_file: output_file.as_ptr(),
            datatype: datatype.as_ptr(),
        };

        let job = unsafe { StartDocPrinterA(handle, 1, &mut doc_info) };
        if job == 0 {
            unsafe { ClosePrinter(handle) };
            return Err("No se pudo iniciar el trabajo de impresión en Windows".to_string());
        }
        if unsafe { StartPagePrinter(handle) } == 0 {
            unsafe {
                EndDocPrinter(handle);
                ClosePrinter(handle);
            }
            return Err("No se pudo iniciar la página de impresión en Windows".to_string());
        }

        let mut written: Dword = 0;
        let wrote = unsafe {
            WritePrinter(
                handle,
                bytes.as_ptr() as *mut std::ffi::c_void,
                bytes.len() as Dword,
                &mut written,
            )
        };
        let write_result = if wrote == 0 || written != bytes.len() as Dword {
            Err("No se pudo enviar el ticket al spooler de Windows".to_string())
        } else {
            Ok(printer.to_string_lossy().into_owned())
        };

        unsafe {
            EndPagePrinter(handle);
            EndDocPrinter(handle);
            ClosePrinter(handle);
        }
        write_result
    }
}

fn send_raw(config: &PrinterConfig, bytes: &[u8]) -> Result<ResultadoImpresion, String> {
    if let Some(ip) = config
        .ip
        .as_deref()
        .map(str::trim)
        .filter(|ip| !ip.is_empty())
    {
        send_tcp(ip, config.port, bytes, config.timeout_ms)?;
        return Ok(ResultadoImpresion {
            via: "red".to_string(),
            destino: format!("{ip}:{}", config.port),
        });
    }
    #[cfg(windows)]
    {
        let nombre = windows_spooler::send(config.printer_name.as_deref(), bytes)?;
        return Ok(ResultadoImpresion {
            via: "spooler".to_string(),
            destino: nombre,
        });
    }
    #[cfg(not(windows))]
    {
        Err(
            "No hay impresora configurada. Configurá impresora_ip en la tabla parametro para la impresora de red (puerto 9100)."
                .to_string(),
        )
    }
}

/// Sends the ticket bytes the configured number of times using TCP raw or the Windows spooler.
pub fn print_ticket(
    config: &PrinterConfig,
    ticket: &[u8],
) -> Result<ResultadoImpresion, String> {
    if ticket.is_empty() {
        return Err("El ticket está vacío".to_string());
    }
    let copies = config.copies.max(1) as usize;
    let mut payload = Vec::with_capacity(ticket.len() * copies);
    for _ in 0..copies {
        payload.extend_from_slice(ticket);
    }
    send_raw(config, &payload)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::net::TcpListener;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::mpsc;
    use std::thread;

    static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new() -> Self {
            let unique = format!(
                "recicladora-printer-test-{}-{}",
                std::process::id(),
                TEMP_COUNTER.fetch_add(1, Ordering::Relaxed)
            );
            let path = std::env::temp_dir().join(unique);
            std::fs::create_dir_all(&path).unwrap();
            Self { path }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn sends_raw_ticket_bytes_to_local_tcp_socket_and_repeats_copies() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let ticket = b"\x1b@Ticket de prueba\n\x1dV\x42\x00".to_vec();
        let mut expected = ticket.clone();
        expected.extend_from_slice(&ticket);
        let expected_len = expected.len();

        let (tx, rx) = mpsc::channel();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut received = vec![0u8; expected_len];
            stream.read_exact(&mut received).unwrap();
            tx.send(received).unwrap();
        });

        let config = PrinterConfig {
            ip: Some("127.0.0.1".to_string()),
            port: address.port(),
            copies: 2,
            timeout_ms: 1000,
            ..PrinterConfig::default()
        };
        let resultado = print_ticket(&config, &ticket).unwrap();
        assert_eq!(resultado.via, "red");
        assert_eq!(resultado.destino, format!("127.0.0.1:{}", address.port()));
        let received = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        server.join().unwrap();
        assert_eq!(received, expected);
    }

    #[test]
    fn reports_clear_spanish_error_when_printer_does_not_respond() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        drop(listener);
        let config = PrinterConfig {
            ip: Some("127.0.0.1".to_string()),
            port: address.port(),
            timeout_ms: 200,
            ..PrinterConfig::default()
        };
        let error = print_ticket(&config, b"abc").unwrap_err();
        assert!(
            error.contains(&format!("La impresora no responde en 127.0.0.1:{}", address.port())),
            "{error}"
        );
    }

    #[test]
    fn refuses_to_send_without_network_printer_on_non_windows() {
        #[cfg(not(windows))]
        {
            let config = PrinterConfig::default();
            let error = print_ticket(&config, b"abc").unwrap_err();
            assert!(error.contains("No hay impresora configurada"), "{error}");
            assert!(error.contains("impresora_ip"), "{error}");
        }
    }

    #[test]
    fn loads_printer_config_from_parametro_table() {
        let temp = TempDir::new();
        let db_path = temp.path.join("recicladora.db");
        let db_for_test = db_path.clone();
        tauri::async_runtime::block_on(async move {
            let options = SqliteConnectOptions::new()
                .filename(&db_for_test)
                .create_if_missing(true);
            let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
            sqlx::query("CREATE TABLE parametro (clave TEXT PRIMARY KEY NOT NULL, valor TEXT NOT NULL)")
                .execute(&mut conn)
                .await
                .unwrap();
            for (key, value) in [
                ("impresora_ip", "192.168.1.50"),
                ("impresora_puerto", "9100"),
                ("impresora_ancho", "58"),
                ("impresora_copias", "2"),
                ("impresora_codepage", "CP850"),
                ("otro_parametro", "ignorado"),
            ] {
                sqlx::query("INSERT INTO parametro (clave, valor) VALUES (?, ?)")
                    .bind(key)
                    .bind(value)
                    .execute(&mut conn)
                    .await
                    .unwrap();
            }
            conn.close().await.unwrap();
        });

        let config = read_config_from_database(&db_path);
        assert_eq!(config.ip.as_deref(), Some("192.168.1.50"));
        assert_eq!(config.port, 9100);
        assert_eq!(config.width_mm, 58);
        assert_eq!(config.columns(), 32);
        assert_eq!(config.copies, 2);
        assert_eq!(config.codepage, crate::escpos::Codepage::Cp850);
    }
}
