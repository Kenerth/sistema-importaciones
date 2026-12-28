/** Impresión con `window.print()`: la clase en el body aísla lo que se imprime
 *  (la factura o la hoja de inventario) de todo lo demás. */
function imprimirConClase(clase: string): void {
  document.body.classList.add(clase)
  const limpiar = () => {
    document.body.classList.remove(clase)
    window.removeEventListener('afterprint', limpiar)
  }
  window.addEventListener('afterprint', limpiar)
  window.print()
  window.setTimeout(limpiar, 1500)
}

export function imprimirFactura(): void {
  imprimirConClase('imprimiendo-factura')
}

export function imprimirInventario(): void {
  imprimirConClase('imprimiendo-inventario')
}
