import { expect, type Locator, type Page } from '@playwright/test'

/** Exact amounts from specs/guia/09-pruebas-y-aceptacion.md, in integer centavos. */
export const CENTAVOS = {
  cobre2General: 1000,
  cobre1General: 1200,
  lataGeneral: 200,
  cobre2Factura: 1100,
  lataFactura: 210,
  compraCobre2: 218900,
  compraLata: 12180,
  compraTotal: 231080,
  anticipo1500: 150000,
  efectivo1500: 81080,
  anticipo3000: 300000,
  aplicado3000: 231080,
  saldo3000: 68920,
  promedioCobre2: 1083,
  promedioLibras: 239,
  promedioInvertido: 258900,
  sucursalCobre2: 850,
  sucursalAnticipos: 600000,
  sucursalT1: 356000,
  sucursalT2: 256000,
  sucursalCompras: 612000,
  sucursalFavor: 12000,
  sucursalT3: 85000,
  sucursalFavorConT3: 97000,
  noviembreInvertido: 70000,
} as const

/** Exact display strings in Nicaraguan córdobas as rendered by the desktop app. */
export const MONTO = {
  cobre2General: 'C$ 10.00',
  cobre1General: 'C$ 12.00',
  lataGeneral: 'C$ 2.00',
  cobre2Factura: 'C$ 11.00',
  lataFactura: 'C$ 2.10',
  compraCobre2: 'C$ 2,189.00',
  compraLata: 'C$ 121.80',
  compraTotal: 'C$ 2,310.80',
  anticipo1500: 'C$ 1,500.00',
  efectivo1500: 'C$ 810.80',
  anticipo3000: 'C$ 3,000.00',
  saldo3000: 'C$ 689.20',
  promedioCobre2: 'C$ 10.83',
  promedioInvertido: 'C$ 2,589.00',
  sucursalCobre2: 'C$ 8.50',
  sucursalLata: 'C$ 1.60',
  sucursalAnticipos: 'C$ 6,000.00',
  sucursalT1: 'C$ 3,560.00',
  sucursalT2: 'C$ 2,560.00',
  sucursalCompras: 'C$ 6,120.00',
  sucursalFavor: 'C$ 120.00',
  sucursalT3: 'C$ 850.00',
  sucursalFavorConT3: 'C$ 970.00',
  noviembreInvertido: 'C$ 700.00',
  ventaTotal: 'C$ 1,110.00',
} as const

export interface PesadaInput {
  peso: number
  tara?: number
}

export interface MaterialInput {
  material: string
  pesadas: PesadaInput[]
  precio?: string
}

export async function fijarHora(page: Page, iso: string): Promise<void> {
  await page.clock.setFixedTime(new Date(iso))
}

export async function abrirRuta(page: Page, ruta: string): Promise<void> {
  await page.goto(`/${ruta.startsWith('#') ? ruta : `#${ruta}`}`)
}

export async function navegarA(
  page: Page,
  seccion: 'Compra' | 'Facturas' | 'Clientes' | 'Inventario' | 'Ventas' | 'Reportes' | 'CrisMetal',
): Promise<void> {
  if (seccion === 'CrisMetal') {
    await page
      .getByRole('complementary')
      .getByRole('button', { name: 'CrisMetal', exact: true })
      .click()
    return
  }
  await page
    .getByRole('navigation', { name: 'Secciones' })
    .getByRole('button', { name: seccion, exact: true })
    .click()
}

export async function abrirPesadas(page: Page, material: string): Promise<void> {
  await page
    .getByRole('button', { name: `Cargar pesadas de ${material}`, exact: true })
    .click()
  await expect(page.getByText(`Pesadas de ${material}`, { exact: true })).toBeVisible()
}

export async function cargarMaterial(page: Page, item: MaterialInput): Promise<void> {
  if (item.pesadas.length > 0) {
    await abrirPesadas(page, item.material)
    for (let i = 0; i < item.pesadas.length; i += 1) {
      if (i > 0) {
        await page.getByRole('button', { name: 'Agregar pesada', exact: true }).click()
      }
      const pesada = item.pesadas[i]
      await page
        .getByLabel(`Peso de la pesada ${i + 1} de ${item.material}`)
        .fill(String(pesada.peso))
      if (pesada.tara !== undefined) {
        await page
          .getByLabel(`Tara de la pesada ${i + 1} de ${item.material}`)
          .fill(String(pesada.tara))
      }
    }
  }
  if (item.precio !== undefined) {
    await page.getByLabel(`Precio por libra de ${item.material}`).fill(item.precio)
  }
}

export async function cargarMateriales(page: Page, items: MaterialInput[]): Promise<void> {
  for (const item of items) {
    await cargarMaterial(page, item)
  }
}

export async function seleccionarProveedor(
  page: Page,
  proveedorActual: string,
  proveedorNuevo: string,
): Promise<void> {
  await page
    .locator('button[aria-haspopup="dialog"]')
    .filter({ hasText: proveedorActual })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Elegir proveedor' })
  await expect(dialog).toBeVisible()
  await dialog
    .getByRole('button')
    .filter({ has: page.getByText(proveedorNuevo, { exact: true }) })
    .click()
  await expect(dialog).toBeHidden()
}

export async function crearProveedorEnCompra(page: Page, nombre: string): Promise<void> {
  await page.getByRole('button', { name: 'Nuevo proveedor', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Nuevo proveedor' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Nombre del proveedor').fill(nombre)
  await dialog.getByRole('button', { name: 'Crear proveedor', exact: true }).click()
  await expect(dialog).toBeHidden()
}

export async function crearCliente(page: Page, nombre: string): Promise<void> {
  await page.getByRole('button', { name: 'Nuevo cliente', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Nuevo cliente' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Nombre', { exact: true }).fill(nombre)
  await dialog.getByRole('button', { name: 'Crear cliente', exact: true }).click()
  await expect(dialog).toBeHidden()
}

export async function cambiarPrecioCliente(
  page: Page,
  cliente: string,
  material: string,
  precio: string,
): Promise<void> {
  await page
    .getByRole('region', { name: 'Proveedores' })
    .getByRole('button')
    .filter({ hasText: cliente })
    .click()
  const fila = filaDeTabla(page, material)
  await fila.getByRole('button', { name: 'Cambiar precio', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Cambiar precio' })
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByText(
      `Se le dará este precio a ${cliente} desde ahora. Las facturas ya emitidas no cambian.`,
    ),
  ).toBeVisible()
  await dialog.getByLabel(/nuevo precio/).fill(precio)
  await dialog.getByRole('button', { name: 'Guardar nuevo precio', exact: true }).click()
  await expect(dialog).toBeHidden()
}

export async function darAnticipoCliente(page: Page, monto: string, nota?: string): Promise<void> {
  await page.getByRole('button', { name: 'Dar anticipo', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: /Dar anticipo a/ })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Monto que se entrega (C$)').fill(monto)
  if (nota !== undefined) {
    await dialog.getByLabel('Nota (opcional)').fill(nota)
  }
  await dialog.getByRole('button', { name: 'Dar anticipo', exact: true }).click()
  await expect(dialog).toBeHidden()
}

export async function darAnticipoSucursal(page: Page, monto: string): Promise<void> {
  await page.getByRole('button', { name: 'Dar anticipo', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Dar anticipo a la sucursal' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Monto (C$)').fill(monto)
  await dialog.getByRole('button', { name: 'Dar anticipo', exact: true }).click()
  await expect(dialog).toBeHidden()
}

export async function irAVistaPrevia(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Vista previa/ }).click()
  await expect(page.getByRole('heading', { name: 'Vista previa' })).toBeVisible()
}

export async function emitirDesdeVistaPrevia(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Solo emitir', exact: true }).click()
}

export async function cerrarPestanaEmitida(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cerrar pestaña', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nueva compra' })).toBeVisible()
}

export function filaDeTabla(page: Page, texto: string): Locator {
  return page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: texto, exact: true }) })
}

export function seccionConTitulo(page: Page, titulo: string | RegExp): Locator {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: titulo }) })
}

export function kpi(page: Page, etiqueta: string): Locator {
  return page.getByRole('main').getByText(etiqueta, { exact: true }).locator('..')
}

export async function seleccionarMaterialVenta(page: Page, material: string): Promise<void> {
  await page.getByLabel('Material', { exact: true }).selectOption({ label: material })
}

export async function registraVenta(
  page: Page,
  material: string,
  cantidad: number,
  precio: string,
): Promise<void> {
  await seleccionarMaterialVenta(page, material)
  await page.getByLabel(/^Cantidad \(/).fill(String(cantidad))
  await page.getByLabel(/^Precio por /).fill(precio)
  await page.getByRole('button', { name: 'Registrar venta', exact: true }).click()
}

export async function registrarInventarioInicial(
  page: Page,
  material: string,
  cantidad: number,
  nota?: string,
): Promise<void> {
  await page.getByRole('button', { name: 'Inventario inicial', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Inventario inicial' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Material', { exact: true }).selectOption({ label: material })
  await dialog.getByLabel(/^Cantidad en bodega/).fill(String(cantidad))
  if (nota !== undefined) {
    await dialog.getByLabel('Nota (opcional)').fill(nota)
  }
  await dialog.getByRole('button', { name: 'Agregar al inventario', exact: true }).click()
  await expect(dialog).toBeHidden()
}

export async function compraEmpresaSimple(
  page: Page,
  items: MaterialInput[],
  options: { proveedor?: string; expectedSuccess?: string | RegExp } = {},
): Promise<void> {
  await navegarA(page, 'Compra')
  await expect(page.getByRole('heading', { name: 'Nueva compra' })).toBeVisible()
  if (options.proveedor !== undefined) {
    await seleccionarProveedor(page, 'Cliente común', options.proveedor)
  }
  await cargarMateriales(page, items)
  await irAVistaPrevia(page)
  await emitirDesdeVistaPrevia(page)
  await expect(
    page.getByRole('heading', { name: options.expectedSuccess ?? /emitida$/ }),
  ).toBeVisible()
}

export function filaDeTablaConEncabezado(
  page: Page,
  encabezado: string,
  texto: string,
): Locator {
  return page
    .getByRole('table')
    .filter({ has: page.getByRole('columnheader', { name: encabezado, exact: true }) })
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: texto, exact: true }) })
}

export async function abrirEstadoDeCuenta(page: Page, material: string): Promise<void> {
  const fila = filaDeTablaConEncabezado(page, 'En bodega', material)
  await fila.getByRole('button', { name: 'Ver estado de cuenta', exact: true }).click()
  await expect(page.getByRole('heading', { name: material, exact: true })).toBeVisible()
}
