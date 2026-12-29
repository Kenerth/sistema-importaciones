import { describe, expect, it } from 'vitest'
import {
  ERROR_CODES,
  ajusteInventarioSchema,
  compraSchema,
  precioSchema,
  ventaSchema,
} from './validators'

const FECHA = '2026-12-27T10:00:00.000Z'

function issuesDe(resultado: ReturnType<typeof compraSchema.safeParse>) {
  return resultado.success ? [] : resultado.error.issues
}

describe('compraSchema (S2, S5)', () => {
  const compraValida = {
    id: 'c-1',
    fecha: FECHA,
    proveedorId: 'p-rosa',
    items: [
      {
        materialId: 'm-cobre2',
        precioCentavos: 1100,
        pesadas: [
          { peso: 120, tara: 0 },
          { peso: 85, tara: 6 },
        ],
      },
      {
        materialId: 'm-lata',
        precioCentavos: 210,
        pesadas: [{ peso: 60, tara: 2 }],
      },
    ],
  }

  it('acepta la forma exacta del contrato y conserva los enteros', () => {
    const resultado = compraSchema.safeParse(compraValida)
    expect(resultado.success).toBe(true)
    if (resultado.success) {
      expect(resultado.data).toEqual(compraValida)
    }
  })

  it('acepta los opcionales corrigeA, anticipoAplicadoCentavos y origen', () => {
    const resultado = compraSchema.safeParse({
      ...compraValida,
      corrigeA: 5,
      anticipoAplicadoCentavos: 150000,
      origen: 'sucursal',
    })
    expect(resultado.success).toBe(true)
  })

  it('rechaza una pesada con tara > peso con código TARA_INVALIDA y mensaje "Revisar tara"', () => {
    const resultado = compraSchema.safeParse({
      ...compraValida,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [{ peso: 50, tara: 60 }],
        },
      ],
    })
    expect(resultado.success).toBe(false)
    const issue = issuesDe(resultado).find(
      (i) =>
        (i as { params?: { code?: string } }).params?.code === ERROR_CODES.TARA_INVALIDA,
    )
    expect(issue?.message).toBe('Revisar tara')
    expect((issue as { params?: { code?: string } } | undefined)?.params).toMatchObject({
      code: 'TARA_INVALIDA',
    })
  })

  it('acepta pesos y taras con un decimal (media libra) y los conserva', () => {
    const resultado = compraSchema.safeParse({
      ...compraValida,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [{ peso: 0.5, tara: 0 }],
        },
        {
          materialId: 'm-lata',
          precioCentavos: 210,
          pesadas: [{ peso: 10.5, tara: 0.5 }],
        },
      ],
    })
    expect(resultado.success).toBe(true)
    if (resultado.success) {
      expect(resultado.data.items[1].pesadas[0]).toEqual({ peso: 10.5, tara: 0.5 })
    }
  })

  it('rechaza pesos negativos, con dos decimales o items vacíos', () => {
    const negativo = compraSchema.safeParse({
      ...compraValida,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [{ peso: -1, tara: 0 }],
        },
      ],
    })
    expect(negativo.success).toBe(false)

    const dosDecimales = compraSchema.safeParse({
      ...compraValida,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [{ peso: 10.55, tara: 0 }],
        },
      ],
    })
    expect(dosDecimales.success).toBe(false)

    const taraDosDecimales = compraSchema.safeParse({
      ...compraValida,
      items: [
        {
          materialId: 'm-cobre2',
          precioCentavos: 1100,
          pesadas: [{ peso: 10, tara: 0.55 }],
        },
      ],
    })
    expect(taraDosDecimales.success).toBe(false)

    const sinItems = compraSchema.safeParse({ ...compraValida, items: [] })
    expect(sinItems.success).toBe(false)
  })

  it('rechaza precios negativos o no enteros', () => {
    expect(
      compraSchema.safeParse({
        ...compraValida,
        items: [
          {
            materialId: 'm-cobre2',
            precioCentavos: -100,
            pesadas: [{ peso: 10, tara: 0 }],
          },
        ],
      }).success,
    ).toBe(false)
    expect(
      compraSchema.safeParse({
        ...compraValida,
        items: [
          {
            materialId: 'm-cobre2',
            precioCentavos: 11.5,
            pesadas: [{ peso: 10, tara: 0 }],
          },
        ],
      }).success,
    ).toBe(false)
  })
})

describe('ventaSchema (S2)', () => {
  const ventaValida = {
    id: 'v-1',
    fecha: FECHA,
    items: [{ materialId: 'm-cobre2', cantidad: 30, precioCentavos: 1400 }],
  }

  it('acepta la forma exacta del contrato', () => {
    const resultado = ventaSchema.safeParse(ventaValida)
    expect(resultado.success).toBe(true)
    if (resultado.success) expect(resultado.data).toEqual(ventaValida)
  })

  it('rechaza cantidades o precios no positivos y falta de items', () => {
    expect(
      ventaSchema.safeParse({
        ...ventaValida,
        items: [{ materialId: 'm-cobre2', cantidad: 0, precioCentavos: 1400 }],
      }).success,
    ).toBe(false)
    expect(
      ventaSchema.safeParse({
        ...ventaValida,
        items: [{ materialId: 'm-cobre2', cantidad: 1.5, precioCentavos: 1400 }],
      }).success,
    ).toBe(false)
    expect(
      ventaSchema.safeParse({
        ...ventaValida,
        items: [{ materialId: 'm-cobre2', cantidad: 10, precioCentavos: -1 }],
      }).success,
    ).toBe(false)
    expect(ventaSchema.safeParse({ ...ventaValida, items: [] }).success).toBe(false)
    expect(ventaSchema.safeParse({ id: 'v-1', fecha: FECHA }).success).toBe(false)
  })
})

describe('ajusteInventarioSchema (S2)', () => {
  const ajusteValido = {
    id: 'aj-1',
    materialId: 'm-cobre2',
    cantidadGramos: 90265,
    tipo: 'inicial',
    nota: 'conteo en bodega',
    fecha: FECHA,
  }

  it('acepta la forma exacta del contrato con y sin nota', () => {
    expect(ajusteInventarioSchema.safeParse(ajusteValido).success).toBe(true)
    const sinNota = { ...ajusteValido }
    delete (sinNota as { nota?: string }).nota
    const resultado = ajusteInventarioSchema.safeParse(sinNota)
    expect(resultado.success).toBe(true)
  })

  it('rechaza tipo distinto de inicial, gramos no positivos o no enteros', () => {
    expect(
      ajusteInventarioSchema.safeParse({ ...ajusteValido, tipo: 'merma' }).success,
    ).toBe(false)
    expect(
      ajusteInventarioSchema.safeParse({ ...ajusteValido, cantidadGramos: 0 }).success,
    ).toBe(false)
    expect(
      ajusteInventarioSchema.safeParse({ ...ajusteValido, cantidadGramos: 10.5 }).success,
    ).toBe(false)
    expect(
      ajusteInventarioSchema.safeParse({ ...ajusteValido, cantidadGramos: -5 }).success,
    ).toBe(false)
  })
})

describe('precioSchema (S2)', () => {
  const precioValido = {
    clienteId: 'p-rosa',
    materialId: 'm-cobre2',
    precioCentavos: 1100,
    motivo: 'Cambio de precio acordado',
  }

  it('acepta la forma exacta del contrato', () => {
    const resultado = precioSchema.safeParse(precioValido)
    expect(resultado.success).toBe(true)
    if (resultado.success) expect(resultado.data).toEqual(precioValido)
  })

  it('rechaza motivo vacío, precio no positivo o no entero y campos faltantes', () => {
    expect(precioSchema.safeParse({ ...precioValido, motivo: '' }).success).toBe(false)
    expect(precioSchema.safeParse({ ...precioValido, motivo: '   ' }).success).toBe(false)
    expect(precioSchema.safeParse({ ...precioValido, precioCentavos: 0 }).success).toBe(false)
    expect(precioSchema.safeParse({ ...precioValido, precioCentavos: -10 }).success).toBe(false)
    expect(precioSchema.safeParse({ ...precioValido, precioCentavos: 11.5 }).success).toBe(false)
    expect(precioSchema.safeParse({ ...precioValido, clienteId: '' }).success).toBe(false)
    expect(precioSchema.safeParse({ ...precioValido, materialId: '' }).success).toBe(false)
  })
})
