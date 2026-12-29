# 01 — Negocio y reglas

## El negocio

- **Empresa Recicladora de Metales** (Nicaragua). Compra material reciclable a proveedores
  locales (personas) y lo **exporta**: no vende localmente. Por eso el módulo de **ventas** es
  solo de control de inventario e ingresos (no tiene cliente comprador).
- Datos que van impresos en los documentos: nombre **Empresa Recicladora de Metales**,
  "Recicladora de Materiales No Ferrosos", dirección "Km. 9½ Carretera nueva a León, frente a
  entrada Residencial Satélite Asososca 1c. arriba, Bodegas San Sebastián", teléfonos
  "7869-6894". Título del documento: "ORDEN DE COMPRA O REQUISA DE MATERIALES".
  **Sin RUC.** Logo y título son editables (se cambiarán después).
- **Moneda**: córdoba (NIO), formato `C$ 1,234.56`. **Medidas**: libras (lb) y kilos (kg),
  mayormente libras. Los pesos admiten **hasta un decimal** (p. ej. `0.5` lb cuando se destara
  media libra); nunca dos decimales.
- **Una sola operadora** (persona mayor) en una PC Windows del mostrador; la app abre directo
  (sin login). **El socio** usa el celular: ve y cambia precios, agrega clientes, ve/descarga
  inventario y facturas; **no compra ni vende**.
- **Sucursal CrisMetal (Tipitapa)**: sub-acopio que todos los días le lleva a la empresa el
  material que compró. Tiene su cuenta aparte (ver `05-crismetal-sucursal.md`).
- **Pago**: siempre efectivo (la interfaz no pregunta el medio de pago).

## Glosario

| Término | Significado |
| --- | --- |
| **Material** | Cobre No. 2, Cobre No. 1, Bronce, Lata, Radiador Latón, Condensador, Acero Inoxidable, Aluminio Mixto, Hierro, Alambre, Batería, Hule, Litografía… (el catálogo se puede ampliar) |
| **Proveedor / cliente** | Persona a la que se le compra. Se puede crear con solo el nombre. |
| **Cliente común** | Proveedor especial con la **lista general** de precios (por defecto en Compra). |
| **Precio general** | Precio de la lista del cliente común para un material. |
| **Precio propio** | Precio de un material para un proveedor puntual (reemplaza al general). |
| **Precio aplicado** | El que queda copiado en el comprobante al emitirlo. |
| **Pesada** | Una línea de balanza: `peso`, `tara`; `neto = peso − tara`. Un material puede tener varias pesadas. |
| **Comprobante** | Compra (o venta) emitida. Inmutable. Tiene número, ítems y total. |
| **Anulación** | Dejar un comprobante sin efecto con un motivo; no se borra. |
| **Corrección** | Anular un comprobante y emitir uno nuevo que lo reemplaza (`corrigeA` / `reemplazadaPor`). |
| **Anticipo** | Dinero entregado a un proveedor antes de que traiga material. |
| **Aplicación** | Parte de una factura pagada con el anticipo del proveedor. |
| **Reverso** | Devolución del anticipo aplicado cuando se anula la factura. |
| **Inventario (libro)** | Lista de movimientos de stock (compras, ventas, ajustes, anulaciones). El stock es la suma. |
| **Inventario inicial** | Ajuste positivo para cargar lo que ya está en bodega sin pasar por una compra. |
| **Sucursal** | CrisMetal (Tipitapa), proveedor-especial con cuenta propia. |

## Reglas de negocio (numeradas; usadas por todas las specs)

**R1 — Comprobante inmutable y precio aplicado copiado.** Al emitir, cada ítem guarda el
precio que se aplicó. Cambiar la lista después no altera comprobantes anteriores. Un
comprobante no se edita ni se borra: se anula (con motivo) o se corrige (anular + nueva).

**R2 — Precios versionados.** Los precios se agregan (append), no se editan: rige el precio
más reciente con `vigente_desde` anterior al momento. Sin precio propio del cliente, rige el
general (**la sucursal no hereda la general: no tiene precio general**). Si no hay precio para
un material con pesadas, **no se puede emitir**: "Falta el precio de X".

**R3 — Precio editado en la factura.** Escribir un precio distinto en el campo de la factura
afecta **solo esa factura**. Al emitir, si difiere del precio de la lista del proveedor, el
sistema **pregunta** si se guarda como precio del proveedor para las próximas. El botón
«Cambiar precio» de la pantalla de Clientes actualiza la lista directo, sin pregunta.

**R4 — Aritmética de una compra.** `neto = peso − tara` (peso y tara con hasta un decimal; si
`tara > peso` → error "Revisar tara"). `cantidad` = suma de netos del material, redondeada a
un decimal. `subtotal = cantidad × precio por unidad` (precio en centavos; cantidad entera →
exacto; si la cantidad tiene fracción, redondeo *half-up* al centavo). `total` = suma de
subtotales. Sin `float` para plata.

**R5 — Unidades y normalización.** Cada material tiene una unidad de trabajo (lb por
defecto, kg opcional). El documento muestra **la unidad tal como se ingresó** (no convierte).
Para el libro de inventario se guarda además la cantidad normalizada en gramos:
`1 lb = 453.59237 g` exacto; `1 kg = 1000 g`; redondeo a gramo entero (al mostrarlo en la
unidad del material se redondea a un decimal).

**R6 — Redondeo al centavo.** Total exacto al centavo (half-up si hiciera falta).

**R7 — Inventario = libro de movimientos.** Stock = suma de movimientos: compra `+`, venta
`−`, inventario inicial `+`, anulación revierte (`−` para una compra anulada). Nunca un
contador mutable. El estado de cuenta muestra movimientos (nuevo→viejo) con referencia,
fecha, cantidad con signo y saldo acumulado.

**R8 — Anulación.** Requiere motivo (obligatorio). El comprobante queda `anulada` con motivo y
fecha; se agregan movimientos inversos en el libro; **el anticipo aplicado se devuelve** con un
movimiento `reverso`. No se borra nada.

**R9 — Corrección.** Corregir = anular (con motivo) + emitir una factura nueva que la
reemplaza; la nueva guarda `corrigeA` y la vieja `reemplazadaPor`.

**R10 — Numeración.** Series propias: compras de empresa `00001…` (5 dígitos), compras de
sucursal `T-00001…`, ventas `V-00001…`. El número se asigna **al emitir** (un borrador no
consume número). En producción la numeración se reserva en rangos por dispositivo para que
dos PC desconectadas no repitan número (ver 02/03).

**R11 — Anticipo de cliente.** Cuenta: `saldo = entregas + reversos − aplicaciones`. La
factura puede aplicar hasta `min(total, saldo)` (campo «Pagar con anticipo»; botón «Usar
todo»). Lo que no se aplica se paga en efectivo. La factura imprime el pago mixto
("Pago: anticipo C$ X + efectivo C$ Y"). Si el cliente cambia, el anticipo aplicado vuelve
a 0.

**R12 — Anticipo de la sucursal (CrisMetal).** Saldo de la sucursal = `anticipos entregados −
total de sus compras vigentes`. Cada compra de la sucursal se aplica **entera** a la cuenta.
Si el saldo es negativo ⇒ **a favor de la sucursal** (la empresa le debe: es su «ganancia»
acumulada); si es positivo ⇒ **pendiente de material** (dinero entregado sin respaldar).

**R13 — Sucursal (CrisMetal) separada de los clientes.** El proveedor de la sucursal es
**Tipitapa** (fijo). No aparece en Clientes, ni en la matriz de precios, ni en el precio
promedio. Sus precios son **una lista propia** (sin herencia de la general). Sus compras **sí
suman**: al inventario de la empresa (mismo libro, referencia «CrisMetal T-00001 · compra a
Tipitapa»), al dinero invertido, a los materiales comprados, a las facturas y al ranking de
proveedores de los reportes de la empresa. La pestaña Inventario de CrisMetal muestra **solo**
lo comprado por la sucursal.

**R14 — Precio promedio de compra.** Promedio **ponderado por libras** de lo pagado en
compras de la **empresa** dentro del lapso (1 día / 1 semana / 2 semanas / 3 semanas / 1 mes).
Excluye la sucursal y las facturas anuladas. Sin compras en el lapso ⇒ «—».

**R15 — Ventas (control).** Solo material, cantidad y precio (no hay cliente). Descuenta
inventario y registra ingreso; si la cantidad supera el stock, se bloquea con mensaje. Sin
costo/ganancia por ahora (ver 10-pendientes).

**R16 — Inventario inicial.** Ajuste positivo por material + cantidad (+ nota opcional). No es
compra: no suma al dinero invertido ni entra al precio promedio; aparece en el estado de
cuenta como «Inventario inicial».

**R17 — Materiales nuevos.** Se pueden agregar (nombre, unidad, precio general opcional).
Aparece en todas las pantallas. Sin precio general, el precio se escribe en la factura.

**R18 — Roles.** `operadora` (escritorio, sin login en el mostrador): todo el flujo de
mostrador. `jefe`/socio (móvil): ver inventario y facturas, descargar PDF/Excel, ver y cambiar
precios, agregar clientes; **no puede comprar ni vender**. El permiso se aplica en el servidor.

**R19 — Sin internet.** El escritorio opera contra su base local (SQLite) y sincroniza en
segundo plano; el número de factura se asigna del rango reservado. El móvil cachea lecturas.

## Ejemplos deterministas (aceptación)

| Caso | Cálculo | Resultado |
| --- | --- | --- |
| Pesadas de un material | 120 lb tara 0; 85 lb tara 6 | 120 + 79 = **199 lb** |
| Otro material | 60 lb tara 2 | **58 lb** |
| Subtotal Cobre No. 2 | 199 lb × C$ 11.00 | **C$ 2,189.00** |
| Subtotal Lata | 58 lb × C$ 2.10 | **C$ 121.80** |
| Total | 2,189.00 + 121.80 | **C$ 2,310.80** |
| Anticipo aplicado | anticipo del cliente C$ 1,500.00, «Usar todo» | aplicado **C$ 1,500.00**, efectivo **C$ 810.80** |
| Precio promedio Cobre No. 2 | (40 lb × 10.00 + 199 lb × 11.00) / 239 lb | **C$ 10.83** (1,083 centavos) |
| Peso a gramos | 199 lb × 453.59237 | **90,265 g** (redondeo entero) |
| Sucursal a favor | anticipos 6,000.00 − compras 6,120.00 | **C$ 120.00** a favor de la sucursal |
| Promedio en el mes de noviembre 2026 | compra 00001 (50 lb × 13.00 + 20 lb × 2.50) | C$ 700.00, 70 lb, 1 factura |

## Casos límite (mensajes que ve la usuaria)

- Tara mayor que el peso: texto rojo «Revisar tara» en la fila; no suma.
- Cantidad 0 en todas las pesadas: «Todavía no hay ninguna pesada cargada» (bloquea Vista
  previa).
- Material con pesadas y precio 0: «Falta el precio de <material>».
- Venta con cantidad > stock: «No hay suficiente en bodega: hay X lb de <material>».
- Anular/corregir sin motivo: el botón está inhabilitado.
- Cerrar pestaña con pesadas sin emitir: pide confirmación («Cerrar y descartar»).
- Intento de guardar un precio en la lista de la sucursal para un material nuevo sin precio de
  sucursal: el precio se pide en la factura y, si se guarda, crea el precio de la sucursal.

## Fuera de alcance (por ahora)

- Facturación fiscal (no hay RUC; la factura es un comprobante interno).
- Exportación/embarques, limpieza de material con merma, costo y ganancia por venta.
- Multi-sucursal múltiple (solo CrisMetal).
