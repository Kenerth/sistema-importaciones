import { EMPRESA, type Comprobante, type Material } from '@/data/mock'
import { horaCorta, numeroDocumento } from '@sistema/shared'
import { filasComprobante } from './descargas'

/** Impresión con `window.print()`: la clase en el body aísla lo que se imprime
 *  (la factura o la hoja de inventario) de todo lo demás. */
function imprimirConClase(clase: string, nombreArchivo?: string): void {
  const tituloPrevio = document.title
  if (nombreArchivo) document.title = nombreArchivo
  document.body.classList.add(clase)
  const limpiar = () => {
    document.body.classList.remove(clase)
    if (nombreArchivo) document.title = tituloPrevio
    window.removeEventListener('afterprint', limpiar)
  }
  window.addEventListener('afterprint', limpiar)
  window.print()
  window.setTimeout(limpiar, 1500)
}

export function imprimirFactura(nombreArchivo?: string): void {
  imprimirConClase('imprimiendo-factura', nombreArchivo)
}

export function imprimirInventario(): void {
  imprimirConClase('imprimiendo-inventario')
}

export interface EmpresaTicketPayload {
  nombre: string
  linea: string
  direccion: string
  telefonos: string
}

export interface FilaTicketPayload {
  nombre: string
  cantidad: number
  unidad: string
  precioCentavos: number
  subtotalCentavos: number
}

export type PagoTicketPayload =
  | { tipo: 'efectivo' }
  | { tipo: 'sucursal' }
  | { tipo: 'mixto'; anticipoCentavos: number; efectivoCentavos: number }

export interface TicketPayload {
  copia: boolean
  empresa: EmpresaTicketPayload
  titulo: string
  numero: string
  fecha: string
  proveedor?: string
  filas: FilaTicketPayload[]
  totalCentavos: number
  pago: PagoTicketPayload
  firma: string
}

export type FaseImpresion = 'inactivo' | 'imprimiendo' | 'impreso' | 'error' | 'no-disponible'

export interface EstadoImpresion {
  fase: FaseImpresion
  copia: boolean
  mensaje: string | null
}

export const ESTADO_IMPRESION_INICIAL: EstadoImpresion = {
  fase: 'inactivo',
  copia: false,
  mensaje: null,
}

export const IMPRESION_SOLO_ESCRITORIO =
  'La impresión térmica solo está disponible en la app de escritorio.'

export interface ImpresionDeps {
  esTauri: () => boolean
  invoke: (comando: string, args?: Record<string, unknown>) => Promise<unknown>
}

export function fechaTicket(iso: string): string {
  const date = new Date(iso)
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  const [clock = '00:00', suffix = ''] = horaCorta(iso).split(' ')
  const [hour = '00', minute = '00'] = clock.split(':')
  return `${day}/${month}/${year} ${hour.padStart(2, '0')}:${minute} ${suffix}`.trim()
}

function pagoDe(comprobante: Comprobante): PagoTicketPayload {
  if (comprobante.tipo === 'compra') {
    if (comprobante.origen === 'sucursal') return { tipo: 'sucursal' }
    const anticipo = comprobante.anticipoAplicadoCentavos ?? 0
    if (anticipo > 0) {
      return {
        tipo: 'mixto',
        anticipoCentavos: anticipo,
        efectivoCentavos: comprobante.totalCentavos - anticipo,
      }
    }
  }
  return { tipo: 'efectivo' }
}

export function construirPayloadTicket(
  comprobante: Comprobante,
  materiales: Material[],
  opciones: { copia?: boolean } = {},
): TicketPayload {
  const filas: FilaTicketPayload[] = filasComprobante(comprobante, materiales).map((fila) => ({
    nombre: fila.nombre,
    cantidad: fila.cantidad,
    unidad: fila.unidad,
    precioCentavos: fila.precioCentavos,
    subtotalCentavos: fila.totalCentavos,
  }))
  const numero =
    comprobante.tipo === 'compra'
      ? numeroDocumento('compra', comprobante.numero, comprobante.origen)
      : numeroDocumento('venta', comprobante.numero)
  const payload: TicketPayload = {
    copia: opciones.copia === true,
    empresa: {
      nombre: EMPRESA.nombre,
      linea: EMPRESA.linea,
      direccion: EMPRESA.direccion,
      telefonos: EMPRESA.telefonos,
    },
    titulo: comprobante.tipo === 'compra' ? EMPRESA.tituloDocumento : 'COMPROBANTE DE VENTA',
    numero,
    fecha: fechaTicket(comprobante.fecha),
    filas,
    totalCentavos: comprobante.totalCentavos,
    pago: pagoDe(comprobante),
    firma: 'Firma del comprador: ____________________',
  }
  if (comprobante.tipo === 'compra' && comprobante.proveedorNombre.trim() !== '') {
    payload.proveedor = comprobante.proveedorNombre
  }
  return payload
}

export interface ResultadoImpresion {
  via: 'red' | 'spooler'
  destino: string
}

function leerResultadoImpresion(valor: unknown): ResultadoImpresion | null {
  if (!valor || typeof valor !== 'object') return null
  const registro = valor as { via?: unknown; destino?: unknown }
  if (registro.via !== 'red' && registro.via !== 'spooler') return null
  if (typeof registro.destino !== 'string') return null
  return { via: registro.via, destino: registro.destino }
}

export function mensajeExitoImpresion(respuesta: unknown, copia: boolean): string {
  const resultado = leerResultadoImpresion(respuesta)
  const prefijo = copia ? 'Copia enviada' : 'Ticket enviado'
  if (!resultado) {
    return `${prefijo} a la impresora.`
  }
  if (resultado.via === 'red') {
    return `${prefijo} a la impresora (${resultado.destino}).`
  }
  return `${prefijo} al spooler de Windows (nombre: ${resultado.destino}). Si no sale papel, verificá que sea la impresora térmica y no Microsoft Print to PDF.`
}

export function mensajeDeError(error: unknown): string {
  if (typeof error === 'string' && error.trim() !== '') return error.trim()
  if (error instanceof Error && error.message.trim() !== '') return error.message.trim()
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message.trim() !== '') return message.trim()
  }
  return 'No se pudo imprimir el comprobante.'
}

interface UltimoIntento {
  comprobante: Comprobante
  materiales: Material[]
  copia: boolean
}

export class ControlImpresion {
  estado: EstadoImpresion = ESTADO_IMPRESION_INICIAL
  private ultimo: UltimoIntento | null = null

  constructor(
    private readonly deps: ImpresionDeps,
    private readonly onEstado: (estado: EstadoImpresion) => void = () => {},
  ) {}

  private emitir(estado: EstadoImpresion): EstadoImpresion {
    this.estado = estado
    this.onEstado(estado)
    return estado
  }

  private async enviar(
    comprobante: Comprobante,
    materiales: Material[],
    copia: boolean,
  ): Promise<EstadoImpresion> {
    if (!this.deps.esTauri()) {
      return this.emitir({
        fase: 'no-disponible',
        copia,
        mensaje: IMPRESION_SOLO_ESCRITORIO,
      })
    }
    this.emitir({ fase: 'imprimiendo', copia, mensaje: null })
    try {
      const payload = construirPayloadTicket(comprobante, materiales, { copia })
      const respuesta = await this.deps.invoke('imprimir_comprobante', { payload })
      return this.emitir({
        fase: 'impreso',
        copia,
        mensaje: mensajeExitoImpresion(respuesta, copia),
      })
    } catch (error) {
      return this.emitir({ fase: 'error', copia, mensaje: mensajeDeError(error) })
    }
  }

  async imprimir(
    comprobante: Comprobante,
    materiales: Material[],
    opciones: { copia?: boolean } = {},
  ): Promise<EstadoImpresion> {
    const copia = opciones.copia === true
    this.ultimo = { comprobante, materiales, copia }
    return this.enviar(comprobante, materiales, copia)
  }

  async reintentar(): Promise<EstadoImpresion> {
    if (!this.ultimo) return this.estado
    return this.enviar(this.ultimo.comprobante, this.ultimo.materiales, this.ultimo.copia)
  }

  limpiar(): void {
    this.ultimo = null
    this.emitir(ESTADO_IMPRESION_INICIAL)
  }
}
