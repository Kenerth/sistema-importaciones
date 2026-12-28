import { expect, test } from '@playwright/test'
import {
  CENTAVOS,
  MONTO,
  abrirEstadoDeCuenta,
  abrirRuta,
  cargarMaterial,
  cerrarPestanaEmitida,
  compraEmpresaSimple,
  emitirDesdeVistaPrevia,
  fijarHora,
  filaDeTablaConEncabezado,
  irAVistaPrevia,
  navegarA,
  registrarInventarioInicial,
  seccionConTitulo,
} from './helpers'

test.describe('Inventario', () => {
  test('recorrido 4: agregar material, inventario inicial, promedio por lapso y estado de cuenta con sucursal', async ({
    page,
  }) => {
    expect(199 * 1100 + 40 * 1000).toBe(CENTAVOS.promedioInvertido)
    expect(199 + 40).toBe(CENTAVOS.promedioLibras)
    expect(Math.round(258900 / 239)).toBe(CENTAVOS.promedioCobre2)

    // Branch purchase first (CrisMetal T-00001) to feed the shared inventory ledger.
    await fijarHora(page, '2026-12-05T12:00:00.000Z')
    await abrirRuta(page, '#crismetal')
    await expect(page.getByRole('heading', { name: 'CrisMetal · Tipitapa' })).toBeVisible()
    await cargarMaterial(page, {
      material: 'Cobre No. 2',
      pesadas: [{ peso: 100 }],
    })
    await expect(page.locator('footer').getByText(MONTO.sucursalT3)).toBeVisible()
    await irAVistaPrevia(page)
    await emitirDesdeVistaPrevia(page)
    await expect(
      page.getByRole('heading', { name: 'Compra de sucursal T-00001 emitida' }),
    ).toBeVisible()
    await cerrarPestanaEmitida(page)

    // Two company purchases: 199 lb at C$ 11.00 + 40 lb at C$ 10.00 (branch excluded from average).
    await fijarHora(page, '2026-12-10T12:00:00.000Z')
    await navegarA(page, 'Compra')
    await expect(page.getByRole('heading', { name: 'Nueva compra' })).toBeVisible()
    await cargarMaterial(page, {
      material: 'Cobre No. 2',
      pesadas: [{ peso: 120 }, { peso: 85, tara: 6 }],
      precio: '11',
    })
    await irAVistaPrevia(page)
    await emitirDesdeVistaPrevia(page)
    const modalPrecio = page.getByRole('dialog', { name: 'Se cambió un precio' })
    await modalPrecio.getByRole('button', { name: 'Solo esta factura', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Factura 00001 emitida' }),
    ).toBeVisible()
    await cerrarPestanaEmitida(page)

    await fijarHora(page, '2026-12-15T12:00:00.000Z')
    await compraEmpresaSimple(
      page,
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 40 }] }],
      { expectedSuccess: 'Factura 00002 emitida' },
    )
    await cerrarPestanaEmitida(page)

    await fijarHora(page, '2026-12-28T12:00:00.000Z')
    await navegarA(page, 'Inventario')
    await expect(page.getByRole('heading', { name: 'Inventario', exact: true })).toBeVisible()

    // Add a new material with unit kg and general price.
    await page.getByRole('button', { name: 'Agregar material', exact: true }).first().click()
    const modalMaterial = page.getByRole('dialog', { name: 'Agregar material' })
    await expect(modalMaterial).toBeVisible()
    await modalMaterial.getByLabel('Nombre del material').fill('Oro')
    await modalMaterial.getByLabel('Unidad').selectOption({ label: 'Kilos (kg)' })
    await modalMaterial.getByLabel('Precio general (C$, opcional)').fill('500')
    await modalMaterial
      .getByRole('button', { name: 'Agregar material', exact: true })
      .click()
    await expect(modalMaterial).toBeHidden()
    const resumenOro = filaDeTablaConEncabezado(page, 'En bodega', 'Oro')
    await expect(resumenOro).toBeVisible()
    await expect(resumenOro).toContainText('—')

    // Initial inventory of 239 lb.
    await registrarInventarioInicial(page, 'Cobre No. 2', 239, 'Conteo inicial')
    const resumenCobre = filaDeTablaConEncabezado(page, 'En bodega', 'Cobre No. 2')
    // 100 (branch) + 199 + 40 (company) + 239 (initial) = 578 lb.
    await expect(resumenCobre).toContainText('578 lb')

    // Average purchase price over 1 month: only company purchases count.
    const promedio = seccionConTitulo(page, 'Precio promedio de compra')
    const filaPromedioCobre = promedio
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Cobre No. 2', exact: true }) })
    const celdasCobre = filaPromedioCobre.getByRole('cell')
    await expect(celdasCobre.nth(1)).toHaveText(MONTO.promedioCobre2)
    await expect(celdasCobre.nth(2)).toHaveText('239 lb')
    await expect(celdasCobre.nth(3)).toHaveText(MONTO.promedioInvertido)
    const filaPromedioOro = promedio
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Oro', exact: true }) })
    await expect(filaPromedioOro.getByRole('cell').nth(1)).toHaveText('—')
    await expect(filaPromedioOro.getByRole('cell').nth(2)).toHaveText('—')
    await expect(filaPromedioOro.getByRole('cell').nth(3)).toHaveText('—')

    const grupoLapso = page.getByRole('group', { name: 'Lapso del promedio' })
    await grupoLapso.getByRole('button', { name: '1 día', exact: true }).click()
    await expect(celdasCobre.nth(1)).toHaveText('—')
    await expect(celdasCobre.nth(2)).toHaveText('—')
    await expect(celdasCobre.nth(3)).toHaveText('—')
    await grupoLapso.getByRole('button', { name: '1 mes', exact: true }).click()
    await expect(celdasCobre.nth(1)).toHaveText(MONTO.promedioCobre2)
    await expect(celdasCobre.nth(2)).toHaveText('239 lb')
    await expect(celdasCobre.nth(3)).toHaveText(MONTO.promedioInvertido)

    // Account statement includes the branch movement in the shared ledger.
    await abrirEstadoDeCuenta(page, 'Cobre No. 2')
    await expect(page.getByText('578 lb', { exact: true })).toBeVisible()
    await expect(page.getByText('≈ 262,177 g en el libro')).toBeVisible()
    await expect(
      page.getByText('CrisMetal T-00001 · compra a Tipitapa', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText('+100 lb', { exact: true })).toBeVisible()
    await expect(
      page.getByText('Inventario inicial · Conteo inicial', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText('+239 lb', { exact: true })).toBeVisible()
    await expect(
      page.getByText('Factura 00001 · compra a Cliente común', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText('+199 lb', { exact: true })).toBeVisible()
    await expect(
      page.getByText('Factura 00002 · compra a Cliente común', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText('+40 lb', { exact: true })).toBeVisible()
    await expect(page.getByText('Saldo 578 lb', { exact: true })).toBeVisible()

    // The new material gets its general price and its kg unit in the rest of the app.
    await navegarA(page, 'Clientes')
    const detalleGeneral = page.getByRole('region', { name: 'Precios del proveedor' })
    const filaOroCliente = detalleGeneral
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'Oro', exact: true }) })
    await expect(filaOroCliente).toContainText('C$ 500.00')
    await expect(filaOroCliente).toContainText('General')

    await navegarA(page, 'Compra')
    const filaOroCompra = page
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: /^Oro/ }) })
    await expect(filaOroCompra).toContainText('/ kg')
    await expect(filaOroCompra.getByLabel('Precio por libra de Oro')).toHaveValue('500.00')
  })
})
