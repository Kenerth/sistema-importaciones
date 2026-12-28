import s from './AccionesRapidas.module.css'
import { cx } from '@/lib/cx'
import { Icon, Modal, type IconName } from '@/components/common/ui'

export type AccionRapida =
  | 'nueva-compra'
  | 'vista-previa'
  | 'venta'
  | 'anticipo'
  | 'nuevo-cliente'
  | 'nuevo-proveedor'
  | 'nuevo-material'
  | 'inventario-inicial'

const ACCIONES: Array<{
  id: AccionRapida
  titulo: string
  detalle: string
  icono: IconName
}> = [
  {
    id: 'nueva-compra',
    titulo: 'Nueva compra',
    detalle: 'Elegir proveedor y cargar pesadas',
    icono: 'compra',
  },
  {
    id: 'vista-previa',
    titulo: 'Vista previa y emisión',
    detalle: 'Revisar y emitir el borrador actual',
    icono: 'facturas',
  },
  {
    id: 'venta',
    titulo: 'Registrar venta',
    detalle: 'Salida de inventario en efectivo',
    icono: 'ventas',
  },
  {
    id: 'anticipo',
    titulo: 'Dar anticipo',
    detalle: 'A cuenta de la próxima compra',
    icono: 'clientes',
  },
  {
    id: 'nuevo-cliente',
    titulo: 'Nuevo cliente',
    detalle: 'Empieza con precios generales',
    icono: 'clientes',
  },
  {
    id: 'nuevo-proveedor',
    titulo: 'Nuevo proveedor',
    detalle: 'Guardar también los precios de la factura',
    icono: 'compra',
  },
  {
    id: 'nuevo-material',
    titulo: 'Agregar material',
    detalle: 'Nombre, unidad y precio general',
    icono: 'inventario',
  },
  {
    id: 'inventario-inicial',
    titulo: 'Inventario inicial',
    detalle: 'Ajuste positivo de apertura',
    icono: 'inventario',
  },
]

export function AccionesRapidas({
  abierto,
  onCerrar,
  onAccion,
}: {
  abierto: boolean
  onCerrar: () => void
  onAccion: (accion: AccionRapida) => void
}) {
  if (!abierto) return null
  return (
    <Modal title="Acciones rápidas" onClose={onCerrar} variant="sheet">
      <div className={cx(s.lista)}>
        {ACCIONES.map((accion) => (
          <button
            key={accion.id}
            type="button"
            className={cx(s.item)}
            onClick={() => onAccion(accion.id)}
          >
            <span className={cx(s.icono)}>
              <Icon name={accion.icono} size={22} />
            </span>
            <span className={cx(s.texto)}>
              <strong>{accion.titulo}</strong>
              <span>{accion.detalle}</span>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
