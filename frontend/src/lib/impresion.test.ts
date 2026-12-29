import { describe, expect, it } from 'vitest'
import type { ComprobanteCompra, Material } from '@sistema/shared'
import {
  ControlImpresion,
  ESTADO_IMPRESION_INICIAL,
  IMPRESION_SOLO_ESCRITORIO,
  construirPayloadTicket,
  fechaTicket,
  type EstadoImpresion,
  type ImpresionDeps,
} from './impresion'

const materiales: Material[] = [
  { id: 'm-cobre2', codigo: 'C2', nombre: 'Cobre No. 2', unidad: 'lb' },
  { id: 'm-lata', codigo: 'LA', nombre: 'Lata', unidad: 'lb' },
]

function fechaLocal(y: number, m: number, d: number, h: number, min: number): string {
  return new Date(y, m - 1, d, h, min, 0).toISOString()
}

function compraEjemplo(extra: Partial<ComprobanteCompra> = {}): ComprobanteCompra {
  return {
    id: 'c-1',
    numero: 9,
    tipo: 'compra',
    fecha: fechaLocal(2026, 12, 27, 14, 49),
    proveedorId: 'general',
    proveedorNombre: 'Rosa Pérez',
    estado: 'vigente',
    items: [
      {
        materialId: 'm-cobre2',
        precioCentavos: 1100,
        pesadas: [
          { id: 'p-1', peso: 120, tara: 0 },
          { id: 'p-2', peso: 85, tara: 6 },
        ],
      },
      {
        materialId: 'm-lata',
        precioCentavos: 210,
        pesadas: [{ id: 'p-3', peso: 60, tara: 2 }],
      },
    ],
    totalCentavos: 231080,
    ...extra,
  }
}

function depsFalsos(resultados: Array<() => Promise<unknown>>, esTauri = true): {
  deps: ImpresionDeps
  llamadas: Array<{ comando: string; args: Record<string, unknown> | undefined }>
} {
  const llamadas: Array<{ comando: string; args: Record<string, unknown> | undefined }> = []
  const deps: ImpresionDeps = {
    esTauri: () => esTauri,
    invoke: (comando, args) => {
      llamadas.push({ comando, args })
      const siguiente = resultados.shift()
      return siguiente ? siguiente() : Promise.resolve(undefined)
    },
  }
  return { deps, llamadas }
}

describe('payload del ticket ESC/POS', () => {
  it('formatea la fecha del talonario en dd/mm/yyyy hh:mm a.m./p.m.', () => {
    expect(fechaTicket(fechaLocal(2026, 12, 27, 14, 49))).toBe('27/12/2026 02:49 p.m.')
    expect(fechaTicket(fechaLocal(2026, 12, 27, 9, 5))).toBe('27/12/2026 09:05 a.m.')
  })

  it('builds the spec example with integer centavos, weights and mixed payment', () => {
    const payload = construirPayloadTicket(
      compraEjemplo({ anticipoAplicadoCentavos: 150000 }),
      materiales,
    )
    expect(payload.copia).toBe(false)
    expect(payload.numero).toBe('00009')
    expect(payload.fecha).toBe('27/12/2026 02:49 p.m.')
    expect(payload.proveedor).toBe('Rosa Pérez')
    expect(payload.filas).toEqual([
      {
        nombre: 'Cobre No. 2',
        cantidad: 199,
        unidad: 'lb',
        precioCentavos: 1100,
        subtotalCentavos: 218900,
      },
      {
        nombre: 'Lata',
        cantidad: 58,
        unidad: 'lb',
        precioCentavos: 210,
        subtotalCentavos: 12180,
      },
    ])
    expect(payload.totalCentavos).toBe(231080)
    expect(payload.pago).toEqual({
      tipo: 'mixto',
      anticipoCentavos: 150000,
      efectivoCentavos: 81080,
    })
    expect(payload.firma).toBe('Firma del comprador: ____________________')
    expect(Number.isInteger(payload.totalCentavos)).toBe(true)
    for (const fila of payload.filas) {
      expect(Number.isInteger(fila.cantidad)).toBe(true)
      expect(Number.isInteger(fila.precioCentavos)).toBe(true)
      expect(Number.isInteger(fila.subtotalCentavos)).toBe(true)
    }
  })

  it('uses the branch payment line and the COPIA flag for reprints', () => {
    const sucursal = construirPayloadTicket(
      compraEjemplo({ numero: 9, origen: 'sucursal' }),
      materiales,
      { copia: true },
    )
    expect(sucursal.copia).toBe(true)
    expect(sucursal.numero).toBe('T-00009')
    expect(sucursal.pago).toEqual({ tipo: 'sucursal' })

    const efectivo = construirPayloadTicket(compraEjemplo(), materiales)
    expect(efectivo.pago).toEqual({ tipo: 'efectivo' })
  })
})

describe('estado de la impresión del escritorio', () => {
  it('starts idle and reports a notice when not running inside Tauri', async () => {
    const { deps, llamadas } = depsFalsos([], false)
    const estados: EstadoImpresion[] = []
    const control = new ControlImpresion(deps, (estado) => estados.push(estado))
    expect(control.estado).toEqual(ESTADO_IMPRESION_INICIAL)

    const resultado = await control.imprimir(compraEjemplo(), materiales)
    expect(resultado).toEqual({
      fase: 'no-disponible',
      copia: false,
      mensaje: IMPRESION_SOLO_ESCRITORIO,
    })
    expect(llamadas).toHaveLength(0)
    expect(estados.map((e) => e.fase)).toEqual(['no-disponible'])
  })

  it('emits the ticket through the Rust command and reaches the printed state', async () => {
    const { deps, llamadas } = depsFalsos([() => Promise.resolve(undefined)], true)
    const estados: EstadoImpresion[] = []
    const control = new ControlImpresion(deps, (estado) => estados.push(estado))

    const resultado = await control.imprimir(
      compraEjemplo({ anticipoAplicadoCentavos: 150000 }),
      materiales,
    )
    expect(resultado).toEqual({
      fase: 'impreso',
      copia: false,
      mensaje: 'Ticket enviado a la impresora.',
    })
    expect(estados.map((e) => e.fase)).toEqual(['imprimiendo', 'impreso'])
    expect(llamadas).toHaveLength(1)
    expect(llamadas[0].comando).toBe('imprimir_comprobante')
    const payload = llamadas[0].args?.payload as Record<string, unknown>
    expect(payload.copia).toBe(false)
    expect(payload.totalCentavos).toBe(231080)
    expect(payload.numero).toBe('00009')
  })

  it('keeps the failure message and retries with the same payload without duplicating', async () => {
    const { deps, llamadas } = depsFalsos(
      [
        () => Promise.reject('La impresora no responde en 192.168.1.50:9100.'),
        () => Promise.resolve(undefined),
      ],
      true,
    )
    const estados: EstadoImpresion[] = []
    const control = new ControlImpresion(deps, (estado) => estados.push(estado))

    const fallo = await control.imprimir(compraEjemplo(), materiales)
    expect(fallo).toEqual({
      fase: 'error',
      copia: false,
      mensaje: 'La impresora no responde en 192.168.1.50:9100.',
    })

    const reintento = await control.reintentar()
    expect(reintento).toEqual({
      fase: 'impreso',
      copia: false,
      mensaje: 'Ticket enviado a la impresora.',
    })
    expect(estados.map((e) => e.fase)).toEqual(['imprimiendo', 'error', 'imprimiendo', 'impreso'])
    expect(llamadas).toHaveLength(2)
    expect(llamadas[1].comando).toBe('imprimir_comprobante')
    expect(llamadas[1].args?.payload).toEqual(llamadas[0].args?.payload)
  })

  it('sends copia=true for "Imprimir otra copia" and keeps it on retry', async () => {
    const { deps, llamadas } = depsFalsos(
      [() => Promise.reject(new Error('Sin papel')), () => Promise.resolve(undefined)],
      true,
    )
    const control = new ControlImpresion(deps)
    const fallo = await control.imprimir(compraEjemplo(), materiales, { copia: true })
    expect(fallo).toEqual({ fase: 'error', copia: true, mensaje: 'Sin papel' })

    const reintento = await control.reintentar()
    expect(reintento.fase).toBe('impreso')
    expect(reintento.copia).toBe(true)
    expect(llamadas).toHaveLength(2)
    for (const llamada of llamadas) {
      expect((llamada.args?.payload as { copia: boolean }).copia).toBe(true)
    }
  })

  it('does nothing on retry without a previous attempt and resets on limpiar', async () => {
    const { deps, llamadas } = depsFalsos([], true)
    const control = new ControlImpresion(deps)
    expect(await control.reintentar()).toEqual(ESTADO_IMPRESION_INICIAL)
    expect(llamadas).toHaveLength(0)

    await control.imprimir(compraEjemplo(), materiales)
    control.limpiar()
    expect(control.estado).toEqual(ESTADO_IMPRESION_INICIAL)
  })

  it('reports the real network printer destination after printing', async () => {
    const { deps } = depsFalsos(
      [() => Promise.resolve({ via: 'red', destino: '192.168.123.100:9100' })],
      true,
    )
    const control = new ControlImpresion(deps)
    const resultado = await control.imprimir(compraEjemplo(), materiales)
    expect(resultado).toEqual({
      fase: 'impreso',
      copia: false,
      mensaje: 'Ticket enviado a la impresora (192.168.123.100:9100).',
    })
  })

  it('reports the Windows spooler path honestly with the printer name', async () => {
    const { deps } = depsFalsos(
      [() => Promise.resolve({ via: 'spooler', destino: '3nStar RPT004' })],
      true,
    )
    const control = new ControlImpresion(deps)
    const resultado = await control.imprimir(compraEjemplo(), materiales)
    expect(resultado).toEqual({
      fase: 'impreso',
      copia: false,
      mensaje:
        'Ticket enviado al spooler de Windows (nombre: 3nStar RPT004). Si no sale papel, verificá que sea la impresora térmica y no Microsoft Print to PDF.',
    })
  })

  it('keeps the old success text when the response has no via', async () => {
    const { deps } = depsFalsos([() => Promise.resolve({})], true)
    const control = new ControlImpresion(deps)
    const resultado = await control.imprimir(compraEjemplo(), materiales)
    expect(resultado).toEqual({
      fase: 'impreso',
      copia: false,
      mensaje: 'Ticket enviado a la impresora.',
    })
  })

  it('uses "Copia enviada" for copies over the network', async () => {
    const { deps } = depsFalsos(
      [() => Promise.resolve({ via: 'red', destino: '192.168.123.100:9100' })],
      true,
    )
    const control = new ControlImpresion(deps)
    const resultado = await control.imprimir(compraEjemplo(), materiales, { copia: true })
    expect(resultado).toEqual({
      fase: 'impreso',
      copia: true,
      mensaje: 'Copia enviada a la impresora (192.168.123.100:9100).',
    })
  })
})
