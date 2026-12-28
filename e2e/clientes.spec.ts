import { expect, test } from '@playwright/test'
import {
  CENTAVOS,
  MONTO,
  abrirRuta,
  cambiarPrecioCliente,
  cargarMaterial,
  crearCliente,
  darAnticipoCliente,
  emitirDesdeVistaPrevia,
  fijarHora,
  irAVistaPrevia,
  navegarA,
  seleccionarProveedor,
} from './helpers'

async function cargarCompraDeReferencia(page: import('@playwright/test').Page): Promise<void> {
  await cargarMaterial(page, {
    material: 'Cobre No. 2',
    pesadas: [{ peso: 120 }, { peso: 85, tara: 6 }],
  })
  await cargarMaterial(page, {
    material: 'Lata',
    pesadas: [{ peso: 60, tara: 2 }],
  })
}

test.describe('Clientes: precios y anticipos', () => {
  test.beforeEach(async ({ page }) => {
    await fijarHora(page, '2026-12-28T12:00:00.000Z')
    await abrirRuta(page, '#clientes')
    await expect(page.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible()
  })

  test('recorrido 3a: cambiar precio, dar anticipo C$ 1,500 y aplicarlo en una compra', async ({
    page,
  }) => {
    expect(199 * CENTAVOS.cobre2Factura + 58 * CENTAVOS.lataFactura).toBe(
      CENTAVOS.compraTotal,
    )
    expect(CENTAVOS.compraTotal - CENTAVOS.anticipo1500).toBe(CENTAVOS.efectivo1500)

    const lista = page.getByRole('region', { name: 'Proveedores' })
    await expect(lista.getByText('Tipitapa')).toHaveCount(0)

    await crearCliente(page, 'Rosa Pérez')
    const detalle = page.getByRole('region', { name: 'Precios del proveedor' })
    await expect(detalle.getByRole('heading', { name: 'Rosa Pérez' })).toBeVisible()

    await cambiarPrecioCliente(page, 'Rosa Pérez', 'Cobre No. 2', '11')
    await cambiarPrecioCliente(page, 'Rosa Pérez', 'Lata', '2.10')

    const filaCobre = detalle
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    await expect(filaCobre).toContainText(MONTO.cobre2Factura)
    await expect(filaCobre).toContainText('Propio')
    const filaLata = detalle
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Lata', exact: true }) })
    await expect(filaLata).toContainText(MONTO.lataFactura)
    await expect(filaLata).toContainText('Propio')

    await darAnticipoCliente(page, '1500', 'adelanto para acopio de cobre')
    const anticipoCliente = page.getByRole('region', { name: 'Anticipo del cliente' })
    await expect(anticipoCliente).toContainText(MONTO.anticipo1500)
    await expect(anticipoCliente).toContainText('pendiente de material')
    await expect(detalle.getByRole('row').filter({ hasText: 'Anticipo entregado' })).toContainText(
      '+C$ 1,500.00',
    )

    await navegarA(page, 'Compra')
    await seleccionarProveedor(page, 'Cliente común', 'Rosa Pérez')
    await expect(page.getByText('Precios propios del proveedor')).toBeVisible()
    await expect(page.getByLabel('Precio por libra de Cobre No. 2')).toHaveValue('11.00')
    await expect(page.getByLabel('Precio por libra de Lata')).toHaveValue('2.10')

    const franja = page.getByRole('region', { name: 'Anticipo del proveedor' })
    await expect(franja).toContainText('Anticipo de Rosa Pérez')
    await expect(franja).toContainText(MONTO.anticipo1500)
    await expect(franja).toContainText('pendiente de material')

    await cargarCompraDeReferencia(page)
    await expect(page.locator('footer').getByText(MONTO.compraTotal)).toBeVisible()
    await franja.getByRole('button', { name: 'Usar todo', exact: true }).click()
    await expect(franja).toContainText(`Aplicado: ${MONTO.anticipo1500}`)
    await expect(franja).toContainText(`En efectivo: ${MONTO.efectivo1500}`)
    await expect(franja).toContainText('Queda de anticipo: C$ 0.00')
    await expect(page.getByText(`Total ${MONTO.compraTotal} − anticipo ${MONTO.anticipo1500}`)).toBeVisible()

    await irAVistaPrevia(page)
    const hoja = page.getByRole('article', { name: 'Factura' })
    await expect(hoja).toContainText(MONTO.compraTotal)
    await expect(hoja).toContainText(`anticipo ${MONTO.anticipo1500}`)
    await expect(hoja).toContainText(`efectivo ${MONTO.efectivo1500}`)
    await emitirDesdeVistaPrevia(page)

    const exito = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Factura 00001 emitida' }),
    })
    await expect(exito).toBeVisible()
    await expect(exito).toContainText(`Pagado: ${MONTO.anticipo1500} con anticipo`)
    await expect(exito).toContainText(`+ ${MONTO.efectivo1500} en efectivo`)

    await navegarA(page, 'Clientes')
    await page
      .getByRole('region', { name: 'Proveedores' })
      .getByRole('button')
      .filter({ hasText: 'Rosa Pérez' })
      .click()
    const anticipoDespues = page.getByRole('region', { name: 'Anticipo del cliente' })
    await expect(anticipoDespues).toContainText('C$ 0.00')
    await expect(anticipoDespues).toContainText('sin anticipo pendiente')
    const movimientoAplicado = page
      .getByRole('region', { name: 'Precios del proveedor' })
      .getByRole('row')
      .filter({ hasText: 'Aplicado a la factura 00001' })
    await expect(movimientoAplicado).toContainText('−C$ 1,500.00')
  })

  test('recorrido 3b: un anticipo de C$ 3,000 se recorta al total y deja saldo C$ 689.20', async ({
    page,
  }) => {
    expect(CENTAVOS.anticipo3000 - CENTAVOS.aplicado3000).toBe(CENTAVOS.saldo3000)

    await crearCliente(page, 'Taller Ramos')
    await cambiarPrecioCliente(page, 'Taller Ramos', 'Cobre No. 2', '11')
    await cambiarPrecioCliente(page, 'Taller Ramos', 'Lata', '2.10')
    await darAnticipoCliente(page, '3000')
    const anticipoCliente = page.getByRole('region', { name: 'Anticipo del cliente' })
    await expect(anticipoCliente).toContainText(MONTO.anticipo3000)

    await navegarA(page, 'Compra')
    await seleccionarProveedor(page, 'Cliente común', 'Taller Ramos')
    await cargarCompraDeReferencia(page)
    const franja = page.getByRole('region', { name: 'Anticipo del proveedor' })
    await franja.getByRole('button', { name: 'Usar todo', exact: true }).click()

    await expect(franja).toContainText(`Aplicado: ${MONTO.compraTotal}`)
    await expect(franja).toContainText('En efectivo: C$ 0.00')
    await expect(franja).toContainText(`Queda de anticipo: ${MONTO.saldo3000}`)

    await irAVistaPrevia(page)
    const hoja = page.getByRole('article', { name: 'Factura' })
    await expect(hoja).toContainText(`anticipo ${MONTO.compraTotal}`)
    await expect(hoja).toContainText('efectivo C$ 0.00')
    await emitirDesdeVistaPrevia(page)

    const exito = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Factura 00001 emitida' }),
    })
    await expect(exito).toBeVisible()
    await expect(exito).toContainText(`Pagado: ${MONTO.compraTotal} con anticipo`)
    await expect(exito).toContainText('+ C$ 0.00 en efectivo')

    await navegarA(page, 'Clientes')
    await page
      .getByRole('region', { name: 'Proveedores' })
      .getByRole('button')
      .filter({ hasText: 'Taller Ramos' })
      .click()
    const anticipoDespues = page.getByRole('region', { name: 'Anticipo del cliente' })
    await expect(anticipoDespues).toContainText(MONTO.saldo3000)
    await expect(anticipoDespues).toContainText('pendiente de material')
    const movimientoAplicado = page
      .getByRole('region', { name: 'Precios del proveedor' })
      .getByRole('row')
      .filter({ hasText: 'Aplicado a la factura 00001' })
    await expect(movimientoAplicado).toContainText(`−${MONTO.compraTotal}`)
  })
})
