import { expect, test } from '@playwright/test'
import {
  CENTAVOS,
  MONTO,
  abrirPesadas,
  abrirRuta,
  cargarMaterial,
  crearProveedorEnCompra,
  emitirDesdeVistaPrevia,
  fijarHora,
  irAVistaPrevia,
  navegarA,
} from './helpers'

test.describe('Compra y emisión', () => {
  test.beforeEach(async ({ page }) => {
    await fijarHora(page, '2026-12-28T12:00:00.000Z')
    await abrirRuta(page, '#compra')
    await expect(page.getByRole('heading', { name: 'Nueva compra' })).toBeVisible()
  })

  test(
    'recorrido 1: proveedor, pesadas con tara, precio cambiado (modal y guardar), éxito y Facturas',
    async ({ page }) => {
      // Integer centavos from spec 09: 199 lb x C$ 11.00 + 58 lb x C$ 2.10 = C$ 2,310.80.
      expect(199 * CENTAVOS.cobre2Factura + 58 * CENTAVOS.lataFactura).toBe(
        CENTAVOS.compraTotal,
      )

      // Provider picker excludes the branch.
      await page
        .locator('button[aria-haspopup="dialog"]')
        .filter({ hasText: 'Cliente común' })
        .click()
      const selector = page.getByRole('dialog', { name: 'Elegir proveedor' })
      await expect(selector).toBeVisible()
      await expect(selector.getByText('Tipitapa')).toHaveCount(0)
      await selector.getByRole('button', { name: 'Cerrar', exact: true }).click()
      await expect(selector).toBeHidden()

      await crearProveedorEnCompra(page, 'Rosa Pérez')
      await expect(
        page.locator('button[aria-haspopup="dialog"]').filter({ hasText: 'Rosa Pérez' }),
      ).toBeVisible()

      await abrirPesadas(page, 'Cobre No. 2')
      await page.getByLabel('Peso de la pesada 1 de Cobre No. 2').fill('120')
      await expect(page.getByText('= 120 lb')).toBeVisible()

      await page.getByRole('button', { name: 'Agregar pesada', exact: true }).click()
      // Tara starts empty on every new weighing.
      await expect(page.getByLabel('Tara de la pesada 2 de Cobre No. 2')).toHaveValue('')
      await page.getByLabel('Peso de la pesada 2 de Cobre No. 2').fill('85')
      await page.getByLabel('Tara de la pesada 2 de Cobre No. 2').fill('6')
      await expect(page.getByText('= 79 lb')).toBeVisible()

      // A tare larger than the weight shows "Revisar tara" and does not add pounds.
      await page.getByRole('button', { name: 'Agregar pesada', exact: true }).click()
      await expect(page.getByLabel('Tara de la pesada 3 de Cobre No. 2')).toHaveValue('')
      await page.getByLabel('Peso de la pesada 3 de Cobre No. 2').fill('10')
      await page.getByLabel('Tara de la pesada 3 de Cobre No. 2').fill('12')
      await expect(page.getByText('Revisar tara', { exact: true })).toBeVisible()
      await expect(page.getByText('Suma: 199 lb')).toBeVisible()
      await page
        .getByRole('button', { name: 'Quitar pesada 3 de Cobre No. 2', exact: true })
        .click()
      await expect(page.getByText('Revisar tara', { exact: true })).toHaveCount(0)
      await expect(page.getByText('Suma: 199 lb')).toBeVisible()

      // Change the price applied to this invoice.
      await page.getByLabel('Precio por libra de Cobre No. 2').fill('11')
      await expect(page.getByText('precio cambiado en esta factura')).toBeVisible()
      await expect(page.getByRole('cell', { name: MONTO.compraCobre2, exact: true })).toBeVisible()

      await cargarMaterial(page, {
        material: 'Lata',
        pesadas: [{ peso: 60, tara: 2 }],
        precio: '2.10',
      })
      await expect(page.getByText('Suma: 58 lb')).toBeVisible()
      await expect(page.getByRole('cell', { name: MONTO.compraLata, exact: true })).toBeVisible()

      await expect(page.getByText('2 materiales · 3 pesadas')).toBeVisible()
      await expect(page.getByText(MONTO.compraTotal)).toBeVisible()

      await irAVistaPrevia(page)
      const hojaBorrador = page.getByRole('article', { name: 'Factura' })
      await expect(hojaBorrador).toContainText('BORRADOR')
      await expect(hojaBorrador).toContainText('Cobre No. 2')
      await expect(hojaBorrador).toContainText('199 lb')
      await expect(hojaBorrador).toContainText(MONTO.cobre2Factura)
      await expect(hojaBorrador).toContainText(MONTO.compraCobre2)
      await expect(hojaBorrador).toContainText('Lata')
      await expect(hojaBorrador).toContainText('58 lb')
      await expect(hojaBorrador).toContainText(MONTO.lataFactura)
      await expect(hojaBorrador).toContainText(MONTO.compraLata)
      await expect(hojaBorrador).toContainText(MONTO.compraTotal)
      await expect(hojaBorrador).toContainText('Pago: efectivo')

      await emitirDesdeVistaPrevia(page)
      const modal = page.getByRole('dialog', { name: 'Se cambió un precio' })
      await expect(modal).toBeVisible()
      const filaCobre = modal.getByRole('row').filter({ hasText: 'Cobre No. 2' })
      await expect(filaCobre).toContainText(MONTO.cobre2General)
      await expect(filaCobre).toContainText(MONTO.cobre2Factura)
      const filaLata = modal.getByRole('row').filter({ hasText: 'Lata' })
      await expect(filaLata).toContainText(MONTO.lataGeneral)
      await expect(filaLata).toContainText(MONTO.lataFactura)

      await modal
        .getByRole('button', { name: 'Guardar como precio del proveedor', exact: true })
        .click()
      await expect(modal).toBeHidden()

      const exito = page.locator('section').filter({
        has: page.getByRole('heading', { name: 'Factura 00001 emitida' }),
      })
      await expect(exito).toBeVisible()
      await expect(exito).toContainText(MONTO.compraTotal)
      const hojaEmitida = page.getByRole('article', { name: 'Factura' })
      await expect(hojaEmitida).toContainText('N° 00001')
      await expect(hojaEmitida).toContainText(MONTO.compraTotal)

      await page.getByRole('button', { name: 'Ver en Facturas', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Facturas', exact: true })).toBeVisible()
      const detalle = page.getByRole('dialog', { name: 'Detalle de Factura 00001' })
      await expect(detalle).toBeVisible()
      await expect(detalle).toContainText('Factura 00001')
      await expect(detalle).toContainText('Vigente')
      await expect(detalle).toContainText('Rosa Pérez')
      await expect(detalle).toContainText('Cobre No. 2')
      await expect(detalle).toContainText('199 lb')
      await expect(detalle).toContainText(MONTO.compraCobre2)
      await expect(detalle).toContainText('Lata')
      await expect(detalle).toContainText('58 lb')
      await expect(detalle).toContainText(MONTO.compraLata)
      await expect(detalle).toContainText(MONTO.compraTotal)
      await detalle.getByRole('button', { name: 'Cerrar detalle', exact: true }).click()
      await expect(detalle).toBeHidden()

      // "Guardar como precio del proveedor" persisted the new list prices.
      await navegarA(page, 'Clientes')
      await expect(page.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible()
      await page
        .getByRole('region', { name: 'Proveedores' })
        .getByRole('button')
        .filter({ hasText: 'Rosa Pérez' })
        .click()
      const filaCobreCliente = page
        .getByRole('region', { name: 'Precios del proveedor' })
        .getByRole('row')
        .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
      await expect(filaCobreCliente).toContainText(MONTO.cobre2Factura)
      await expect(filaCobreCliente).toContainText('Propio')
      const filaLataCliente = page
        .getByRole('region', { name: 'Precios del proveedor' })
        .getByRole('row')
        .filter({ has: page.getByRole('cell', { name: 'Lata', exact: true }) })
      await expect(filaLataCliente).toContainText(MONTO.lataFactura)
      await expect(filaLataCliente).toContainText('Propio')
    },
  )
})
