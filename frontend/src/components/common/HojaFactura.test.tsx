import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { HojaFactura } from './HojaFactura'

describe('Hoja de la factura', () => {
  it('muestra el logo de la empresa en el encabezado', () => {
    const html = renderToStaticMarkup(
      <HojaFactura
        numero={9}
        fecha="2026-12-27T14:49:00.000Z"
        proveedorNombre="Rosa Pérez"
        filas={[
          {
            nombre: 'Cobre No. 2',
            cantidad: 199,
            unidad: 'lb',
            precioCentavos: 1100,
            subtotalCentavos: 218900,
          },
        ]}
        totalCentavos={218900}
      />,
    )
    expect(html).toMatch(/<img class="_hojaLogo_[0-9a-f]+" src="data:image\/png;base64,/)
  })
})
