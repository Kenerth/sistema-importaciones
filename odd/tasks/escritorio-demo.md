# Escritorio — diseño y frontend con datos fijos

Primer entregable: la interfaz de la app de escritorio (React + Vite, se ve en el navegador)
con datos fijos, para que la señora y el socio la prueben en 1920 × 1080. Sin backend, sin
Tauri y sin impresión real todavía. Contexto completo y reglas: `specs/guia/decisiones.md`.

## Specs

- **S1** — "quiero que ya dejemos primero que debe llevar o como se vera para que la señora se
  sienta comoda con como se ve" (el diseño de escritorio va antes del backend).
- **S2** — "si quieres usa datos fijos para poder simular el funcionamiento y poder
  mostrarselo a la señora".
- **S3** — "la moneda si es nio osea cordobas": importes en C$ con dos decimales.
- **S4** — "la balanza o pesa como le llaman ellos marca sin decimales osea si son 120 libras
  son 120 sin decimales": pesos enteros.
- **S5** — "la numeracion si hagamos una serie propia con formato de talonario": 00001 en
  adelante.
- **S6** — "lo que ira en la factura sera el logo y el titulo que creo que ambos se cambiaran
  despues pero si llevaran esos sin ruc".
- **S7** — "siempre se paga en efectivo": sin selector de medio de pago.
- **S8** — "ella solo tendra una computadora y tiene un socio que es el que vera los datos
  desde su celular pero no vendera ni comprara nada a lo mucho agregar clientes modidficar
  precios o ver y descargar inventario o facturas": el escritorio abre directo, sin login.
- **S9** — "no se pide nada para facturar ni cedula ni nada a lo mas se pide el nombre y no
  hay credito".
- **S10** — "debe haber un inventario como un estado de cuenta de un banco ... en ves del
  numero o nombre de transaccion el codigo de la factura y cuanto agrego al inventario de ese
  material ... cada inventario de cada material aparte ... un apartado de para ver el total de
  todos los materiales y poder descargarlos como pdf o imagen".
- **S11** — "reportes de cuanto material se compro en el lapso de 1 dia 1 semana,2semanas y un
  mes tambien ese mismo lapso de tiempo cuanto dinero se invirtio o se pago ... cuanto material
  hay de cada cosa en total actualmente ... quien fue el cliente que mas les vendio ...
  reporte de cual es el precio que tiene cada uno de los clientes que esta registrado y
  poderlo filtrar para ver quien tiene el mejor precio en cada material".
- **S12** — "en la parte de arriba o al iniciar elija el cliente y que le salgan todas las
  tablas de los materiales ... que se pueda poner el monto pesado el destare o la tara y que
  el programa reste la tara y haga un total y que sume todas las pesadas con el tare ...
  boton de mas ... vista previa de la factura donde se pueda descargar e imprimir".
- **S13** — "clientes a los cuales ya tengan precio de materiales ya preingresados pero ... toca
  un boton que diga cambiar precio pueda hacerlo y el precio nuevo se guarde como el nuevo
  precio que se le dara a ese cliente".
- **S14** — "un boton cuando ya se elija el cliente y es un cliente importante ahi nomas se
  pueda poner como agregar cliente y los precios que se le dieron en esa factura se le guarden
  en su campo".
- **S15** — "tiene que ir el nombre de la empresa la fecha y si alcanza la hora tambien el
  numero o id de la factura por si hay un error poder buscarla con el numero de factura ...
  un numero de telefono y direccion".
- **S16** — "se vendio tanto de cobre a tal precio y tu deduces el material del inventario".
- **S17** — "cada comprobante impreso se tiene que guardar en el historial agregar al material
  en inventario".
- **S18** — respuestas del dueño (2026-12-27): "En el navegador de esta máquina", pantalla
  "1920 × 1080", "Abre directo, sin contraseña", "Todas las secciones, con datos fijos".
- **S19** — "la tara no siempre es la misma al darle al boton de mas deja que la persona ponga
  ella su tara no la misma que la de la primer pesada".
- **S20** — "quiero que cuando se imprima de la opcion de volver a imprimir por si el cliente
  pide otra copia".
- **S21** — anticipo: "en el apartado de clientes haya un boton que sea dar anticipo tambien que
  se pueda ver cuanto anticipo tiene y que cuando se elija al cliente salga entre la lista de
  materiales y el proveedor cuando tiene de anticipo y que se pueda color un monto de cuanto
  pagara de ese anticipo y que quede guardado si quedo debiendo".
- **S22** — "aveces se tiene mas de un cliente a la ves despachandose entonces quiero que como
  las pestañas de un navegador se puedan tener varias compras al mismo tiempo y al final
  cuando termine haya un boton de cerrar pestaña".
- **S23** — "en el inventario agregar un boton que permita agregar mas materiales, tambien
  quiero un apartado de precio promedio de materiales esto agregalo en el inventario tambien
  en inventario quieo que dejes un boton para agregar el iventario que esta ya en bodega por
  que no lo puedo meter como una compra que ese boton me deje elegir el material y el monto".
- **S24** — "en reportes agrega mas lapsos de tiempos por ejemplo agrega 3 semanas y que pueda
  ver por meses por ejemplo si quiero ver lo que se hizo en el mes de febrero enero y asi con
  todos los meses pasados".
- **S25** — "abajo de reporte quiero que hagas otro boton que diga crismetal este es un
  subacopio que tiene la empresa el cual todos los dias lleva a la empresa pricipal el
  material que se compro ... cuando lo toques se abran subpestañas o botones donde salga casi
  lo mismo que en el principal con la diferencia que su unico cliente sera tipitapa ... solo
  veremos el apartado de compra facturas e inventario ... este cliente que tiene est tienda
  llamada tipitapa no la puedes incluir en los clientes de la empresa normal ... pero si
  quiero que se agregue al inventario de la empresa lo que esta sucursal compro".
- **S26** — "a esta empresa diario se le da un anticipo para que compre y pues en la tarde
  cuando llegue a dejar el material vemos con cuanto le quedo del anticipo o si tuvo
  ganancias ... cuando se le ingrese lo que vendio en compra poner cuanto gano en material y
  ver cuanto queda debiendo o favor".

## Tasks

| ID | Specs | Ruta | Commit |
| --- | --- | --- | --- |
| T1 | S1, S2 | inline | `6069562` |
| T2 | S1 | inline | `9202fa9` |
| T3 | S2, S3, S4, S5, S7 | inline | `6069562` |
| T4 | S12, S13, S14 | inline | `9202fa9` |
| T5 | S5, S6, S12, S15, S17 | inline | `9202fa9` |
| T6 | S15, S17 | inline | `9202fa9` |
| T7 | S9, S13, S14 | inline | `9e25289` |
| T8 | S10 | inline | `9e25289` |
| T9 | S16 | inline | `9e25289` |
| T10 | S11 | inline | `9e25289` |
| T11 | S1–S18 | inline | `9e25289` (verificado) |
| T12 | S19 | inline | tara vacía en cada pesada |
| T13 | S21 | inline | anticipos (Clientes, Compra, emisión) |
| T14 | S22 | inline | pestañas de compras |
| T15 | S20 | inline | "Imprimir otra copia" tras emitir |
| T16 | S19–S22 | inline | verificación y capturas 14–19 |
| T17 | S23–S26 | inline | modelo: sucursal, ajustes, precio promedio, serie T- |
| T18 | S23 | inline | Inventario: agregar material, inventario inicial, promedio |
| T19 | S24, S25 | inline | Reportes: 3 semanas, meses, apartados de sucursal, botón CrisMetal |
| T20 | S25, S26 | inline | Sección CrisMetal: sub-pestañas y cuenta de la sucursal |
| T21 | S23–S26 | inline | verificación, capturas 20–27, docs |

## Log

- **L1** — Pedido original del dueño (2026-12-27, primera conversación): crear un sistema para
  una empresa recicladora con app de escritorio y app móvil: ajustar precios de materiales,
  clientes con precios predefinidos, descargar facturas hechas en escritorio en PDF o Excel
  para enviarlas desde el teléfono, impresión en impresora térmica tipo voucher de banco,
  guardar foto/Excel/PDF de la factura, historial de compras y ventas. Pidió opinión sobre
  React Native + Tauri + PostgreSQL.
- **L2** — Peticiones del cliente final (2026-12-27): factura con nombre de empresa, fecha y
  hora, número de factura para buscarla, teléfono y dirección; botón "cambiar precio" que
  guarda el nuevo precio del cliente; cliente común editable; apartado para buscar cliente,
  ver precios y cambiarlos (también desde el celular); el celular no compra ni vende; botón
  para crear cliente desde la factura guardando los precios usados; carga manual tipo
  libreta: elegir cliente arriba, tabla de materiales, peso y tara por pesada, total por
  material y total general, botón "+" para más pesadas, precio editable en la fila del
  material, vista previa para imprimir/descargar.
- **L3** — Estado de cuenta (imagen): inventario con filas tipo estado de cuenta bancario, con
  el código de factura en lugar del nombre de la transacción; total por material aparte y
  total de todos los materiales descargable en PDF o imagen.
- **L4** — Respuestas de la ronda 2 (2026-12-27): NIO; balanza sin decimales; numeración serie
  propia de 5 dígitos; logo y título editables, sin RUC; todo efectivo; una operadora en la
  PC y el socio en el celular; peso a mano; cliente solo con nombre; reportes por 1 día,
  1 semana, 2 semanas y 1 mes; cliente que más vendió; matriz de precios por cliente y
  material; primero el frontend de escritorio con datos fijos, después backend, después móvil.
- **L5** — Decisiones de la demo (2026-12-27): se ve en el navegador de esta máquina, pantalla
  1920 × 1080, la app de escritorio abre directo sin contraseña, todas las secciones con datos
  fijos.
- **L6** — Demo terminada y verificada (2026-12-27): `pnpm typecheck` y `pnpm build` en verde.
  Recorridos comprobados con Chromium headless contra el servidor de desarrollo: compra con
  dos pesadas (199 lb) y otro material (58 lb), total C$ 2,106.00; cambio de precio en la
  factura (C$ 10.00 → C$ 11.00) y pregunta al emitir; emisión de la factura 00009 con
  movimiento en el inventario; corregir la 00008 (anula y abre borrador con su número);
  anular con motivo; venta con stock insuficiente bloqueada y venta de 10 lb que deja el
  stock en 229 lb; estado de cuenta por material; matriz de precios.
  Capturas en `specs/assets/capturas/`; brief en `specs/guia/diseno-escritorio.md`.
  Hallazgos corregidos: “Propio” aparecía en todas las filas del cliente común y la matriz
  marcaba como mejor a todos los proveedores cuando había empate de precio.

- **L7** — Segunda revisión del dueño (2026-12-27): tara manual en cada pesada, anticipos de
  clientes (dar, ver, aplicar a la factura, saldo pendiente), varias compras en pestañas con
  botón de cerrar pestaña, y reimpresión después de imprimir. Verificado con typecheck, build
  y recorridos headless: segunda pesada con tara vacía, anticipo de Rosa Pérez C$ 1,500.00
  aplicado (factura 00009: anticipo C$ 1,500.00 + efectivo C$ 689.00), "Dar anticipo" de
  C$ 500.00 → saldo C$ 2,000.00, dos pestañas con borradores independientes y cierre con
  confirmación, y botón "Imprimir otra copia" tras emitir.

- **L8** — Tercera ronda (2026-12-27): inventario (agregar material, inventario inicial,
  precio promedio con lapso), reportes (3 semanas, selector de meses, precios de sucursal
  aparte, botón CrisMetal) y sucursal CrisMetal/Tipitapa (sub-pestañas Compra/Facturas/
  Inventario, precios propios, serie T-, cuenta con anticipos y saldo a favor, suma al
  inventario y a los reportes de la empresa pero no a los clientes, matriz de precios ni
  promedio). Respuestas del dueño: promedio = lo pagado en compras en el lapso excluyendo
  sucursal y anuladas; la sucursal suma a todo pero no aparece en el ranking de mejores
  precios; saldo de la sucursal = anticipos entregados − total de compras; ganancia = saldo a
  favor de la sucursal. Verificado con typecheck, build y recorridos headless: inventario
  inicial de 50 lb (Cobre No. 2 pasa a 689 lb), material nuevo «Cobre Quemado» usable en
  Compra, promedio de Cobre No. 2 = C$ 10.83 (239 lb, sin sucursal ni anulada), mes de
  noviembre 2026 (C$ 700, 70 lb, 1 factura), T-00003 emitida por C$ 850.00 con la cuenta de
  la sucursal en C$ 970.00 a favor, Tipitapa ausente de Clientes y de Facturas de la empresa.

- **L9** — Ajuste del dueño (2026-12-27): el botón CrisMetal no va dentro de Reportes, va
  como ítem al final de la barra lateral, debajo de Reportes. Verificado por captura y
  recorrido: ítem "CrisMetal" al fondo del menú, Reportes sin la tarjeta, clic abre la
  sección y el ítem queda activo.
