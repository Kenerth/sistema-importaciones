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
