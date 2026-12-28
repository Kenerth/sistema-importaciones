# 05 — CrisMetal (sucursal · Tipitapa)

Sub-acopio de la empresa. Todos los días compra material y se lo lleva a la empresa principal.
Es un **proveedor-especial** (`es_sucursal`), no un cliente más.

## Por qué está separado

- Sus precios **no son los de los clientes**: tiene su propia lista (nunca hereda la general;
  un material sin precio de sucursal queda sin precio hasta que se le ponga).
- No puede aparecer en **Clientes**, ni en la **matriz de precios** (sería siempre el mejor y
  distorsiona), ni en el **precio promedio** de compra.
- Pero **sí** entra al **inventario** de la empresa y a los **reportes** de la empresa:
  dinero invertido, materiales comprados, facturas y ranking de proveedores (como «Tipitapa»).
- Además tiene su **cuenta** propia con anticipos diarios y saldo.

## Entrada en la app

- Ítem **CrisMetal** al final de la barra lateral (debajo de Reportes, separado con una línea).
  No está dentro de Reportes.
- Abre la pantalla «CrisMetal · Tipitapa» con tres sub-pestañas: **Compra**, **Facturas**,
  **Inventario** (solo eso: es control de la sucursal).

## Cuenta de la sucursal (franja superior, visible en todas las sub-pestañas)

- **Anticipos entregados**: suma de `entrega` de la cuenta.
- **Comprado por la sucursal**: suma de sus compras vigentes.
- **Saldo** = anticipos entregados − total de sus compras vigentes (R12):
  - saldo < 0 ⇒ **«A favor de la sucursal»** (verde; la empresa le debe: es su dinero ganado
    acumulado);
  - saldo > 0 ⇒ **«Pendiente de material»** (dinero entregado sin respaldar);
  - 0 ⇒ «Al día».
- Botón **Dar anticipo** (monto + nota opcional) → registra una `entrega`.
- Desplegable **«Ver movimientos de la cuenta»**: fecha, tipo (`Anticipo entregado`,
  `Aplicado por la compra T-00003`, `Devuelto por anulación de la compra T-00003`) y monto con
  signo.
- **Cada compra de la sucursal se aplica entera a la cuenta** (movimiento `aplicacion`); si
  la compra es mayor que el anticipo entregado, el saldo queda a favor de la sucursal.
- **Anular** una compra de sucursal agrega un movimiento `reverso` que devuelve lo aplicado.

## Sub-pestaña Compra

- Reutiliza la pantalla de Compra con estas diferencias:
  - **Proveedor fijo: Tipitapa** (sin selector, sin «Nuevo proveedor»); subtítulo «Sucursal
    CrisMetal — precios propios de la sucursal».
  - **Precios de la lista de la sucursal** (no la general). Al editar un precio y emitir,
    igual que en la empresa, se pregunta si se guarda como precio de la sucursal.
  - **Sin franja de anticipo manual**: la compra se aplica entera a la cuenta; no se elige
    cuánto pagar con anticipo.
  - **Numeración**: serie propia **T-00001**, `T-00002`… (independiente de la serie 00001 de
    la empresa).
  - Pestañas de compras propias (varias compras abiertas a la vez) con su propio borrador
    guardado aparte del de la empresa.
- Vista previa de la hoja: igual al talonario; número `N° T-00003`; la línea de pago dice
  **«Pago: a cuenta de la sucursal»**.
- Al emitir: tarjeta «Compra de sucursal T-00003 emitida» con «Total a cuenta de la sucursal:
  C$ 850.00»; botones **Imprimir otra copia**, **Descargar Excel**, **Ver en Facturas** (abre
  la sub-pestaña Facturas en esa compra), **Cerrar pestaña**.

## Sub-pestaña Facturas

- Lista **solo** las compras de la sucursal (números `T-…`), con buscador y el mismo panel de
  detalle de Facturas (Reimprimir/PDF, Descargar Excel, Corregir, Anular). No mezcla facturas
  de la empresa.

## Sub-pestaña Inventario

- Control de lo que compró la sucursal: tabla por material con **Comprado por la sucursal**
  (cantidad acumulada), movimientos y estado de cuenta con las filas `CrisMetal T-00001 ·
  compra a Tipitapa` y su acumulado.
- El inventario de la **empresa** (pantalla Inventario) incluye esos mismos ingresos: es el
  mismo libro; la sucursal solo tiene una vista filtrada.

## Ejemplos (aceptación)

| Caso | Datos | Resultado |
| --- | --- | --- |
| Precio de sucursal | Cobre No. 2 | C$ 8.50 (la lista general es C$ 10.00) |
| Compra T-00001 | Cobre No. 2: 400 lb (200+200) × 8.50; Lata 100 lb × 1.60 | Total **C$ 3,560.00** |
| Compra T-00002 | Cobre No. 1: 200 lb × 10.00; Bronce 80 lb × 7.00 | Total **C$ 2,560.00** |
| Cuenta | Anticipos 4,000 + 2,000; compras 3,560 + 2,560 | Saldo −120 ⇒ **C$ 120.00 a favor de la sucursal** |
| Compra T-00003 nueva | Cobre No. 2: 100 lb × 8.50 | Total C$ 850.00 ⇒ a favor **C$ 970.00**; stock de la empresa +100 lb |
| Anular T-00003 | motivo obligatorio | Compra anulada, libro revertido, saldo vuelve a **C$ 120.00** a favor |
| Inclusión | matriz de precios, promedio y Clientes | **no aparece**; en Reportes sí suma (dinero invertido, materiales, ranking como «Tipitapa») |

## Lo que está hecho en la demo

Implementado completo con datos fijos: pantalla, sub-pestañas, cuenta, precios propios,
serie T-, inventario filtrado, inclusión en inventario de la empresa, exclusión de clientes,
matriz y promedio. Capturas `24`–`27` y `28`–`29`.

## Lo que falta

- Backend: tabla `proveedor` con `es_sucursal`, serie `T`, validaciones de R12/R13, y el
  número reservado por rango para la serie T.
- Definir si la sucursal necesita su propio usuario/dispositivo o la opera la misma señora
  desde la PC del mostrador (hoy: la misma app, mismo dispositivo).
- Confirmar si «ganancia de la sucursal» debe verse como total acumulado o por día (ver
  `10-pendientes.md`).
