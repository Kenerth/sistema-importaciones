# 10 — Pendientes (decisiones abiertas)

Cosas que falta decidir o que el dueño/cliente debe confirmar. Cada una: pregunta concreta,
quién decide y qué se asume mientras tanto. Al resolverse se anota en `specs/guia/decisiones.md` y se
actualiza la spec que corresponda.

## Para el dueño / cliente

| # | Pregunta | Se asume mientras tanto |
| --- | --- | --- |
| P1 | ~~**Modelo de impresora térmica**~~ **Respondida (2026-12-28)**: 3nStar **RPT004**, rollo térmico **80 mm**, conexiones **USB + red LAN**, cortador automático, 230 mm/s. Falta confirmar con el vendedor que sea **ESC/POS** (el listado no lo dice). | Ancho 80 mm en el módulo ESC/POS; USB como conexión principal y LAN como alternativa; falta prueba física. |
| P2 | **Logo definitivo y título del documento** (¿sigue "ORDEN DE COMPRA O REQUISA DE MATERIALES"?). **Decisión del dueño (2026-12-28): queda para el final**, junto con los datos definitivos de la empresa. | Los del talonario (`EMPRESA` en `frontend/src/data/mock.ts`); logo y título editables. |
| P3 | **Ganancia de la sucursal**: ¿basta el saldo «a favor» acumulado o quieren verla por día (con corte diario)? | Saldo acumulado (R12). |
| P4 | ¿La **sucursal** la opera la misma señora desde la PC o alguien más (otro dispositivo/usuario)? | Misma app y misma PC. |
| P5 | **App móvil**: ¿el socio necesita ver Reportes también, o solo Clientes/precios, Inventario y Facturas? | Solo lo pedido (07). |
| P6 | ¿El socio debe poder ver la **cuenta de CrisMetal** (saldo a favor) desde el celular? | No por ahora. |
| P7 | ¿Se quiere seguir con **exportación/embarques** y **limpieza de material con merma** en la próxima fase? | Anotados, fuera de esta fase. |
| P8 | ¿La venta necesita **comprador** o queda solo material+precio? | Solo material+precio (R15). |
| P9 | **Respaldos**: ¿copiar además a una carpeta sincronizada (Drive/Dropbox) o a un correo? | Carpeta local + opción de carpeta sincronizada. |
| P10 | **Acceso del móvil**: ¿Tailscale en la PC (recomendado) o VPS? | Tailscale para el acceso remoto. |

## Para el equipo técnico

| # | Tema | Propuesta |
| --- | --- | --- |
| T1 | Esquema Drizzle PG + SQLite, migraciones y seeds. | Según 02. |
| T2 | `packages/shared`: mudar `calc.ts` de la demo y escribirlos tests (09). | Primera tarea de código del backend. |
| T3 | Tauri 2 + módulo Rust de impresión (06). | Después de SQLite/sync. |
| T4 | Número de operaciones del outbox por lote y tamaño del rango de numeración (p. ej. 100). | 200 ops / 100 números. |
| T5 | Ventas offline que dejan stock negativo al sincronizar: rechazar la segunda con aviso y ofrecer ajuste manual. | Como en 03. |
| T6 | `adjunto` en servidor local (disco) vs MinIO: carpeta del servidor con nombres por uuid + sha256. | Disco local primero. |
| T7 | Exportación a Excel real (ExcelJS) y PDF (pdfmake) fuera del navegador/Tauri. | En la app Tauri. |
| T8 | Job de GitHub Actions `windows-latest` que arma el `.exe` (08). | Cuando existan `apps/api` y `src-tauri`. |
| T9 | CI actual: solo typecheck/build del escritorio en Ubuntu (`ci.yml`). | Agregar tests al crear `packages/shared`. |
| T10 | Reparar/usar `Sucursal` como organización vs `proveedor.es_sucursal` (dos conceptos). | Mantener ambos: `sucursal` (organización) y proveedor-especial Tipitapa. |

## Cosas que ya quedaron resueltas (para no volver a preguntar)

- Moneda NIO, pesos enteros, 1 lb = 453.59237 g, redondeo al centavo, sin RUC, siempre
  efectivo, cliente solo con nombre, numeración serie propia (C/T/V).
- Anular con motivo + corrección vinculada; precio tipeado = solo esa factura, al emitir
  pregunta si se guarda para el proveedor; «Cambiar precio» en Clientes actualiza la lista.
- Anticipos: cliente aplica hasta min(total, saldo); sucursal aplica entero; anular devuelve
  con reverso.
- Inventario inicial sin precio; precio promedio = lo pagado en compras del lapso, excluye
  sucursal y anuladas; CrisMetal suma a reportes/inventario pero no a Clientes/matriz/promedio.
- Servidor en la PC del mostrador (instalador único, asistente una sola vez, servicios
  automáticos, respaldo diario); VPS después, mismo código.
