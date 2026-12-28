# Descripción del proyecto

## Qué es

Sistema de gestión para una empresa recicladora de metales no ferrosos en Nicaragua. Cubre la compra de material a proveedores locales, el control de inventario por material, la emisión de comprobantes impresos en impresora térmica de voucher, el historial de documentos y la exportación a PDF/Excel. Se compone de una app de escritorio para el mostrador, una app móvil para el socio y el registro contable de un sub-acopio propio (CrisMetal · Tipitapa).

El negocio compra material a proveedores locales y luego lo exporta; el módulo de ventas existe solo para controlar inventario e ingresos, por lo que las ventas no registran comprador.

## Para quién

- **Operadora del mostrador**: persona mayor que opera la PC Windows del mostrador; hace todas las tareas del mostrador (compras, ventas, clientes, precios, anticipos, inventario, reportes) sin iniciar sesión en el escritorio.
- **Jefe (el socio)**: usa la app móvil con usuario y contraseña; consulta inventario y facturas, cambia precios y agrega clientes; no puede comprar ni vender.
- **Administrador**: rol de sistema con acceso total, creado por el instalador.
- **CrisMetal (sucursal de Tipitapa)**: sub-acopio propio que funciona como proveedor especial, no como cliente.

## Problema que resuelve

- La libreta de pesadas en papel obliga a recalcular a mano pesadas, taras, precios por libra y totales.
- Los precios de compra por proveedor y material cambian con frecuencia y no deben quedar ambiguos: hoy se versionan y aplica siempre el precio vigente más reciente.
- Los comprobantes emitidos deben ser inmutables: no se editan ni se borran, se anulan con motivo o se corrigen con un documento nuevo vinculado.
- El inventario debe derivarse de un libro de movimientos y no de un contador editable, para que compras, ventas, inventario inicial y anulaciones cuadren siempre.
- Los anticipos entregados a clientes y a la sucursal deben llevar saldo exacto y aplicarse a las facturas sin duplicar dinero.
- El mostrador debe seguir operando sin internet y sincronizar en segundo plano cuando haya conexión.

## Funcionalidades principales

1. **Compra por material con pesadas**: alta de comprobante con una o varias pesadas por material (peso, tara manual, neto), precio aplicado editable, total a pagar y borradores por pestaña.
2. **Proveedores y precios versionados**: cliente común con precios generales, precios propios por proveedor, cambio de precio con historial append-only y aviso al emitir si el precio fue cambiado en la factura.
3. **Vista previa, emisión e impresión**: hoja del comprobante, descarga PDF/Excel, asignación de número al emitir y copias posteriores marcadas como copia.
4. **Facturas**: listado con búsqueda por número/proveedor/material, detalle, reimpresión, descarga, anulación con motivo obligatorio y corrección por anulación + nueva factura vinculada.
5. **Clientes**: listado sin la sucursal, ficha con teléfono/notas, tabla de precios por material con estado Propio/General y cambio de precio, saldo de anticipos y movimientos.
6. **Anticipos**: entrega de dinero a cuenta, aplicación automática a la compra (hasta `min(total, saldo)`), pago mixto impreso, reverso al anular.
7. **Inventario**: libro de movimientos por material (compra, venta, inventario inicial, anulación), estado de cuenta estilo banco con saldo, inventario inicial como ajuste positivo, precio promedio ponderado por ventana de tiempo.
8. **Ventas**: registro por material con cantidad, precio y control de stock insuficiente; serie `V-`.
9. **Reportes**: dinero invertido, materiales comprados, ventas, comprobantes, ranking de proveedores, matriz de precios por proveedor y comparativo de precios de la sucursal; ventanas de 1 día a 1 mes y por mes.
10. **CrisMetal (sucursal)**: sub-acopio con lista de precios propia, serie `T-`, cuenta corriente contra la empresa (anticipos entregados vs comprado) y sub-pestañas Compra/Facturas/Inventario.
11. **Materiales**: alta de material nuevo con unidad lb/kg y precio general opcional.
12. **Sincronización y operación sin conexión**: el escritorio escribe primero en local y sincroniza en segundo plano; la app móvil cachea lecturas.
13. **Instalador y respaldo**: instalación única en la PC del mostrador con servidor, base de datos, servicio de arranque automático, asistente de primera vez y respaldo diario.

## Fuera de alcance

- Factura fiscal, envíos/exportaciones, limpieza/merma, costo y ganancia por venta, y más de una sucursal.
- Impresión física real, inicio de sesión de la operadora y modo oscuro en la demo actual del escritorio.
- Impresión desde el móvil y ticket configurable.
- El móvil no puede comprar, vender, anular/corregir, dar anticipos, registrar inventario inicial ni crear materiales.
