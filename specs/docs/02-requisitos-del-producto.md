# Requisitos del producto

## 1. Introducción

El sistema es la herramienta de trabajo de una recicladora de metales no ferrosos en Nicaragua. Permite comprar material a proveedores locales pesada por pesada, controlar el inventario por material, emitir comprobantes impresos en impresora térmica de voucher, consultar el historial de documentos y exportarlos a PDF y Excel.

Lo usan la operadora del mostrador en la PC del negocio, el socio (jefe) desde su teléfono y la administración del sub-acopio propio de Tipitapa (CrisMetal). El módulo de ventas sirve para controlar inventario e ingresos; el negocio exporta el material, por lo que las ventas no registran comprador.

**¿Qué resuelve?**

- Calcula pesadas, taras, precios por libra y totales sin hacer cuentas a mano.
- Mantiene los precios por proveedor y material ordenados en el tiempo, sin ambigüedad sobre cuál rige.
- Conserva los comprobantes emitidos sin cambios: solo se anulan con motivo o se corrigen con un documento nuevo vinculado.
- Deriva el inventario de un libro de movimientos, no de un contador editable.
- Lleva el saldo exacto de los anticipos de clientes y de la sucursal, y los aplica a las facturas.
- Permite seguir operando sin internet y sincronizar cuando vuelve la conexión.

## 2. Visión General del Sistema

**Etapas del ciclo de vida:**

1. **Instalación única:** se instala el sistema en la PC del mostrador; un asistente de primera vez prepara los datos base (materiales, precios, cliente común, sucursal, usuario del socio) y no vuelve a ejecutarse.
2. **Operación diaria del mostrador:** la operadora abre el sistema y trabaja sin iniciar sesión: elige proveedor, carga pesadas por material, ve la vista previa y emite el comprobante con su número.
3. **Gestión de clientes y precios:** se agregan clientes, se entregan anticipos y se cambian precios; cada cambio queda como una versión nueva.
4. **Inventario y reportes:** cada compra, venta, inventario inicial o anulación mueve el libro de inventario; los reportes resumen lo invertido, lo comprado, las ventas y los precios por proveedor.
5. **Sub-acopio CrisMetal:** la sucursal compra con su propia lista de precios y su propia serie; su cuenta corriente contra la empresa se salda con anticipos entregados.
6. **Consulta del socio desde el móvil:** el jefe consulta inventario, facturas y estados de cuenta, cambia precios y agrega clientes.
7. **Respaldo y continuidad:** un respaldo diario guarda la información; el sistema arranca solo tras reiniciar y la actualización conserva los datos.

**Roles:**

| Rol | ¿Qué puede hacer? |
| --- | --- |
| Operadora | Todo el mostrador: comprar, vender, anular, corregir, entregar y aplicar anticipos, registrar inventario inicial, crear materiales y precios, consultar reportes. Opera en la PC del mostrador sin iniciar sesión. |
| Jefe (socio) | Consulta inventario y estados de cuenta, busca y descarga facturas, consulta reportes, cambia precios y agrega clientes. No puede comprar ni vender. |
| Administrador | Acceso total al sistema, incluida la administración de usuarios y la configuración. |

## 3. Cómo está organizado el sistema

El sistema tiene tres partes:

- **Aplicación de escritorio:** es el mostrador. Reúne compra con pestañas y borradores, vista previa e impresión, facturas, clientes, inventario, ventas, reportes y el espacio propio de CrisMetal. Funciona con una copia local de los datos para no depender de internet.
- **Servicio central:** guarda la información oficial del negocio, aplica las reglas de negocio, controla usuarios y permisos y sincroniza los cambios entre la PC y el teléfono. En la instalación principal vive en la misma PC del mostrador; puede trasladarse a un servidor externo sin cambiar el funcionamiento.
- **Aplicación móvil:** es la herramienta del socio. Consulta y descarga información, cambia precios y agrega clientes, con una copia local para leer sin conexión.

## 4. Base de Datos

Los datos se agrupan por tema:

| Grupo | Tablas / entidades que incluye |
| --- | --- |
| Organización y usuarios | sucursal, usuario, dispositivo, parametro, auditoria |
| Catálogo y precios | material, precio |
| Terceros | proveedor |
| Comprobantes | comprobante, comprobante_item, comprobante_item_pesada, comprobante_pago, adjunto |
| Inventario | ajuste_inventario (el libro de movimientos es una vista derivada llamada movimiento_inventario) |
| Anticipos | movimiento_anticipo |
| Sincronización y numeración | rango_numeracion, cambio, cola local de operaciones pendientes (outbox) y cursor de sincronización (sync_cursor) |

**Reglas importantes:**

- **Identificadores:** cada registro nace con un identificador único generado en el dispositivo que lo crea; enviarlo dos veces no duplica nada.
- **Fechas:** se guardan en hora universal y se muestran en la hora local de Nicaragua.
- **Dinero y pesos:** el dinero se guarda en centavos enteros y los pesos en enteros, nunca con decimales flotantes.
- **Borrado lógico:** las entidades de catálogo y terceros se desactivan con una marca de activo; los comprobantes no se borran ni se editan, solo se anulan con motivo.
- **Unicidad:** no puede haber dos comprobantes con la misma serie y número; un material no puede repetirse por nombre; el usuario no puede repetirse por nombre de usuario.
- **Precios:** solo se agregan versiones nuevas; rige siempre la más reciente anterior al momento consultado.
- **Consistencia de comprobantes:** el total es la suma de subtotales; cada subtotal es cantidad por precio redondeado al centavo; la cantidad comprada es la suma de los netos de las pesadas; la tara nunca supera el peso; un comprobante anulado exige motivo y fecha de anulación; las ventas siempre son de la empresa y sin proveedor; el stock no puede quedar negativo.
- **Sucursal:** una compra de sucursal siempre es del proveedor sucursal y se aplica entera contra la cuenta de la sucursal.

## 5. Módulos Principales del Sistema

- **Servicio central (API):** expone las operaciones del negocio (autenticación, dispositivos, materiales, proveedores, precios, compras, ventas, ajustes de inventario, anticipos, consultas, reportes, sincronización y adjuntos), valida permisos y reglas, y es la fuente oficial de los datos.
- **Base de datos:** almacena el modelo completo del negocio con las reglas de integridad descritas arriba, tanto en el servicio central como en la copia local de cada dispositivo.
- **Aplicación de escritorio:** resuelve toda la operación del mostrador y del sub-acopio; incluye la generación de documentos descargables y la impresión del comprobante térmico.
- **Aplicación móvil:** resuelve la consulta y la gestión liviana del socio, con lectura sin conexión y envío de cambios cuando hay red.
- **Reglas de negocio compartidas:** los cálculos de pesadas, precios, anticipos, inventario, promedios y formatos son los mismos para escritorio, móvil y servicio central.

## 6. Pantallas Principales

**Escritorio (zona de trabajo del mostrador):**

- **Compra:** carga de la compra por material con pesadas, precios, anticipo y total; trabaja con pestañas y borradores por compra.
- **Vista previa y emisión:** hoja del comprobante lista para imprimir o descargar; confirma la emisión y entrega el número.
- **Facturas:** historial con búsqueda, detalle, reimpresión, descarga, anulación y corrección.
- **Clientes:** lista de clientes, ficha con anticipos y movimientos, y tabla de precios con cambio de precio.
- **Inventario:** stock por material, promedio de compra por período y estado de cuenta con el libro de movimientos.
- **Ventas:** registro de salidas con control de stock y lista de últimas ventas.
- **Reportes:** indicadores por período o por mes, ranking de proveedores, matriz de precios y comparativo de la sucursal.
- **CrisMetal:** espacio separado de la sucursal con su cuenta corriente y las sub-pestañas Compra, Facturas e Inventario.

**Móvil (zona del socio):**

- **Ingreso:** inicio de sesión con email o usuario y contraseña.
- **Clientes:** lista con búsqueda, precios y saldo de anticipo por cliente.
- **Ficha del cliente:** datos, saldo de anticipo y cambio de precios.
- **Inventario:** stock y estado de cuenta.
- **Facturas:** búsqueda, resultados y detalle.
- **Ver documento:** vista adaptada del comprobante con descarga o envío.

No hay zona pública: todo el sistema es de uso interno del negocio.

## 7. Autenticación y Seguridad

- **Sesión en escritorio:** la PC del mostrador está registrada previamente como operadora y funciona sin inicio de sesión; el dispositivo se vincula con un código de un solo uso.
- **Sesión en móvil:** el socio inicia sesión con usuario y contraseña; la sesión se renueva automáticamente y se puede cerrar desde la aplicación.
- **Roles y permisos:** operadora, jefe y administrador, con la matriz de la sección 2; el servicio central rechaza cualquier operación fuera de permiso, incluso si el cliente la intenta (por ejemplo, una compra o venta desde el móvil).
- **Contraseñas:** nunca se guardan en texto visible; se almacenan cifradas con un algoritmo de hash moderno.
- **Transporte:** la comunicación viaja cifrada cuando el servicio se expone más allá de la PC del mostrador.
- **Auditoría:** las acciones sensibles se registran en una bitácora de solo agregado con usuario, acción, entidad y valores antes y después.
- **Respaldo:** un respaldo diario automático conserva la información, con retención de 30 días.

## 8. Servicios Externos

| Servicio | Para qué se usa |
| --- | --- |
| Impresora térmica de voucher | Imprimir el comprobante al emitir y las copias posteriores, con el ancho configurado (80 mm o 58 mm). |
| Almacenamiento de archivos | Guardar fotos, PDF y Excel adjuntos a los comprobantes (disco local de la PC o almacenamiento compatible en el servidor). |
| Carpeta sincronizada (opcional) | Copiar los respaldos diarios a una carpeta compartida o servicio de nube configurado por el dueño. |

## 9. Flujos Principales del Sistema

**Compra de empresa**

1. La operadora abre una compra nueva (o una pestaña existente).
2. Elige el proveedor; el sistema carga los precios que le corresponden (propios o generales).
3. Carga una o más pesadas por material: peso y tara manual; el neto se calcula solo.
4. Ajusta el precio si hace falta; si lo cambia, el sistema lo marca.
5. Si el proveedor tiene saldo de anticipo, decide cuánto aplicar; el resto se paga en efectivo.
6. Ve la vista previa y emite: el sistema asigna el número, mueve el inventario y aplica el anticipo.
7. Imprime el comprobante o lo descarga en PDF/Excel.

**Anulación y corrección**

1. La operadora busca la factura y elige Anular o Corregir.
2. Escribe el motivo (obligatorio).
3. Al anular, el inventario se revierte y el anticipo aplicado se devuelve a la cuenta del cliente.
4. Al corregir, se anula la factura original y se abre una compra nueva vinculada con los mismos datos.

**Registro de venta**

1. La operadora elige material, cantidad y precio.
2. El sistema muestra el stock disponible y bloquea la operación si no alcanza.
3. Al registrar, el inventario se descuenta y la venta queda en el historial con su número.

**Inventario inicial y libro de movimientos**

1. La operadora registra la cantidad inicial de un material; queda como ajuste positivo, no como compra.
2. Cada compra suma, cada venta resta y cada anulación revierte.
3. El estado de cuenta muestra cada movimiento con su referencia, monto con signo y saldo acumulado.
4. El promedio de compra por libra se calcula sobre compras de empresa vigentes en la ventana elegida (excluye sucursal y anuladas).

**Anticipos de cliente**

1. La operadora entrega un anticipo desde la ficha del cliente.
2. Al emitir una compra, el sistema aplica como máximo el total de la factura o el saldo disponible, lo que sea menor.
3. El comprobante muestra el pago mixto (anticipo aplicado + efectivo).
4. Al anular la compra, el anticipo vuelve al saldo del cliente.

**Compra de sucursal (CrisMetal)**

1. La operadora entra a CrisMetal y a su sub-pestaña Compra; el proveedor es siempre Tipitapa.
2. Carga pesadas con los precios propios de la sucursal.
3. Al emitir se asigna un número de la serie de sucursal y el total se carga entero a la cuenta de la sucursal.
4. La cuenta muestra anticipos entregados, comprado por la sucursal y saldo: a favor de la sucursal, pendiente de material o al día.
5. La compra suma al inventario y a los reportes de la empresa, pero la sucursal no aparece como cliente, ni en la matriz de precios, ni en el promedio de compra.
6. Al anular una compra de sucursal, el monto se devuelve a la cuenta.

**Cambio de precio**

1. La operadora o el socio elige un cliente y un material.
2. Ingresa el precio nuevo; queda registrado como versión nueva a partir de ese momento.
3. Las facturas ya emitidas no cambian porque guardan una copia del precio aplicado.

**Sincronización**

1. El escritorio guarda cada operación localmente y la deja en cola.
2. Cuando hay conexión envía la cola en lotes; cada operación se confirma o devuelve error.
3. El dispositivo descarga los cambios de los demás y los aplica completos.
4. Si no hay conexión, la numeración sale de rangos reservados; al agotarse el rango no se emite hasta sincronizar.

**Reportes y consulta**

1. La operadora o el socio elige un período (1 día a 1 mes) o un mes específico.
2. El sistema muestra dinero invertido, materiales comprados, ventas, facturas del lapso, ranking de proveedores y matriz de precios.

## 10. Casos de Uso por Tipo de Usuario

**Operadora (escritorio)**

- Abrir una compra nueva, cambiar de pestaña y descartar borradores.
- Elegir, buscar y crear proveedores.
- Cargar y quitar pesadas por material; corregir precios en la factura.
- Aplicar anticipo a una compra.
- Emitir, imprimir, reimprimir y descargar comprobantes.
- Buscar facturas, anularlas y corregirlas con motivo.
- Ver y dar anticipos a clientes; cambiar precios; agregar clientes.
- Consultar inventario, promedio de compra y estado de cuenta.
- Agregar materiales y registrar inventario inicial.
- Registrar ventas y consultar últimas ventas.
- Consultar reportes y matriz de precios.
- Trabajar en el espacio de CrisMetal: compra, facturas y su inventario.
- Dar anticipos a la sucursal y consultar sus movimientos de cuenta.

**Jefe (móvil)**

- Iniciar y cerrar sesión.
- Buscar clientes y ver su ficha con saldo de anticipo.
- Agregar un cliente nuevo.
- Cambiar el precio de un cliente por material.
- Consultar inventario y estado de cuenta.
- Buscar facturas y ver su detalle.
- Descargar o compartir facturas en PDF o Excel.
- Consultar reportes.

**Administrador**

- Todo lo de la operadora y la gestión de usuarios y configuración base.

## 11. Resumen General del Sistema

| Aspecto | Detalle |
| --- | --- |
| Módulos | 5: servicio central, base de datos, aplicación de escritorio, aplicación móvil, reglas de negocio compartidas |
| Pantallas | 14: 8 de escritorio y 6 móviles |
| Endpoints | 28 operaciones públicas del servicio central |
| Tablas / entidades | 19: 17 del servicio central más 2 locales de sincronización; 1 vista derivada de inventario |
| Roles | 3: operadora, jefe, administrador |
| Permisos | Operadora: todo el mostrador; jefe: consulta, precios y clientes; administrador: todo |
| Métodos de pago | Efectivo y anticipo aplicado (pago mixto: anticipo + efectivo); compras de sucursal a cuenta |
| Moneda | Córdoba nicaragüense, en centavos enteros |
| Medidas | Libras y kilogramos; pesos enteros convertidos a gramos para el libro de inventario |
