const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

/** Importe en córdobas: "C$ 2,310.80" (o "−C$ 800.00" si es negativo). */
export function monto(centavos: number): string {
  const abs = Math.abs(Math.round(centavos))
  const texto = (abs / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${centavos < 0 ? '−' : ''}C$ ${texto}`
}

/** Entero con separador de miles: "1,250". */
export function entero(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

/** "199 lb" */
export function cantidadConUnidad(n: number, unidad: string): string {
  return `${entero(n)} ${unidad}`
}

/** "27 diciembre, 2026" (como el estado de cuenta del banco). */
export function fechaLarga(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()} ${MESES[d.getMonth()]}, ${d.getFullYear()}`
}

/** "10:42 a.m." */
export function horaCorta(iso: string): string {
  const d = new Date(iso)
  let h = d.getHours()
  const sufijo = h >= 12 ? 'p.m.' : 'a.m.'
  h = h % 12 || 12
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${sufijo}`
}

/** "27 diciembre, 2026 · 10:42 a.m." */
export function fechaHora(iso: string): string {
  return `${fechaLarga(iso)} · ${horaCorta(iso)}`
}

/** Número visible tal como lo llevaría el talonario: "00007" o "V-00002". */
export function numeroDocumento(tipo: 'compra' | 'venta', numero: number): string {
  const relleno = String(numero).padStart(5, '0')
  return tipo === 'compra' ? relleno : `V-${relleno}`
}

/** "Factura 00007" o "Venta V-00002". */
export function codigoDocumento(c: { tipo: 'compra' | 'venta'; numero: number }): string {
  return c.tipo === 'compra' ? `Factura ${numeroDocumento('compra', c.numero)}` : `Venta ${numeroDocumento('venta', c.numero)}`
}

/** Valor para el campo de precio: "11.00". */
export function precioATexto(centavos: number): string {
  return (centavos / 100).toFixed(2)
}

/** Centavos a partir de lo escrito por la persona ("11", "11.5", "11.50"). */
export function parsearPrecio(texto: string): number {
  const limpio = texto.trim().replace(',', '.')
  if (limpio === '' || limpio === '.') return 0
  const n = Number(limpio)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.round(n * 100)
}

/** Deja solo dígitos y un único punto decimal. */
export function limpiarTextoPrecio(texto: string): string {
  const soloValidos = texto.replace(/[^\d.]/g, '')
  const [entero, ...resto] = soloValidos.split('.')
  return resto.length > 0 ? `${entero}.${resto.join('')}` : entero
}

/** Solo dígitos, como entero. */
export function parsearEntero(texto: string): number {
  const digitos = texto.replace(/\D/g, '')
  return digitos === '' ? 0 : Number(digitos)
}
