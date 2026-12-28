import { expect, test } from '@playwright/test'
import {
  MONTO,
  abrirEstadoDeCuenta,
  abrirRuta,
  fijarHora,
  filaDeTablaConEncabezado,
  navegarA,
  registraVenta,
  registrarInventarioInicial,
} from './helpers'

test.describe('Ventas', () => {
  test('recorrido 5: bloqueo por stock y venta válida que descuenta del inventario', async ({
    page,
  }) => {
    await fijarHora(page, '2026-12-28T12:00:00.000Z')
    await abrirRuta(page, '#inventario')
    await expect(page.getByRole('heading', { name: 'Inventario', exact: true })).toBeVisible()
    await registrarInventarioInicial(page, 'Cobre No. 2', 239)

    await navegarA(page, 'Ventas')
    await expect(page.getByRole('heading', { name: 'Ventas', exact: true })).toBeVisible()
    await expect(page.getByText('En bodega: 239 lb de Cobre No. 2.')).toBeVisible()

    // 9999 lb against 239 lb in stock: blocked with the spec message.
    await page.getByLabel(/^Cantidad \(/).fill('9999')
    await page.getByLabel(/^Precio por /).fill('15')
    const registrar = page.getByRole('button', { name: 'Registrar venta', exact: true })
    await expect(registrar).toBeDisabled()
    await expect(
      page.getByText('No hay suficiente en bodega: hay 239 lb de Cobre No. 2.'),
    ).toBeVisible()
    await expect(
      page.getByText('Todavía no hay ventas registradas.'),
    ).toBeVisible()

    // A valid sale of 74 lb at C$ 15.00 = C$ 1,110.00 is registered and discounts stock.
    await registraVenta(page, 'Cobre No. 2', 74, '15')
    await expect(page.getByText('En bodega: 165 lb de Cobre No. 2.')).toBeVisible()
    const filaVenta = page
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'V-00001', exact: true }) })
    await expect(filaVenta).toContainText('Cobre No. 2 (74 lb)')
    await expect(filaVenta).toContainText(MONTO.ventaTotal)
    await expect(page.getByText(/V-00001 registrada: se descontaron 74 lb/)).toBeVisible()

    await navegarA(page, 'Inventario')
    const resumen = filaDeTablaConEncabezado(page, 'En bodega', 'Cobre No. 2')
    await expect(resumen).toContainText('165 lb')
    await abrirEstadoDeCuenta(page, 'Cobre No. 2')
    await expect(page.getByText('Venta V-00001 · salida por venta', { exact: true })).toBeVisible()
    await expect(page.getByText('−74 lb', { exact: true })).toBeVisible()
    await expect(page.getByText('Saldo 165 lb', { exact: true })).toBeVisible()
    await expect(page.getByText('165 lb', { exact: true })).toBeVisible()
  })
})
