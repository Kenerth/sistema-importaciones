import type { CompraDraft } from '@/lib/draft'
import type { Ruta } from '@/lib/navegacion'
import type { ComprobanteCompra } from '@/data/mock'
import type { PestanasApi } from '@/context/usePestanas'
import type { AccionesApi } from '@/context/useAccionesRapidas'
import { ComprasScreen } from '@/pages/ComprasScreen'
import { FacturasScreen } from '@/pages/FacturasScreen'
import { ClientesScreen } from '@/pages/ClientesScreen'
import { InventarioScreen } from '@/pages/InventarioScreen'
import { VentasScreen } from '@/pages/VentasScreen'
import { ReportesScreen } from '@/pages/ReportesScreen'
import { CrisMetalScreen } from '@/pages/CrisMetalScreen'

interface Props {
  ruta: Ruta
  pestanas: PestanasApi
  acciones: AccionesApi
  onVerFactura: (doc: ComprobanteCompra) => void
  onCorregir: (draft: CompraDraft) => void
}

export function RutaActual({ ruta, pestanas, acciones, onVerFactura, onCorregir }: Props) {
  if (ruta.pantalla === 'compra') {
    return (
      <ComprasScreen
        pestanas={pestanas.pestanas}
        activaId={pestanas.activaId}
        onActivar={pestanas.activar}
        onNueva={pestanas.agregar}
        onCerrar={pestanas.cerrar}
        onPestana={pestanas.actualizar}
        onVerFactura={onVerFactura}
        accionInicial={acciones.accionCompra}
        onAccionConsumida={acciones.consumir}
      />
    )
  }
  if (ruta.pantalla === 'facturas') {
    return <FacturasScreen buscarInicial={ruta.buscar} onCorregir={onCorregir} />
  }
  if (ruta.pantalla === 'clientes') {
    return (
      <ClientesScreen
        accionInicial={acciones.accionClientes}
        onAccionConsumida={acciones.consumir}
      />
    )
  }
  if (ruta.pantalla === 'inventario') {
    return (
      <InventarioScreen
        materialInicial={ruta.materialId}
        accionInicial={acciones.accionInventario}
        onAccionConsumida={acciones.consumir}
      />
    )
  }
  if (ruta.pantalla === 'ventas') return <VentasScreen />
  if (ruta.pantalla === 'reportes') return <ReportesScreen />
  return <CrisMetalScreen />
}
