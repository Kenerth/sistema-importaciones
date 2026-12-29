use crate::logo_empresa;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EmpresaTicket {
    pub nombre: String,
    pub linea: String,
    pub direccion: String,
    pub telefonos: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FilaTicket {
    pub nombre: String,
    pub cantidad: f64,
    pub unidad: String,
    pub precio_centavos: i64,
    pub subtotal_centavos: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PagoTicket {
    pub tipo: String,
    #[serde(default)]
    pub anticipo_centavos: Option<i64>,
    #[serde(default)]
    pub efectivo_centavos: Option<i64>,
}

fn default_firma() -> String {
    "Firma del comprador: ____________________".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TicketPayload {
    #[serde(default)]
    pub copia: bool,
    pub empresa: EmpresaTicket,
    pub titulo: String,
    pub numero: String,
    pub fecha: String,
    #[serde(default)]
    pub proveedor: Option<String>,
    #[serde(default)]
    pub filas: Vec<FilaTicket>,
    pub total_centavos: i64,
    pub pago: PagoTicket,
    #[serde(default = "default_firma")]
    pub firma: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Codepage {
    Cp850,
    Cp1252,
}

impl Codepage {
    pub fn escpos_code(self) -> u8 {
        match self {
            Codepage::Cp850 => 2,
            Codepage::Cp1252 => 16,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PrinterConfig {
    pub ip: Option<String>,
    pub port: u16,
    pub printer_name: Option<String>,
    pub width_mm: u16,
    pub copies: u8,
    pub codepage: Codepage,
    pub timeout_ms: u64,
}

impl Default for PrinterConfig {
    fn default() -> Self {
        Self {
            ip: None,
            port: 9100,
            printer_name: None,
            width_mm: 80,
            copies: 1,
            codepage: Codepage::Cp850,
            timeout_ms: 3000,
        }
    }
}

impl PrinterConfig {
    pub fn columns(&self) -> usize {
        if self.width_mm == 58 {
            32
        } else {
            48
        }
    }
}

impl PrinterConfig {
    /// Reads printer settings from `parametro` key/value rows, falling back to safe defaults.
    pub fn from_parametros(entries: &[(String, String)]) -> Self {
        fn get<'a>(entries: &'a [(String, String)], key: &str) -> Option<&'a str> {
            entries
                .iter()
                .find(|(k, _)| k == key)
                .map(|(_, v)| v.trim())
                .filter(|v| !v.is_empty())
        }
        let mut config = Self::default();
        if let Some(ip) = get(entries, "impresora_ip") {
            config.ip = Some(ip.to_string());
        }
        if let Some(port) = get(entries, "impresora_puerto").and_then(|v| v.parse::<u16>().ok()) {
            if port > 0 {
                config.port = port;
            }
        }
        if let Some(name) = get(entries, "impresora_nombre") {
            config.printer_name = Some(name.to_string());
        }
        if let Some(width) = get(entries, "impresora_ancho").and_then(|v| v.parse::<u16>().ok()) {
            if width == 58 || width == 80 {
                config.width_mm = width;
            }
        }
        if let Some(copies) = get(entries, "impresora_copias").and_then(|v| v.parse::<u8>().ok()) {
            config.copies = copies.clamp(1, 5);
        }
        if let Some(codepage) = get(entries, "impresora_codepage") {
            let normalized = codepage.to_ascii_uppercase().replace('-', "").replace('_', "");
            config.codepage = if normalized == "CP1252" || normalized == "WINDOWS1252" {
                Codepage::Cp1252
            } else {
                Codepage::Cp850
            };
        }
        if let Some(timeout) = get(entries, "impresora_timeout_ms").and_then(|v| v.parse::<u64>().ok())
        {
            if timeout >= 500 && timeout <= 30_000 {
                config.timeout_ms = timeout;
            }
        }
        config
    }
}

fn encode_char(ch: char, codepage: Codepage) -> u8 {
    if (' '..='~').contains(&ch) {
        return ch as u8;
    }
    match codepage {
        Codepage::Cp850 => match ch {
            'Ç' => 0x80,
            'ü' => 0x81,
            'é' => 0x82,
            'â' => 0x83,
            'ä' => 0x84,
            'à' => 0x85,
            'å' => 0x86,
            'ç' => 0x87,
            'ê' => 0x88,
            'ë' => 0x89,
            'è' => 0x8A,
            'ï' => 0x8B,
            'î' => 0x8C,
            'ì' => 0x8D,
            'Ä' => 0x8E,
            'Å' => 0x8F,
            'É' => 0x90,
            'æ' => 0x91,
            'Æ' => 0x92,
            'ô' => 0x93,
            'ö' => 0x94,
            'ò' => 0x95,
            'û' => 0x96,
            'ù' => 0x97,
            'ÿ' => 0x98,
            'Ö' => 0x99,
            'Ü' => 0x9A,
            'ø' => 0x9B,
            '£' => 0x9C,
            'Ø' => 0x9D,
            '×' => 0x9E,
            'á' => 0xA0,
            'í' => 0xA1,
            'ó' => 0xA2,
            'ú' => 0xA3,
            'ñ' => 0xA4,
            'Ñ' => 0xA5,
            'ª' => 0xA6,
            'º' => 0xA7,
            '¿' => 0xA8,
            '¬' => 0xAA,
            '½' => 0xAB,
            '¼' => 0xAC,
            '¡' => 0xAD,
            '«' => 0xAE,
            '»' => 0xAF,
            'Á' => 0xB5,
            'Â' => 0xB6,
            'À' => 0xB7,
            '©' => 0xB8,
            '¢' => 0xBD,
            '¥' => 0xBE,
            'ß' => 0xBF,
            'Í' => 0xD6,
            'Ó' => 0xE0,
            'Ú' => 0xE9,
            '°' => 0xF8,
            _ => b'?',
        },
        Codepage::Cp1252 => match ch {
            'á' => 0xE1,
            'é' => 0xE9,
            'í' => 0xED,
            'ó' => 0xF3,
            'ú' => 0xFA,
            'ü' => 0xFC,
            'ñ' => 0xF1,
            'Ñ' => 0xD1,
            'Á' => 0xC1,
            'É' => 0xC9,
            'Í' => 0xCD,
            'Ó' => 0xD3,
            'Ú' => 0xDA,
            'Ü' => 0xDC,
            '¿' => 0xBF,
            '¡' => 0xA1,
            '°' => 0xB0,
            '½' => 0xBD,
            'ª' => 0xAA,
            'º' => 0xBA,
            '«' => 0xAB,
            '»' => 0xBB,
            'Ç' => 0xC7,
            'ç' => 0xE7,
            _ => b'?',
        },
    }
}

fn encode_text(text: &str, codepage: Codepage) -> Vec<u8> {
    text.chars().map(|ch| encode_char(ch, codepage)).collect()
}

fn push_text(out: &mut Vec<u8>, text: &str, codepage: Codepage) {
    out.extend_from_slice(&encode_text(text, codepage));
}

fn push_line(out: &mut Vec<u8>, text: &str, codepage: Codepage) {
    push_text(out, text, codepage);
    out.push(0x0A);
}

fn chars_len(text: &str) -> usize {
    text.chars().count()
}

fn wrap_words(text: &str, width: usize) -> Vec<String> {
    wrap_words_with(text, |_| width)
}

/// Igual que `wrap_words`, pero el ancho disponible puede cambiar según la línea
/// que se está armando (las primeras líneas dejan lugar al logo).
fn wrap_words_with<F: Fn(usize) -> usize>(text: &str, ancho_de_linea: F) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        let width = ancho_de_linea(lines.len()).max(1);
        let word_len = chars_len(word);
        if current.is_empty() {
            if word_len <= width {
                current = word.to_string();
            } else {
                let chars: Vec<char> = word.chars().collect();
                for chunk in chars.chunks(width) {
                    lines.push(chunk.iter().collect());
                }
            }
        } else if chars_len(&current) + 1 + word_len <= width {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current);
            let width = ancho_de_linea(lines.len()).max(1);
            current = word.to_string();
            if chars_len(&current) > width {
                let chars: Vec<char> = current.chars().collect();
                current.clear();
                for chunk in chars.chunks(width) {
                    lines.push(chunk.iter().collect());
                }
            }
        }
    }
    if !current.is_empty() || lines.is_empty() {
        lines.push(current);
    }
    lines
}

fn center_line(text: &str, width: usize) -> String {
    let len = chars_len(text);
    let pad = width.saturating_sub(len) / 2;
    format!("{}{}", " ".repeat(pad), text)
}

fn right_line(text: &str, width: usize) -> String {
    let len = chars_len(text);
    format!("{}{}", " ".repeat(width.saturating_sub(len)), text)
}

fn left_right(left: &str, right: &str, width: usize) -> String {
    let left_len = chars_len(left);
    let right_len = chars_len(right);
    let spaces = width.saturating_sub(left_len + right_len).max(1);
    format!("{}{}{}", left, " ".repeat(spaces), right)
}

fn format_monto(centavos: i64) -> String {
    let sign = if centavos < 0 { "−" } else { "" };
    let abs = centavos.abs();
    let units = abs / 100;
    let cents = abs % 100;
    let digits = units.to_string();
    let mut grouped = String::new();
    for (index, ch) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index) % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(ch);
    }
    format!("{sign}C$ {grouped}.{cents:02}")
}

fn push_separator(out: &mut Vec<u8>, width: usize, codepage: Codepage) {
    push_line(out, &"-".repeat(width), codepage);
}

fn push_centered_wrapped(out: &mut Vec<u8>, text: &str, width: usize, codepage: Codepage) {
    push_centrado_con_sangria(out, text, width, codepage, &[]);
}

/// Texto centrado que en las primeras líneas deja libres las columnas de
/// `sangrias` (por ejemplo, las que ocupa el logo a la izquierda).
fn push_centrado_con_sangria(
    out: &mut Vec<u8>,
    text: &str,
    width: usize,
    codepage: Codepage,
    sangrias: &[usize],
) {
    let ancho_de_linea = |indice: usize| width.saturating_sub(sangrias.get(indice).copied().unwrap_or(0));
    for (indice, linea) in wrap_words_with(text, ancho_de_linea).iter().enumerate() {
        let sangria = sangrias.get(indice).copied().unwrap_or(0);
        let ancho = width.saturating_sub(sangria);
        let relleno = sangria + ancho.saturating_sub(chars_len(linea)) / 2;
        push_line(out, &format!("{}{}", " ".repeat(relleno), linea), codepage);
    }
}

fn push_left_wrapped(out: &mut Vec<u8>, text: &str, width: usize, codepage: Codepage) {
    for line in wrap_words(text, width) {
        push_line(out, &line, codepage);
    }
}

fn format_cantidad(cantidad: f64) -> String {
    if (cantidad - cantidad.round()).abs() < 1e-9 {
        format!("{}", cantidad.round() as i64)
    } else {
        format!("{:.1}", cantidad)
    }
}

fn push_fila(out: &mut Vec<u8>, fila: &FilaTicket, width: usize, codepage: Codepage) {
    let price = format_monto(fila.precio_centavos);
    let subtotal = format_monto(fila.subtotal_centavos);
    let cantidad = format_cantidad(fila.cantidad);
    let detail = format!(
        "{} {} x {}  {}",
        cantidad, fila.unidad, price, subtotal
    );
    let detail_no_subtotal = format!("{} {} x {}", cantidad, fila.unidad, price);
    let name_len = chars_len(&fila.nombre);
    if name_len + 1 + chars_len(&detail) <= width {
        push_line(out, &left_right(&fila.nombre, &detail, width), codepage);
    } else if name_len + 1 + chars_len(&detail_no_subtotal) <= width {
        push_line(
            out,
            &left_right(&fila.nombre, &detail_no_subtotal, width),
            codepage,
        );
        push_line(out, &right_line(&subtotal, width), codepage);
    } else {
        push_left_wrapped(out, &fila.nombre, width, codepage);
        push_line(out, &right_line(&detail, width), codepage);
    }
}

fn texto_pago(pago: &PagoTicket) -> String {
    match pago.tipo.as_str() {
        "sucursal" => "Pago: a cuenta de la sucursal".to_string(),
        "mixto" => format!(
            "Pago: anticipo {} + efectivo {}",
            format_monto(pago.anticipo_centavos.unwrap_or(0)),
            format_monto(pago.efectivo_centavos.unwrap_or(0))
        ),
        _ => "Pago: efectivo".to_string(),
    }
}

/// Builds the raw ESC/POS ticket bytes for the configured paper width and codepage.
pub fn build_ticket(payload: &TicketPayload, config: &PrinterConfig) -> Vec<u8> {
    let width = config.columns();
    let codepage = config.codepage;
    let mut out = Vec::new();

    // ESC @ init, ESC t codepage.
    out.extend_from_slice(&[0x1B, 0x40]);
    out.extend_from_slice(&[0x1B, 0x74, codepage.escpos_code()]);

    // Logo (mapa de bits) arriba a la izquierda; el retroceso de una línea deja
    // el nombre de la empresa a su derecha, en columnas que no pisan el logo.
    out.extend_from_slice(&logo_empresa::comando_logo());
    out.extend_from_slice(&[0x1B, 0x6A, logo_empresa::RETROCESO_PUNTOS]);

    // Bold on for the company name, que esquiva las columnas del logo.
    out.extend_from_slice(&[0x1B, 0x45, 0x01]);
    push_centrado_con_sangria(
        &mut out,
        &payload.empresa.nombre,
        width,
        codepage,
        &[logo_empresa::COLUMNAS_LOGO + 1],
    );
    out.extend_from_slice(&[0x1B, 0x45, 0x00]);
    push_centered_wrapped(&mut out, &payload.empresa.linea, width, codepage);
    push_centered_wrapped(&mut out, &payload.empresa.direccion, width, codepage);
    push_centered_wrapped(
        &mut out,
        &format!("Cel.: {}", payload.empresa.telefonos),
        width,
        codepage,
    );
    push_separator(&mut out, width, codepage);

    out.extend_from_slice(&[0x1B, 0x45, 0x01]);
    push_centered_wrapped(&mut out, &payload.titulo, width, codepage);
    if payload.copia {
        push_line(&mut out, &center_line("COPIA", width), codepage);
    }
    out.extend_from_slice(&[0x1B, 0x45, 0x00]);
    out.extend_from_slice(&[0x1B, 0x61, 0x00]);

    push_line(
        &mut out,
        &left_right(&format!("N° {}", payload.numero), &payload.fecha, width),
        codepage,
    );
    push_separator(&mut out, width, codepage);
    if let Some(proveedor) = payload.proveedor.as_deref() {
        if !proveedor.trim().is_empty() {
            push_left_wrapped(
                &mut out,
                &format!("Proveedor: {proveedor}"),
                width,
                codepage,
            );
        }
    }
    push_separator(&mut out, width, codepage);
    for fila in &payload.filas {
        push_fila(&mut out, fila, width, codepage);
    }
    push_separator(&mut out, width, codepage);

    out.extend_from_slice(&[0x1B, 0x45, 0x01]);
    push_line(
        &mut out,
        &left_right("TOTAL", &format_monto(payload.total_centavos), width),
        codepage,
    );
    out.extend_from_slice(&[0x1B, 0x45, 0x00]);
    push_left_wrapped(&mut out, &texto_pago(&payload.pago), width, codepage);
    push_separator(&mut out, width, codepage);
    push_line(&mut out, "", codepage);
    let firma = if payload.firma.trim().is_empty() {
        default_firma()
    } else {
        payload.firma.clone()
    };
    push_left_wrapped(&mut out, &firma, width, codepage);

    // Feed 5 lines (head-to-cutter distance plus two lines of signature margin) and cut.
    out.extend_from_slice(&[0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x00]);
    out
}

/// Builds a short ESC/POS test ticket using the configured codepage.
pub fn build_test_ticket(config: &PrinterConfig) -> Vec<u8> {
    let codepage = config.codepage;
    let mut out = Vec::new();
    // ESC @ init, ESC t codepage.
    out.extend_from_slice(&[0x1B, 0x40]);
    out.extend_from_slice(&[0x1B, 0x74, codepage.escpos_code()]);
    push_line(&mut out, "Prueba de impresión", codepage);
    push_line(&mut out, "Recicladora - 3nStar RPT004", codepage);
    // Feed 5 lines and cut.
    out.extend_from_slice(&[0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x00]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enc(text: &str) -> Vec<u8> {
        let mut out = Vec::new();
        for ch in text.chars() {
            match ch {
                ' '..='~' => out.push(ch as u8),
                'á' => out.push(0xA0),
                'é' => out.push(0x82),
                'í' => out.push(0xA1),
                'ó' => out.push(0xA2),
                'ú' => out.push(0xA3),
                'ñ' => out.push(0xA4),
                'Ñ' => out.push(0xA5),
                'Á' => out.push(0xB5),
                'É' => out.push(0x90),
                'Í' => out.push(0xD6),
                'Ó' => out.push(0xE0),
                'Ú' => out.push(0xE9),
                'ü' => out.push(0x81),
                'Ü' => out.push(0x9A),
                '¿' => out.push(0xA8),
                '¡' => out.push(0xAD),
                '°' => out.push(0xF8),
                '½' => out.push(0xAB),
                other => panic!("unexpected character in golden test: {other}"),
            }
        }
        out
    }

    fn push_line(out: &mut Vec<u8>, line: &str) {
        out.extend(enc(line));
        out.push(0x0A);
    }

    fn example_payload(copia: bool) -> TicketPayload {
        TicketPayload {
            copia,
            empresa: EmpresaTicket {
                nombre: "Empresa Recicladora de Metales".to_string(),
                linea: "Recicladora de Materiales No Ferrosos".to_string(),
                direccion: "Km. 9½ Carretera nueva a León, frente a entrada Residencial Satélite Asososca 1c. arriba, Bodegas San Sebastián".to_string(),
                telefonos: "7869-6894".to_string(),
            },
            titulo: "ORDEN DE COMPRA O REQUISA DE MATERIALES".to_string(),
            numero: "00009".to_string(),
            fecha: "27/12/2026 02:49 p.m.".to_string(),
            proveedor: Some("Rosa Pérez".to_string()),
            filas: vec![
                FilaTicket {
                    nombre: "Cobre No. 2".to_string(),
                    cantidad: 199.0,
                    unidad: "lb".to_string(),
                    precio_centavos: 1100,
                    subtotal_centavos: 218900,
                },
                FilaTicket {
                    nombre: "Lata".to_string(),
                    cantidad: 58.0,
                    unidad: "lb".to_string(),
                    precio_centavos: 210,
                    subtotal_centavos: 12180,
                },
            ],
            total_centavos: 231080,
            pago: PagoTicket {
                tipo: "mixto".to_string(),
                anticipo_centavos: Some(150000),
                efectivo_centavos: Some(81080),
            },
            firma: "Firma del comprador: ____________________".to_string(),
        }
    }

    fn expected_logo() -> Vec<u8> {
        // GS v 0 0 xL xH yL yH (9 bytes por fila, 72 filas) + ESC j 24.
        let mut out = vec![0x1D, 0x76, 0x30, 0x00, 0x09, 0x00, 0x48, 0x00];
        out.extend_from_slice(&logo_empresa::MAPA_BITS);
        out.extend_from_slice(&[0x1B, 0x6A, 0x18]);
        out
    }

    fn expected_80mm(copia: bool) -> Vec<u8> {
        let mut out = Vec::new();
        // ESC @ init, ESC t 2 (CP850), logo + retroceso, ESC E 1 (bold).
        out.extend_from_slice(&[0x1B, 0x40, 0x1B, 0x74, 0x02]);
        out.extend_from_slice(&expected_logo());
        out.extend_from_slice(&[0x1B, 0x45, 0x01]);
        push_line(&mut out, "            Empresa Recicladora de Metales");
        out.extend_from_slice(&[0x1B, 0x45, 0x00]);
        push_line(&mut out, "     Recicladora de Materiales No Ferrosos");
        push_line(&mut out, "Km. 9½ Carretera nueva a León, frente a entrada");
        push_line(&mut out, "   Residencial Satélite Asososca 1c. arriba,");
        push_line(&mut out, "             Bodegas San Sebastián");
        push_line(&mut out, "                Cel.: 7869-6894");
        push_line(&mut out, "------------------------------------------------");
        out.extend_from_slice(&[0x1B, 0x45, 0x01]);
        push_line(&mut out, "    ORDEN DE COMPRA O REQUISA DE MATERIALES");
        if copia {
            push_line(&mut out, "                     COPIA");
        }
        out.extend_from_slice(&[0x1B, 0x45, 0x00, 0x1B, 0x61, 0x00]);
        push_line(&mut out, "N° 00009                   27/12/2026 02:49 p.m.");
        push_line(&mut out, "------------------------------------------------");
        push_line(&mut out, "Proveedor: Rosa Pérez");
        push_line(&mut out, "------------------------------------------------");
        push_line(&mut out, "Cobre No. 2       199 lb x C$ 11.00  C$ 2,189.00");
        push_line(&mut out, "Lata                  58 lb x C$ 2.10  C$ 121.80");
        push_line(&mut out, "------------------------------------------------");
        out.extend_from_slice(&[0x1B, 0x45, 0x01]);
        push_line(&mut out, "TOTAL                                C$ 2,310.80");
        out.extend_from_slice(&[0x1B, 0x45, 0x00]);
        push_line(&mut out, "Pago: anticipo C$ 1,500.00 + efectivo C$ 810.80");
        push_line(&mut out, "------------------------------------------------");
        push_line(&mut out, "");
        push_line(&mut out, "Firma del comprador: ____________________");
        out.extend_from_slice(&[0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x00]);
        out
    }

    fn expected_58mm(copia: bool) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(&[0x1B, 0x40, 0x1B, 0x74, 0x02]);
        out.extend_from_slice(&expected_logo());
        out.extend_from_slice(&[0x1B, 0x45, 0x01]);
        push_line(&mut out, "        Empresa Recicladora de");
        push_line(&mut out, "            Metales");
        out.extend_from_slice(&[0x1B, 0x45, 0x00]);
        push_line(&mut out, "  Recicladora de Materiales No");
        push_line(&mut out, "            Ferrosos");
        push_line(&mut out, " Km. 9½ Carretera nueva a León,");
        push_line(&mut out, "  frente a entrada Residencial");
        push_line(&mut out, " Satélite Asososca 1c. arriba,");
        push_line(&mut out, "     Bodegas San Sebastián");
        push_line(&mut out, "        Cel.: 7869-6894");
        push_line(&mut out, "--------------------------------");
        out.extend_from_slice(&[0x1B, 0x45, 0x01]);
        push_line(&mut out, "  ORDEN DE COMPRA O REQUISA DE");
        push_line(&mut out, "           MATERIALES");
        if copia {
            push_line(&mut out, "             COPIA");
        }
        out.extend_from_slice(&[0x1B, 0x45, 0x00, 0x1B, 0x61, 0x00]);
        push_line(&mut out, "N° 00009   27/12/2026 02:49 p.m.");
        push_line(&mut out, "--------------------------------");
        push_line(&mut out, "Proveedor: Rosa Pérez");
        push_line(&mut out, "--------------------------------");
        push_line(&mut out, "Cobre No. 2    199 lb x C$ 11.00");
        push_line(&mut out, "                     C$ 2,189.00");
        push_line(&mut out, "Lata  58 lb x C$ 2.10  C$ 121.80");
        push_line(&mut out, "--------------------------------");
        out.extend_from_slice(&[0x1B, 0x45, 0x01]);
        push_line(&mut out, "TOTAL                C$ 2,310.80");
        out.extend_from_slice(&[0x1B, 0x45, 0x00]);
        push_line(&mut out, "Pago: anticipo C$ 1,500.00 +");
        push_line(&mut out, "efectivo C$ 810.80");
        push_line(&mut out, "--------------------------------");
        push_line(&mut out, "");
        push_line(&mut out, "Firma del comprador:");
        push_line(&mut out, "____________________");
        out.extend_from_slice(&[0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x00]);
        out
    }

    #[test]
    fn golden_test_ticket_matches_expected_escpos_bytes() {
        let config = PrinterConfig::default();
        let bytes = build_test_ticket(&config);
        let mut expected = Vec::new();
        expected.extend_from_slice(&[0x1B, 0x40, 0x1B, 0x74, 0x02]);
        push_line(&mut expected, "Prueba de impresión");
        push_line(&mut expected, "Recicladora - 3nStar RPT004");
        expected.extend_from_slice(&[0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x00]);
        assert_eq!(bytes, expected);

        let cp1252 = PrinterConfig {
            codepage: Codepage::Cp1252,
            ..PrinterConfig::default()
        };
        let bytes_1252 = build_test_ticket(&cp1252);
        assert_eq!(&bytes_1252[..5], &[0x1B, 0x40, 0x1B, 0x74, 0x10]);
    }

    #[test]
    fn golden_80mm_original_matches_spec_example_bytes() {
        let config = PrinterConfig::default();
        let bytes = build_ticket(&example_payload(false), &config);
        assert_eq!(bytes, expected_80mm(false));
    }

    #[test]
    fn golden_80mm_copy_carries_copia_mark() {
        let config = PrinterConfig::default();
        let bytes = build_ticket(&example_payload(true), &config);
        assert_eq!(bytes, expected_80mm(true));
    }

    #[test]
    fn logo_es_un_mapa_de_bits_72x72_con_tinta() {
        assert_eq!(logo_empresa::LADO_PUNTOS, 72);
        assert_eq!(logo_empresa::COLUMNAS_LOGO, 6);
        assert_eq!(logo_empresa::RETROCESO_PUNTOS, 24);
        assert_eq!(logo_empresa::MAPA_BITS.len(), 72 * 9);
        let tinta: u32 = logo_empresa::MAPA_BITS.iter().map(|b| b.count_ones()).sum();
        assert!((1000..4000).contains(&tinta), "tinta inesperada: {tinta}");
    }

    #[test]
    fn logo_tiene_margen_blanco_y_tinta_esperados() {
        let mut limites = (72usize, 72usize, 0usize, 0usize);
        let mut tinta = 0u32;
        for y in 0..72usize {
            for x in 0..72usize {
                if logo_empresa::MAPA_BITS[y * 9 + x / 8] & (0x80 >> (x % 8)) != 0 {
                    tinta += 1;
                    limites.0 = limites.0.min(x);
                    limites.1 = limites.1.min(y);
                    limites.2 = limites.2.max(x);
                    limites.3 = limites.3.max(y);
                }
            }
        }
        assert_eq!(limites, (2, 4, 69, 67));
        assert_eq!(tinta, 1886);
    }

    #[test]
    fn el_nombre_no_se_imprime_encima_del_logo() {
        for width_mm in [80, 58] {
            let config = PrinterConfig {
                width_mm,
                ..PrinterConfig::default()
            };
            let bytes = build_ticket(&example_payload(false), &config);
            let texto = String::from_utf8_lossy(&bytes);
            let inicio = texto.find("Empresa").expect("nombre de la empresa en el ticket");
            let sangria = texto[..inicio]
                .chars()
                .rev()
                .take_while(|c| *c == ' ')
                .count();
            assert!(
                sangria >= logo_empresa::COLUMNAS_LOGO + 1,
                "{width_mm} mm: sangria {sangria} pisa el logo"
            );
        }
    }

    #[test]
    fn imprime_cantidad_con_un_decimal() {
        let mut payload = example_payload(false);
        payload.filas[0].cantidad = 0.5;
        payload.filas[0].subtotal_centavos = 550;
        let config = PrinterConfig::default();
        let bytes = build_ticket(&payload, &config);
        let texto = String::from_utf8_lossy(&bytes);
        assert!(texto.contains("0.5 lb"), "ticket sin decimal: {texto}");
    }

    #[test]
    fn golden_58mm_wraps_to_32_columns_and_copies() {
        let config = PrinterConfig {
            width_mm: 58,
            ..PrinterConfig::default()
        };
        let bytes = build_ticket(&example_payload(true), &config);
        assert_eq!(bytes, expected_58mm(true));
    }

    #[test]
    fn encodes_spanish_accents_in_cp850_and_cp1252() {
        let text = "áéíóúüñÑÁÉÍÓÚÜ¿¡½°";
        let cp850: Vec<u8> = encode_text(text, Codepage::Cp850);
        assert_eq!(
            cp850,
            vec![0xA0, 0x82, 0xA1, 0xA2, 0xA3, 0x81, 0xA4, 0xA5, 0xB5, 0x90, 0xD6, 0xE0, 0xE9,
                 0x9A, 0xA8, 0xAD, 0xAB, 0xF8]
        );
        let cp1252: Vec<u8> = encode_text(text, Codepage::Cp1252);
        assert_eq!(
            cp1252,
            vec![0xE1, 0xE9, 0xED, 0xF3, 0xFA, 0xFC, 0xF1, 0xD1, 0xC1, 0xC9, 0xCD, 0xD3, 0xDA,
                 0xDC, 0xBF, 0xA1, 0xBD, 0xB0]
        );
    }

    #[test]
    fn formats_integer_centavos_without_floats() {
        assert_eq!(format_monto(0), "C$ 0.00");
        assert_eq!(format_monto(1100), "C$ 11.00");
        assert_eq!(format_monto(12180), "C$ 121.80");
        assert_eq!(format_monto(218900), "C$ 2,189.00");
        assert_eq!(format_monto(231080), "C$ 2,310.80");
        assert_eq!(format_monto(150000), "C$ 1,500.00");
        assert_eq!(format_monto(81080), "C$ 810.80");
        assert_eq!(format_monto(-12000), "−C$ 120.00");
    }

    #[test]
    fn payment_line_variants_match_spec() {
        let efectivo = PagoTicket { tipo: "efectivo".to_string(), anticipo_centavos: None, efectivo_centavos: None };
        assert_eq!(texto_pago(&efectivo), "Pago: efectivo");
        let sucursal = PagoTicket { tipo: "sucursal".to_string(), anticipo_centavos: None, efectivo_centavos: None };
        assert_eq!(texto_pago(&sucursal), "Pago: a cuenta de la sucursal");
        let mixto = PagoTicket {
            tipo: "mixto".to_string(),
            anticipo_centavos: Some(150000),
            efectivo_centavos: Some(81080),
        };
        assert_eq!(
            texto_pago(&mixto),
            "Pago: anticipo C$ 1,500.00 + efectivo C$ 810.80"
        );
    }

    #[test]
    fn reads_printer_config_from_parametros_with_sane_defaults() {
        let defaults = PrinterConfig::from_parametros(&[]);
        assert_eq!(defaults, PrinterConfig::default());
        assert_eq!(defaults.width_mm, 80);
        assert_eq!(defaults.columns(), 48);
        assert_eq!(defaults.port, 9100);
        assert_eq!(defaults.copies, 1);
        assert_eq!(defaults.codepage, Codepage::Cp850);

        let entries = vec![
            ("impresora_ip".to_string(), "192.168.1.50".to_string()),
            ("impresora_puerto".to_string(), "9101".to_string()),
            ("impresora_nombre".to_string(), "3nStar RPT004".to_string()),
            ("impresora_ancho".to_string(), "58".to_string()),
            ("impresora_copias".to_string(), "2".to_string()),
            ("impresora_codepage".to_string(), "CP1252".to_string()),
            ("impresora_timeout_ms".to_string(), "5000".to_string()),
        ];
        let parsed = PrinterConfig::from_parametros(&entries);
        assert_eq!(parsed.ip.as_deref(), Some("192.168.1.50"));
        assert_eq!(parsed.port, 9101);
        assert_eq!(parsed.printer_name.as_deref(), Some("3nStar RPT004"));
        assert_eq!(parsed.width_mm, 58);
        assert_eq!(parsed.columns(), 32);
        assert_eq!(parsed.copies, 2);
        assert_eq!(parsed.codepage, Codepage::Cp1252);
        assert_eq!(parsed.timeout_ms, 5000);

        let invalid = vec![
            ("impresora_ancho".to_string(), "100".to_string()),
            ("impresora_copias".to_string(), "0".to_string()),
            ("impresora_puerto".to_string(), "nope".to_string()),
            ("impresora_codepage".to_string(), "UTF8".to_string()),
        ];
        let fallback = PrinterConfig::from_parametros(&invalid);
        assert_eq!(fallback.width_mm, 80);
        assert_eq!(fallback.copies, 1);
        assert_eq!(fallback.port, 9100);
        assert_eq!(fallback.codepage, Codepage::Cp850);
    }
}
