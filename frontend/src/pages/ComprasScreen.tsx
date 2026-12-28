import styles from './ComprasScreen.module.css'
import { cx } from '@/lib/cx'
import { useState } from 'react'
import type { ComprobanteCompra } from '@/data/mock'
import { SUCURSAL_ID } from '@sistema/shared'
import { crearDraft, hayPesadas } from '@/lib/draft'
import { etiquetaPestana, type Pestana } from '@/lib/tabs'
import { useStore } from '@/context/store'
import { CompraScreen } from '@/pages/CompraScreen'
import { VistaPreviaScreen } from '@/pages/VistaPreviaScreen'
import { Button, Icon, Modal } from '@/components/common/ui'

interface Props {
  pestanas: Pestana[]
  activaId: string
  onActivar: (id: string) => void
  onNueva: () => void
  onCerrar: (id: string) => void
  onPestana: (id: string, cambios: Partial<Pestana>) => void
  onVerFactura: (doc: ComprobanteCompra) => void
  /** Verdadero dentro de CrisMetal (sucursal Tipitapa). */
  sucursal?: boolean
  accionInicial?: { tipo: string; nonce: number } | null
  onAccionConsumida?: () => void
}

/** Varias compras abiertas al mismo tiempo, como pestañas de un navegador. */
export function ComprasScreen({
  pestanas,
  activaId,
  onActivar,
  onNueva,
  onCerrar,
  onPestana,
  onVerFactura,
  sucursal = false,
  accionInicial,
  onAccionConsumida,
}: Props) {
  const store = useStore()
  const { proveedores } = store.state
  const [cerrando, setCerrando] = useState<Pestana | null>(null)

  const activa = pestanas.find((p) => p.id === activaId) ?? pestanas[0]

  function pedirCerrar(pestana: Pestana) {
    const conDatos = !pestana.emitida && hayPesadas(pestana.draft)
    if (conDatos) {
      setCerrando(pestana)
      return
    }
    onCerrar(pestana.id)
  }

  function alEmitir(pestanaId: string, doc: ComprobanteCompra) {
    onPestana(pestanaId, {
      emitida: doc,
      enVistaPrevia: true,
      draft: crearDraft(
        sucursal ? SUCURSAL_ID : 'general',
        store.state.materiales,
        store.state.precios,
      ),
    })
  }

  return (
    <>
      <nav className={cx(styles.pestanas)} aria-label="Compras abiertas">
        {pestanas.map((p) => {
          const etiqueta = etiquetaPestana(p, proveedores)
          const activaEsta = p.id === activa?.id
          return (
            <div key={p.id} className={cx(styles.pestana, activaEsta && styles.activa)}>
              <button
                className={cx(styles.pestanaTitulo)}
                onClick={() => onActivar(p.id)}
                aria-current={activaEsta ? 'page' : undefined}
                title={etiqueta}
              >
                {etiqueta}
              </button>
              <button
                className={cx(styles.pestanaCerrar)}
                aria-label={`Cerrar pestaña de ${etiqueta}`}
                onClick={() => pedirCerrar(p)}
              >
                <Icon name="equis" size={16} />
              </button>
            </div>
          )
        })}
        <button className={cx(styles.pestanaNueva)} onClick={onNueva}>
          <Icon name="mas" size={18} /> Nueva compra
        </button>
      </nav>

      {activa &&
        (activa.enVistaPrevia ? (
          <VistaPreviaScreen
            draft={activa.draft}
            emitida={activa.emitida}
            sucursal={sucursal}
            onVolver={() => onPestana(activa.id, { enVistaPrevia: false })}
            onEmitida={(doc) => alEmitir(activa.id, doc)}
            onCerrarPestana={() => onCerrar(activa.id)}
            onVerFactura={onVerFactura}
          />
        ) : (
          <CompraScreen
            draft={activa.draft}
            sucursal={sucursal}
            onDraft={(draft) => onPestana(activa.id, { draft })}
            onVistaPrevia={() => onPestana(activa.id, { enVistaPrevia: true })}
            accionInicial={accionInicial}
            onAccionConsumida={onAccionConsumida}
          />
        ))}

      {cerrando && (
        <Modal
          title="Cerrar pestaña"
          onClose={() => setCerrando(null)}
          footer={
            <>
              <Button onClick={() => setCerrando(null)}>Cancelar</Button>
              <Button
                variant="peligro"
                onClick={() => {
                  const id = cerrando.id
                  setCerrando(null)
                  onCerrar(id)
                }}
              >
                Cerrar y descartar
              </Button>
            </>
          }
        >
          <p>
            La compra de{' '}
            <strong>{etiquetaPestana(cerrando, proveedores)}</strong> todavía no se emitió. Si
            cerrás la pestaña se descarta lo cargado.
          </p>
        </Modal>
      )}
    </>
  )
}
