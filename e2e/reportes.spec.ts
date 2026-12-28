import { expect, test } from '@playwright/test'
import {
  CENTAVOS,
  MONTO,
  abrirRuta,
  cambiarPrecioCliente,
  cargarMaterial,
  cerrarPestanaEmitida,
  compraEmpresaSimple,
  crearCliente,
  emitirDesdeVistaPrevia,
  fijarHora,
  irAVistaPrevia,
  kpi,
  navegarA,
  seccionConTitulo,
} from './helpers'

test.describe('Reportes', () => {
  test('recorrido 6: 3 semanas, mes pasado, matriz con estrella única y apartado de sucursal', async ({
    page,
  }) => {
    expect(CENTAVOS.noviembreInvertido).toBe(70 * CENTAVOS.cobre2General)
    expect(100 * CENTAVOS.cobre2Factura + 50 * CENTAVOS.sucursalCobre2).toBe(152500)

    // November purchase: 70 lb x C$ 10.00 = C$ 700.00 (Factura 00001).
    await fijarHora(page, '2026-11-15T12:00:00.000Z')
    await abrirRuta(page, '#compra')
    await compraEmpresaSimple(
      page,
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 70 }] }],
      { expectedSuccess: 'Factura 00001 emitida' },
    )
    await expect(
      page.locator('section').filter({
        has: page.getByRole('heading', { name: 'Factura 00001 emitida' }),
      }),
    ).toContainText(MONTO.noviembreInvertido)
    await cerrarPestanaEmitida(page)

    // December: Rosa Pérez pays C$ 11.00 for Cobre No. 2 (best price, unique star).
    await fijarHora(page, '2026-12-20T12:00:00.000Z')
    await navegarA(page, 'Clientes')
    await expect(page.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible()
    await crearCliente(page, 'Rosa Pérez')
    await cambiarPrecioCliente(page, 'Rosa Pérez', 'Cobre No. 2', '11')

    await compraEmpresaSimple(
      page,
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 100 }] }],
      { proveedor: 'Rosa Pérez', expectedSuccess: 'Factura 00002 emitida' },
    )
    await expect(
      page.locator('section').filter({
        has: page.getByRole('heading', { name: 'Factura 00002 emitida' }),
      }),
    ).toContainText('C$ 1,100.00')
    await cerrarPestanaEmitida(page)

    // Branch purchase in December: T-00001, 50 lb x C$ 8.50 = C$ 425.00.
    await fijarHora(page, '2026-12-21T12:00:00.000Z')
    await navegarA(page, 'CrisMetal')
    await expect(page.getByRole('heading', { name: 'CrisMetal · Tipitapa' })).toBeVisible()
    await cargarMaterial(page, {
      material: 'Cobre No. 2',
      pesadas: [{ peso: 50 }],
    })
    await expect(page.locator('footer').getByText('C$ 425.00')).toBeVisible()
    await irAVistaPrevia(page)
    await emitirDesdeVistaPrevia(page)
    await expect(
      page.getByRole('heading', { name: 'Compra de sucursal T-00001 emitida' }),
    ).toBeVisible()
    await cerrarPestanaEmitida(page)

    await fijarHora(page, '2026-12-28T12:00:00.000Z')
    await navegarA(page, 'Reportes')
    await expect(page.getByRole('heading', { name: 'Reportes', exact: true })).toBeVisible()

    const grupoLapso = page.getByRole('group', { name: 'Lapso del reporte' })
    await grupoLapso.getByRole('button', { name: '3 semanas', exact: true }).click()
    await expect(page.getByText('Últimos 3 semanas', { exact: true })).toBeVisible()
    // Last 3 weeks: Rosa C$ 1,100.00 + branch C$ 425.00 = C$ 1,525.00 and 150 lb.
    await expect(kpi(page, 'Dinero invertido')).toContainText('C$ 1,525.00')
    await expect(kpi(page, 'Materiales comprados')).toContainText('150 lb')
    await expect(kpi(page, 'Ventas')).toContainText('C$ 0.00')
    await expect(kpi(page, 'Facturas del lapso')).toContainText('2')

    const materialLapso = seccionConTitulo(page, 'Material comprado en el lapso')
    const filaLapso = materialLapso
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    await expect(filaLapso).toContainText('150 lb')
    await expect(filaLapso).toContainText('C$ 1,525.00')

    const ranking = seccionConTitulo(page, 'Proveedores que más nos vendieron')
    const rankingRosa = ranking.getByRole('listitem').filter({ hasText: 'Rosa Pérez' })
    await expect(rankingRosa).toContainText('1 factura')
    await expect(rankingRosa).toContainText('C$ 1,100.00')
    const rankingTipitapa = ranking.getByRole('listitem').filter({ hasText: 'Tipitapa' })
    await expect(rankingTipitapa).toContainText('1 factura')
    await expect(rankingTipitapa).toContainText('C$ 425.00')

    const matriz = seccionConTitulo(page, 'Precios por proveedor')
    await expect(matriz.getByRole('columnheader')).toHaveText([
      'Material',
      'Cliente común',
      'Rosa Pérez',
    ])
    await expect(matriz).toContainText('La sucursal CrisMetal no entra en esta matriz.')
    await matriz.getByLabel('Filtrar por material').selectOption({ label: 'Cobre No. 2' })
    const filaMatriz = matriz
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    const celdasMatriz = filaMatriz.getByRole('cell')
    await expect(celdasMatriz).toHaveCount(3)
    await expect(celdasMatriz.nth(1)).toContainText(MONTO.cobre2General)
    await expect(celdasMatriz.nth(1).locator('svg')).toHaveCount(0)
    await expect(celdasMatriz.nth(2)).toContainText(MONTO.cobre2Factura)
    await expect(celdasMatriz.nth(2).locator('svg')).toHaveCount(1)
    // Exactly one star on the row for the unique best price.
    await expect(filaMatriz.locator('svg')).toHaveCount(1)
    await expect(matriz.getByText('Tipitapa')).toHaveCount(0)

    const sucursal = seccionConTitulo(page, 'Precios de la sucursal (CrisMetal · Tipitapa)')
    const filaSucursal = sucursal
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    const celdasSucursal = filaSucursal.getByRole('cell')
    await expect(celdasSucursal.nth(1)).toHaveText(MONTO.sucursalCobre2)
    await expect(celdasSucursal.nth(2)).toHaveText(MONTO.cobre2Factura)
    await expect(sucursal).toContainText('no compite en la matriz de arriba')

    // Previous month: November 2026 has only Factura 00001 (C$ 700.00, 70 lb, 1 factura).
    await page.getByLabel('O por mes').selectOption({ label: 'noviembre 2026' })
    await expect(page.getByText('Mes de noviembre 2026', { exact: true })).toBeVisible()
    for (const lapso of ['1 día', '1 semana', '2 semanas', '3 semanas', '1 mes']) {
      await expect(
        grupoLapso.getByRole('button', { name: lapso, exact: true }),
      ).toBeDisabled()
    }
    await expect(kpi(page, 'Dinero invertido')).toContainText(MONTO.noviembreInvertido)
    await expect(kpi(page, 'Materiales comprados')).toContainText('70 lb')
    await expect(kpi(page, 'Ventas')).toContainText('C$ 0.00')
    await expect(kpi(page, 'Facturas del lapso')).toContainText('1')
    const filaNoviembre = materialLapso
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    await expect(filaNoviembre).toContainText('70 lb')
    await expect(filaNoviembre).toContainText(MONTO.noviembreInvertido)
    await expect(ranking.getByRole('listitem').filter({ hasText: 'Tipitapa' })).toHaveCount(0)
    const rankingCliente = ranking.getByRole('listitem').filter({ hasText: 'Cliente común' })
    await expect(rankingCliente).toContainText('1 factura')
    await expect(rankingCliente).toContainText(MONTO.noviembreInvertido)
  })
})
