import { expect, test } from '@playwright/test'
import {
  MONTO,
  abrirEstadoDeCuenta,
  abrirRuta,
  cerrarPestanaEmitida,
  compraEmpresaSimple,
  fijarHora,
  filaDeTabla,
  filaDeTablaConEncabezado,
  irAVistaPrevia,
  navegarA,
} from './helpers'

test.describe('Facturas: anular y corregir', () => {
  test.beforeEach(async ({ page }) => {
    await fijarHora(page, '2026-12-28T12:00:00.000Z')
    await abrirRuta(page, '#compra')
    await expect(page.getByRole('heading', { name: 'Nueva compra' })).toBeVisible()
  })

  test('recorrido 2a: anular exige motivo, marca Anulada y revierte el inventario', async ({
    page,
  }) => {
    await compraEmpresaSimple(
      page,
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 100 }] }],
      { expectedSuccess: 'Factura 00001 emitida' },
    )
    await expect(
      page.locator('section').filter({
        has: page.getByRole('heading', { name: 'Factura 00001 emitida' }),
      }),
    ).toContainText('C$ 1,000.00')

    await navegarA(page, 'Facturas')
    await expect(page.getByRole('heading', { name: 'Facturas', exact: true })).toBeVisible()
    const fila = filaDeTabla(page, '00001')
    await expect(fila).toContainText('Vigente')
    await expect(fila).toContainText('C$ 1,000.00')
    await fila.click()

    const detalle = page.getByRole('dialog', { name: 'Detalle de Factura 00001' })
    await expect(detalle).toBeVisible()
    await detalle.getByRole('button', { name: 'Anular factura', exact: true }).click()

    const modal = page.getByRole('dialog', { name: 'Anular Factura 00001' })
    await expect(modal).toBeVisible()
    const confirmar = modal.getByRole('button', { name: 'Anular factura', exact: true })
    await expect(confirmar).toBeDisabled()
    await modal.getByLabel('Motivo (obligatorio)').fill('Se eligió el proveedor equivocado')
    await expect(confirmar).toBeEnabled()
    await confirmar.click()
    await expect(modal).toBeHidden()

    await expect(detalle).toContainText('Anulada')
    await expect(detalle).toContainText(
      'Motivo de anulación: Se eligió el proveedor equivocado',
    )
    await expect(detalle.getByRole('button', { name: 'Anular factura', exact: true })).toHaveCount(0)
    await expect(detalle.getByRole('button', { name: 'Corregir', exact: true })).toHaveCount(0)
    await expect(fila).toContainText('Anulada')
    await detalle.getByRole('button', { name: 'Cerrar detalle', exact: true }).click()
    await expect(detalle).toBeHidden()

    await navegarA(page, 'Inventario')
    await expect(page.getByRole('heading', { name: 'Inventario', exact: true })).toBeVisible()
    const resumen = filaDeTablaConEncabezado(page, 'En bodega', 'Cobre No. 2')
    await expect(resumen).toContainText('—')

    await abrirEstadoDeCuenta(page, 'Cobre No. 2')
    await expect(page.getByText('Factura 00001 · compra a Cliente común')).toBeVisible()
    await expect(page.getByText('Anulación de la factura 00001 · Cliente común')).toBeVisible()
    await expect(page.getByText('Motivo: Se eligió el proveedor equivocado')).toBeVisible()
    await expect(page.getByText('+100 lb', { exact: true })).toBeVisible()
    await expect(page.getByText('−100 lb', { exact: true })).toBeVisible()
    await expect(page.getByText('Saldo 0 lb', { exact: true })).toBeVisible()
  })

  test('recorrido 2b: corregir exige motivo, anula la original y emite la nueva vinculada', async ({
    page,
  }) => {
    await compraEmpresaSimple(
      page,
      [{ material: 'Cobre No. 2', pesadas: [{ peso: 100 }] }],
      { expectedSuccess: 'Factura 00001 emitida' },
    )
    await cerrarPestanaEmitida(page)

    await navegarA(page, 'Facturas')
    await filaDeTabla(page, '00001').click()
    const detalleOriginal = page.getByRole('dialog', { name: 'Detalle de Factura 00001' })
    await detalleOriginal.getByRole('button', { name: 'Corregir', exact: true }).click()

    const modal = page.getByRole('dialog', { name: 'Corregir Factura 00001' })
    await expect(modal).toBeVisible()
    const confirmar = modal.getByRole('button', { name: 'Anular y corregir', exact: true })
    await expect(confirmar).toBeDisabled()
    await modal.getByLabel('Motivo (obligatorio)').fill('Precio equivocado')
    await expect(confirmar).toBeEnabled()
    await confirmar.click()
    await expect(modal).toBeHidden()

    await expect(page.getByRole('heading', { name: 'Nueva compra' })).toBeVisible()
    await expect(
      page.getByText(
        'Corrigiendo la factura 00001 — se emite como factura nueva al guardar.',
      ),
    ).toBeVisible()
    // The correction keeps the original weighing and opens a linked draft.
    await expect(page.getByRole('cell', { name: '100 lb', exact: true })).toBeVisible()

    await page.getByLabel('Precio por libra de Cobre No. 2').fill('11')
    await expect(page.getByRole('cell', { name: 'C$ 1,100.00', exact: true })).toBeVisible()
    await irAVistaPrevia(page)
    await page.getByRole('button', { name: 'Solo emitir', exact: true }).click()

    const modalPrecio = page.getByRole('dialog', { name: 'Se cambió un precio' })
    await expect(modalPrecio).toBeVisible()
    await modalPrecio.getByRole('button', { name: 'Solo esta factura', exact: true }).click()
    await expect(modalPrecio).toBeHidden()

    const exito = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Factura 00002 emitida' }),
    })
    await expect(exito).toBeVisible()
    await expect(exito).toContainText('C$ 1,100.00')
    await cerrarPestanaEmitida(page)

    await navegarA(page, 'Facturas')
    const filaOriginal = filaDeTabla(page, '00001')
    await expect(filaOriginal).toContainText('Anulada')
    const filaNueva = filaDeTabla(page, '00002')
    await expect(filaNueva).toContainText('Vigente')

    await filaOriginal.click()
    const detalleAnulada = page.getByRole('dialog', { name: 'Detalle de Factura 00001' })
    await expect(detalleAnulada).toContainText('Anulada')
    await expect(detalleAnulada).toContainText('Motivo de anulación: Precio equivocado')
    await expect(detalleAnulada).toContainText('Reemplazada por: Factura 00002')
    await detalleAnulada.getByRole('button', { name: 'Cerrar detalle', exact: true }).click()

    await filaNueva.click()
    const detalleNueva = page.getByRole('dialog', { name: 'Detalle de Factura 00002' })
    await expect(detalleNueva).toContainText('Vigente')
    await expect(detalleNueva).toContainText('Corrige a: Factura 00001')
    await expect(detalleNueva).toContainText('Cobre No. 2')
    await expect(detalleNueva).toContainText(MONTO.cobre2Factura)
    await expect(detalleNueva).toContainText('C$ 1,100.00')
    await detalleNueva.getByRole('button', { name: 'Cerrar detalle', exact: true }).click()
    await expect(detalleNueva).toBeHidden()

    await navegarA(page, 'Inventario')
    const resumen = filaDeTablaConEncabezado(page, 'En bodega', 'Cobre No. 2')
    await expect(resumen).toContainText('100 lb')
    await abrirEstadoDeCuenta(page, 'Cobre No. 2')
    await expect(page.getByText('Factura 00001 · compra a Cliente común')).toBeVisible()
    await expect(page.getByText('Factura 00002 · compra a Cliente común')).toBeVisible()
    await expect(page.getByText('Anulación de la factura 00001 · Cliente común')).toBeVisible()
    await expect(page.getByText('Motivo: Precio equivocado')).toBeVisible()
    await expect(page.getByText('Saldo 100 lb', { exact: true }).first()).toBeVisible()
  })
})
