import { expect, test, type Page } from '@playwright/test'
import {
  CENTAVOS,
  MONTO,
  abrirEstadoDeCuenta,
  abrirRuta,
  cargarMaterial,
  cerrarPestanaEmitida,
  compraEmpresaSimple,
  darAnticipoSucursal,
  emitirDesdeVistaPrevia,
  fijarHora,
  filaDeTabla,
  filaDeTablaConEncabezado,
  irAVistaPrevia,
  kpi,
  navegarA,
  seccionConTitulo,
} from './helpers'

async function emitirCompraSucursal(
  page: Page,
  numero: string,
  items: Parameters<typeof cargarMaterial>[1][],
  total: string,
): Promise<void> {
  for (const item of items) {
    await cargarMaterial(page, item)
  }
  await expect(page.getByText(total).first()).toBeVisible()
  await irAVistaPrevia(page)
  const hoja = page.getByRole('article', { name: 'Factura' })
  await expect(hoja).toContainText('Pago: a cuenta de la sucursal')
  await expect(hoja).toContainText(total)
  await emitirDesdeVistaPrevia(page)
  const exito = page.locator('section').filter({
    has: page.getByRole('heading', { name: `Compra de sucursal ${numero} emitida` }),
  })
  await expect(exito).toBeVisible()
  await expect(exito).toContainText(`Total a cuenta de la sucursal: ${total}`)
  const hojaEmitida = page.getByRole('article', { name: 'Factura' })
  await expect(hojaEmitida).toContainText(`N° ${numero}`)
  await expect(hojaEmitida).toContainText('Pago: a cuenta de la sucursal')
}

test.describe('CrisMetal · Tipitapa', () => {
  test('recorrido 7a: sub-pestañas, proveedor fijo, precios propios, serie T-, cuenta a favor y anulación', async ({
    page,
  }) => {
    expect(400 * CENTAVOS.sucursalCobre2 + 100 * 160).toBe(CENTAVOS.sucursalT1)
    expect(200 * 1000 + 80 * 700).toBe(CENTAVOS.sucursalT2)
    expect(CENTAVOS.sucursalAnticipos - CENTAVOS.sucursalCompras).toBe(
      -CENTAVOS.sucursalFavor,
    )
    expect(CENTAVOS.sucursalFavor + CENTAVOS.sucursalT3).toBe(CENTAVOS.sucursalFavorConT3)

    await fijarHora(page, '2026-12-20T12:00:00.000Z')
    await abrirRuta(page, '#crismetal')
    await expect(page.getByRole('heading', { name: 'CrisMetal · Tipitapa' })).toBeVisible()

    const tabCompra = page.getByRole('tab', { name: 'Compra', exact: true })
    const tabFacturas = page.getByRole('tab', { name: 'Facturas', exact: true })
    const tabInventario = page.getByRole('tab', { name: 'Inventario', exact: true })
    await expect(tabCompra).toHaveAttribute('aria-selected', 'true')
    await expect(tabFacturas).toBeVisible()
    await expect(tabInventario).toBeVisible()
    await expect(page.getByText('Sucursal CrisMetal — precios propios de la sucursal')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Nuevo proveedor', exact: true })).toHaveCount(0)
    await expect(page.getByText('Pagar con anticipo (C$)')).toHaveCount(0)
    // Branch list prices, not the general one (Cobre No. 2 general is C$ 10.00).
    await expect(page.getByLabel('Precio por libra de Cobre No. 2')).toHaveValue('8.50')
    await expect(page.getByLabel('Precio por libra de Lata')).toHaveValue('1.60')

    const cuenta = page.getByRole('region', { name: 'Cuenta de la sucursal' })
    await darAnticipoSucursal(page, '4000')
    await expect(cuenta).toContainText('Anticipos entregados')
    await expect(cuenta).toContainText('C$ 4,000.00')
    await expect(cuenta.getByText('Pendiente de material', { exact: true }).locator('..')).toContainText(
      'C$ 4,000.00',
    )
    await darAnticipoSucursal(page, '2000')
    await expect(cuenta).toContainText(MONTO.sucursalAnticipos)
    await expect(cuenta.getByText('Pendiente de material', { exact: true }).locator('..')).toContainText(
      'C$ 6,000.00',
    )

    // T-00001: 400 lb Cobre No. 2 (200+200) x 8.50 + 100 lb Lata x 1.60 = C$ 3,560.00.
    await emitirCompraSucursal(
      page,
      'T-00001',
      [
        { material: 'Cobre No. 2', pesadas: [{ peso: 200 }, { peso: 200 }] },
        { material: 'Lata', pesadas: [{ peso: 100 }] },
      ],
      MONTO.sucursalT1,
    )
    await expect(cuenta).toContainText(MONTO.sucursalT1)
    await expect(cuenta.getByText('Pendiente de material', { exact: true }).locator('..')).toContainText(
      'C$ 2,440.00',
    )
    await cerrarPestanaEmitida(page)

    // T-00002: 200 lb Cobre No. 1 x 10.00 + 80 lb Bronce x 7.00 = C$ 2,560.00.
    await fijarHora(page, '2026-12-21T12:00:00.000Z')
    await emitirCompraSucursal(
      page,
      'T-00002',
      [
        { material: 'Cobre No. 1', pesadas: [{ peso: 200 }] },
        { material: 'Bronce', pesadas: [{ peso: 80 }] },
      ],
      MONTO.sucursalT2,
    )
    await expect(cuenta).toContainText(MONTO.sucursalAnticipos)
    await expect(cuenta).toContainText(MONTO.sucursalCompras)
    await expect(
      cuenta.getByText('A favor de la sucursal', { exact: true }).locator('..'),
    ).toContainText(MONTO.sucursalFavor)
    await expect(cuenta).toContainText('la empresa le debe a la sucursal')

    await page.getByText('Ver movimientos de la cuenta de la sucursal').click()
    await expect(
      page.getByRole('row').filter({ hasText: 'Aplicado por la compra T-00001' }),
    ).toContainText('−C$ 3,560.00')
    await expect(
      page.getByRole('row').filter({ hasText: 'Aplicado por la compra T-00002' }),
    ).toContainText('−C$ 2,560.00')
    await cerrarPestanaEmitida(page)

    // T-00003: 100 lb Cobre No. 2 x 8.50 = C$ 850.00 => C$ 970.00 in favour of the branch.
    await fijarHora(page, '2026-12-22T12:00:00.000Z')
    await emitirCompraSucursal(
      page,
      'T-00003',
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 100 }] }],
      MONTO.sucursalT3,
    )
    await expect(
      cuenta.getByText('A favor de la sucursal', { exact: true }).locator('..'),
    ).toContainText(MONTO.sucursalFavorConT3)
    await expect(cuenta).toContainText('C$ 6,970.00')

    // Branch inventory view shows Cobre No. 2: 400 + 100 = 500 lb.
    await tabInventario.click()
    const filaSucursalCobre = filaDeTablaConEncabezado(
      page,
      'Comprado por la sucursal',
      'Cobre No. 2',
    )
    await expect(filaSucursalCobre).toContainText('500 lb')

    // Company inventory includes the branch purchases: same ledger, 500 lb before annulment.
    await navegarA(page, 'Inventario')
    const resumenCompany = filaDeTablaConEncabezado(page, 'En bodega', 'Cobre No. 2')
    await expect(resumenCompany).toContainText('500 lb')

    // Back to CrisMetal > Facturas: only branch receipts, list has T-00001..T-00003.
    await navegarA(page, 'CrisMetal')
    await expect(page.getByRole('heading', { name: 'CrisMetal · Tipitapa' })).toBeVisible()
    await page.getByRole('tab', { name: 'Facturas', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Facturas de CrisMetal' })).toBeVisible()
    await expect(filaDeTabla(page, 'T-00001')).toBeVisible()
    await expect(filaDeTabla(page, 'T-00002')).toBeVisible()
    await expect(filaDeTabla(page, 'T-00003')).toBeVisible()
    await expect(filaDeTabla(page, '00001')).toHaveCount(0)

    await filaDeTabla(page, 'T-00003').click()
    const detalle = page.getByRole('dialog', { name: 'Detalle de CrisMetal T-00003' })
    await expect(detalle).toBeVisible()
    await expect(detalle).toContainText('Pago: a cuenta de la sucursal C$ 850.00')
    await detalle.getByRole('button', { name: 'Anular factura', exact: true }).click()
    const modal = page.getByRole('dialog', { name: 'Anular CrisMetal T-00003' })
    await expect(modal).toBeVisible()
    const confirmar = modal.getByRole('button', { name: 'Anular factura', exact: true })
    await expect(confirmar).toBeDisabled()
    await modal.getByLabel('Motivo (obligatorio)').fill('Compra duplicada')
    await confirmar.click()
    await expect(modal).toBeHidden()

    await expect(detalle).toContainText('Anulada')
    await expect(detalle).toContainText('Motivo de anulación: Compra duplicada')
    await detalle.getByRole('button', { name: 'Cerrar detalle', exact: true }).click()
    await expect(detalle).toBeHidden()
    const cuentaDespues = page.getByRole('region', { name: 'Cuenta de la sucursal' })
    await expect(cuentaDespues).toContainText(MONTO.sucursalCompras)
    await expect(
      cuentaDespues.getByText('A favor de la sucursal', { exact: true }).locator('..'),
    ).toContainText(MONTO.sucursalFavor)
    await page.getByText('Ver movimientos de la cuenta de la sucursal').click()
    await expect(
      page.getByRole('row').filter({ hasText: 'Devuelto por anulación de la compra T-00003' }),
    ).toContainText('+C$ 850.00')

    // Annulling T-00003 reverts the +100 lb in both branch and company inventory.
    await page.getByRole('tab', { name: 'Inventario', exact: true }).click()
    const filaAnulada = filaDeTablaConEncabezado(page, 'Comprado por la sucursal', 'Cobre No. 2')
    await expect(filaAnulada).toContainText('400 lb')

    await navegarA(page, 'Inventario')
    const resumenDespues = filaDeTablaConEncabezado(page, 'En bodega', 'Cobre No. 2')
    await expect(resumenDespues).toContainText('400 lb')
    await abrirEstadoDeCuenta(page, 'Cobre No. 2')
    await expect(
      page.getByText('CrisMetal T-00001 · compra a Tipitapa', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByText('Anulación de CrisMetal T-00003 · Tipitapa', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText('−100 lb', { exact: true })).toBeVisible()
  })

  test('recorrido 7b: Tipitapa queda fuera de Clientes, Facturas, matriz y promedio; entra en inventario y reportes', async ({
    page,
  }) => {
    await fijarHora(page, '2026-12-21T12:00:00.000Z')
    await abrirRuta(page, '#crismetal')
    await expect(page.getByRole('heading', { name: 'CrisMetal · Tipitapa' })).toBeVisible()
    await emitirCompraSucursal(
      page,
      'T-00001',
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 50 }] }],
      'C$ 425.00',
    )

    await fijarHora(page, '2026-12-22T12:00:00.000Z')
    await compraEmpresaSimple(
      page,
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 20 }] }],
      { expectedSuccess: 'Factura 00001 emitida' },
    )
    await cerrarPestanaEmitida(page)

    await fijarHora(page, '2026-12-28T12:00:00.000Z')

    await navegarA(page, 'Clientes')
    await expect(page.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible()
    await expect(page.getByText('Tipitapa')).toHaveCount(0)

    await navegarA(page, 'Facturas')
    await expect(page.getByRole('heading', { name: 'Facturas', exact: true })).toBeVisible()
    await expect(filaDeTabla(page, '00001')).toContainText('Vigente')
    await expect(filaDeTabla(page, 'T-00001')).toHaveCount(0)
    await expect(page.getByText('Tipitapa')).toHaveCount(0)

    await navegarA(page, 'Inventario')
    const resumen = filaDeTablaConEncabezado(page, 'En bodega', 'Cobre No. 2')
    // Branch purchase enters the company inventory: 50 + 20 = 70 lb.
    await expect(resumen).toContainText('70 lb')
    const promedio = seccionConTitulo(page, 'Precio promedio de compra')
    const filaPromedio = promedio
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    const celdasPromedio = filaPromedio.getByRole('cell')
    // Only the company purchase counts: 20 lb x C$ 10.00 = C$ 200.00.
    await expect(celdasPromedio.nth(1)).toHaveText(MONTO.cobre2General)
    await expect(celdasPromedio.nth(2)).toHaveText('20 lb')
    await expect(celdasPromedio.nth(3)).toHaveText('C$ 200.00')

    await navegarA(page, 'Reportes')
    await page
      .getByRole('group', { name: 'Lapso del reporte' })
      .getByRole('button', { name: '3 semanas', exact: true })
      .click()
    // Reports include the branch: C$ 200.00 + C$ 425.00 = C$ 625.00 and 70 lb.
    await expect(kpi(page, 'Dinero invertido')).toContainText('C$ 625.00')
    await expect(kpi(page, 'Materiales comprados')).toContainText('70 lb')
    await expect(kpi(page, 'Facturas del lapso')).toContainText('2')
    const ranking = seccionConTitulo(page, 'Proveedores que más nos vendieron')
    await expect(ranking.getByRole('listitem').filter({ hasText: 'Tipitapa' })).toContainText(
      'C$ 425.00',
    )
    await expect(ranking.getByRole('listitem').filter({ hasText: 'Cliente común' })).toContainText(
      'C$ 200.00',
    )
    const matriz = seccionConTitulo(page, 'Precios por proveedor')
    await expect(matriz.getByRole('columnheader')).toHaveText(['Material', 'Cliente común'])
    await expect(matriz.getByText('Tipitapa')).toHaveCount(0)
    const sucursal = seccionConTitulo(page, 'Precios de la sucursal (CrisMetal · Tipitapa)')
    const filaSucursal = sucursal
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    await expect(filaSucursal.getByRole('cell').nth(1)).toHaveText(MONTO.sucursalCobre2)
    await expect(filaSucursal.getByRole('cell').nth(2)).toHaveText(MONTO.cobre2General)
  })
})
