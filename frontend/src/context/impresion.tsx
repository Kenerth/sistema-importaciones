import { invoke } from '@tauri-apps/api/core'
import { useRef, useState } from 'react'
import type { Comprobante, Material } from '@/data/mock'
import { isTauriRuntime } from '@/db'
import {
  ControlImpresion,
  ESTADO_IMPRESION_INICIAL,
  type EstadoImpresion,
} from '@/lib/impresion'
import { cx } from '@/lib/cx'
import commonStyles from '@/styles/common.module.css'
import { Button } from '@/components/common/ui'

export interface ImpresionApi {
  estado: EstadoImpresion
  imprimiendo: boolean
  imprimir: (
    comprobante: Comprobante,
    materiales: Material[],
    opciones?: { copia?: boolean },
  ) => Promise<EstadoImpresion>
  reintentar: () => Promise<EstadoImpresion>
  limpiar: () => void
}

/** Tauri command bridge for the thermal printer, with observable print state. */
export function useImpresion(): ImpresionApi {
  const [estado, setEstado] = useState<EstadoImpresion>(ESTADO_IMPRESION_INICIAL)
  const controlRef = useRef<ControlImpresion | null>(null)
  if (controlRef.current === null) {
    controlRef.current = new ControlImpresion(
      {
        esTauri: () => isTauriRuntime(),
        invoke: (comando, args) => invoke(comando, args),
      },
      setEstado,
    )
  }
  const control = controlRef.current
  return {
    estado,
    imprimiendo: estado.fase === 'imprimiendo',
    imprimir: (comprobante, materiales, opciones) =>
      control.imprimir(comprobante, materiales, opciones),
    reintentar: () => control.reintentar(),
    limpiar: () => control.limpiar(),
  }
}

/** Visible notice for the current print attempt (printing, success, failure or browser notice). */
export function AvisoImpresion({
  estado,
  onReintentar,
  onGuardarPdf,
}: {
  estado: EstadoImpresion
  onReintentar: () => void
  onGuardarPdf: () => void
}) {
  if (estado.fase === 'inactivo') return null
  if (estado.fase === 'imprimiendo') {
    return (
      <div className={cx(commonStyles.card, commonStyles.bloque)} role="status" aria-live="polite">
        <p>Imprimiendo el ticket…</p>
      </div>
    )
  }
  if (estado.fase === 'impreso') {
    const mensaje =
      estado.mensaje ??
      (estado.copia ? 'Copia enviada a la impresora.' : 'Ticket enviado a la impresora.')
    return (
      <div className={cx(commonStyles.card, commonStyles.bloque)} role="status" aria-live="polite">
        <p>{mensaje}</p>
      </div>
    )
  }
  if (estado.fase === 'no-disponible') {
    return (
      <div className={cx(commonStyles.card, commonStyles.bloque)} role="status" aria-live="polite">
        <p>{estado.mensaje}</p>
      </div>
    )
  }
  return (
    <div className={cx(commonStyles.card, commonStyles.bloque)} role="alert">
      <p>
        <strong>No se pudo imprimir el ticket.</strong>
      </p>
      {estado.mensaje && <p className={cx(commonStyles.ayuda)}>{estado.mensaje}</p>}
      <div className={cx(commonStyles.acciones)} style={{ marginTop: 12 }}>
        <Button size="sm" onClick={onReintentar}>
          Reintentar
        </Button>
        <Button size="sm" onClick={onGuardarPdf}>
          Guardar PDF
        </Button>
      </div>
    </div>
  )
}
