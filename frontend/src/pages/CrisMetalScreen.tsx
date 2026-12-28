import styles from './CrisMetalScreen.module.css'
import uiStyles from '@/components/common/ui.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { useEffect, useState } from 'react'
import type { ComprobanteCompra } from '@/data/mock'
import {
  SUCURSAL_ID,
  materialPorId,
  movimientosAnticipoDe,
  movimientosDeMaterial,
  saldoAnticipo,
  stockDeMaterial,
} from '@sistema/shared'
import { entero, fechaHora, limpiarTextoPrecio, monto, parsearPrecio } from '@sistema/shared'
import { hayPesadas, type CompraDraft } from '@/lib/draft'
import {
  cargarPestanas,
  clavePestanas,
  guardarPestanas,
  nuevaPestana,
  type Pestana,
} from '@/lib/tabs'
import { useStore } from '@/context/store'
import { ComprasScreen } from '@/pages/ComprasScreen'
import { FacturasScreen } from '@/pages/FacturasScreen'
import { Button, Icon, Modal } from '@/components/common/ui'

type SubTab = 'compra' | 'facturas' | 'inventario'

/** Sucursal CrisMetal (Tipitapa): sub-acopio con su propia cuenta y su inventario. */
export function CrisMetalScreen() {
  const store = useStore()
  const { materiales, precios, comprobantes, anticipos } = store.state
  const [subTab, setSubTab] = useState<SubTab>('compra')
  const [buscarFactura, setBuscarFactura] = useState<string | undefined>(undefined)

  const [estadoPestanas, setEstadoPestanas] = useState<{
    pestanas: Pestana[]
    activaId: string
  }>(() => {
    const guardadas = cargarPestanas(materiales, precios, clavePestanas(true))
    if (guardadas) return guardadas
    const primera = nuevaPestana(materiales, precios, undefined, true)
    return { pestanas: [primera], activaId: primera.id }
  })
  const { pestanas, activaId } = estadoPestanas

  useEffect(() => {
    guardarPestanas(pestanas, activaId, clavePestanas(true))
  }, [pestanas, activaId])

  const [modalAnticipo, setModalAnticipo] = useState(false)
  const [textoAnticipo, setTextoAnticipo] = useState('')
  const [notaAnticipo, setNotaAnticipo] = useState('')

  const saldo = saldoAnticipo(anticipos, SUCURSAL_ID)
  const movimientosCuenta = movimientosAnticipoDe(anticipos, SUCURSAL_ID).slice(0, 8)
  const comprasSucursal = comprobantes.filter(
    (c): c is ComprobanteCompra => c.tipo === 'compra' && c.origen === 'sucursal',
  )
  const totalComprado = comprasSucursal
    .filter((c) => c.estado === 'vigente')
    .reduce((acc, c) => acc + c.totalCentavos, 0)
  const totalEntregado = anticipos
    .filter((a) => a.clienteId === SUCURSAL_ID && a.tipo === 'entrega')
    .reduce((acc, a) => acc + a.montoCentavos, 0)
  const montoAnticipo = parsearPrecio(textoAnticipo)
  const puedeAnticipo = montoAnticipo > 0

  function abrirAnticipo() {
    setTextoAnticipo('')
    setNotaAnticipo('')
    setModalAnticipo(true)
  }

  function confirmarAnticipo() {
    if (montoAnticipo <= 0) return
    store.entregarAnticipo(SUCURSAL_ID, montoAnticipo, notaAnticipo)
    store.notify(
      `Anticipo de ${monto(montoAnticipo)} entregado a la sucursal. Saldo: ${monto(saldo + montoAnticipo)}.`,
    )
    setModalAnticipo(false)
  }

  function activarPestana(id: string) {
    setEstadoPestanas((prev) => ({ ...prev, activaId: id }))
  }

  function agregarPestana() {
    const nueva = nuevaPestana(materiales, precios, undefined, true)
    setEstadoPestanas({ pestanas: [...pestanas, nueva], activaId: nueva.id })
  }

  function cerrarPestana(id: string) {
    const resto = pestanas.filter((p) => p.id !== id)
    if (resto.length === 0) {
      const nueva = nuevaPestana(materiales, precios, undefined, true)
      setEstadoPestanas({ pestanas: [nueva], activaId: nueva.id })
      return
    }
    const siguiente = activaId === id ? resto[resto.length - 1].id : activaId
    setEstadoPestanas({ pestanas: resto, activaId: siguiente })
  }

  function actualizarPestana(id: string, cambios: Partial<Pestana>) {
    setEstadoPestanas((prev) => ({
      ...prev,
      pestanas: prev.pestanas.map((p) => (p.id === id ? { ...p, ...cambios } : p)),
    }))
  }

  function corregirDesdeFactura(draft: CompraDraft) {
    const vacia = pestanas.find((p) => !p.emitida && !p.enVistaPrevia && !hayPesadas(p.draft))
    if (vacia) {
      setEstadoPestanas({
        pestanas: pestanas.map((p) =>
          p.id === vacia.id ? { ...p, draft, enVistaPrevia: false, emitida: null } : p,
        ),
        activaId: vacia.id,
      })
    } else {
      const nueva = nuevaPestana(materiales, precios, draft, true)
      setEstadoPestanas({ pestanas: [...pestanas, nueva], activaId: nueva.id })
    }
    setBuscarFactura(undefined)
    setSubTab('compra')
  }

  function abrirSubTab(tab: SubTab) {
    setBuscarFactura(undefined)
    setSubTab(tab)
  }

  return (
    <>
      <header className={cx(commonStyles.pageHead)}>
        <div>
          <span className={cx(commonStyles.etiqueta)}>Sucursal de la empresa</span>
          <h1>CrisMetal · Tipitapa</h1>
          <p className={cx(commonStyles.sub)}>
            Sub-acopio: todos los días le lleva a la empresa principal el material que compró. Su
            proveedor es Tipitapa y no se mezcla con los clientes.
          </p>
        </div>
      </header>

      <section className={cx(commonStyles.card, styles.cuentaSucursal)} aria-label="Cuenta de la sucursal">
        <div className={cx(styles.cuentaDato)}>
          <span className={cx(commonStyles.etiqueta)}>Anticipos entregados</span>
          <strong>{monto(totalEntregado)}</strong>
        </div>
        <div className={cx(styles.cuentaDato)}>
          <span className={cx(commonStyles.etiqueta)}>Comprado por la sucursal</span>
          <strong>{monto(totalComprado)}</strong>
        </div>
        <div className={cx(styles.cuentaDato, styles.cuentaSaldo)}>
          <span className={cx(commonStyles.etiqueta)}>
            {saldo < 0 ? 'A favor de la sucursal' : saldo > 0 ? 'Pendiente de material' : 'Saldo'}
          </span>
          <strong className={saldo < 0 ? commonStyles.montoPositivo : saldo > 0 ? commonStyles.montoNegativo : ''}>
            {monto(Math.abs(saldo))}
          </strong>
          <span className={cx(commonStyles.ayuda)}>
            {saldo < 0
              ? 'la empresa le debe a la sucursal'
              : saldo > 0
                ? 'dinero entregado sin material'
                : 'al día'}
          </span>
        </div>
        <Button variant="primario" onClick={abrirAnticipo}>
          <Icon name="mas" size={20} /> Dar anticipo
        </Button>
      </section>

      {movimientosCuenta.length > 0 && (
        <details className={cx(styles.cuentaMovimientos)}>
          <summary>Ver movimientos de la cuenta de la sucursal</summary>
          <table className={cx(commonStyles.tablaGenerica)}>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Movimiento</th>
                <th className={cx(commonStyles.der)}>Monto</th>
              </tr>
            </thead>
            <tbody>
              {movimientosCuenta.map((mv) => (
                <tr key={mv.id}>
                  <td>{fechaHora(mv.fecha)}</td>
                  <td>
                    {mv.tipo === 'entrega'
                      ? 'Anticipo entregado'
                      : mv.tipo === 'reverso'
                        ? `Devuelto por anulación de la compra T-${String(mv.facturaNumero ?? '').padStart(5, '0')}`
                        : `Aplicado por la compra T-${String(mv.facturaNumero ?? '').padStart(5, '0')}`}
                    {mv.nota ? ` · ${mv.nota}` : ''}
                  </td>
                  <td className={cx(commonStyles.der, mv.tipo !== 'aplicacion' && commonStyles.montoPositivo)}>
                    {mv.tipo === 'aplicacion' ? '−' : '+'}
                    {monto(mv.montoCentavos)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      <div className={cx(styles.subtabs)} role="tablist" aria-label="Secciones de CrisMetal">
        <button
          role="tab"
          aria-selected={subTab === 'compra'}
          className={cx(subTab === 'compra' && styles.activo)}
          onClick={() => abrirSubTab('compra')}
        >
          Compra
        </button>
        <button
          role="tab"
          aria-selected={subTab === 'facturas'}
          className={cx(subTab === 'facturas' && styles.activo)}
          onClick={() => abrirSubTab('facturas')}
        >
          Facturas
        </button>
        <button
          role="tab"
          aria-selected={subTab === 'inventario'}
          className={cx(subTab === 'inventario' && styles.activo)}
          onClick={() => abrirSubTab('inventario')}
        >
          Inventario
        </button>
      </div>

      {subTab === 'compra' && (
        <ComprasScreen
          sucursal
          pestanas={pestanas}
          activaId={activaId}
          onActivar={activarPestana}
          onNueva={agregarPestana}
          onCerrar={cerrarPestana}
          onPestana={actualizarPestana}
          onVerFactura={(doc) => {
            setBuscarFactura(String(doc.numero))
            setSubTab('facturas')
          }}
        />
      )}

      {subTab === 'facturas' && (
        <FacturasScreen soloSucursal buscarInicial={buscarFactura} onCorregir={corregirDesdeFactura} />
      )}

      {subTab === 'inventario' && <InventarioSucursal compras={comprasSucursal} />}

      {modalAnticipo && (
        <Modal
          title="Dar anticipo a la sucursal"
          onClose={() => setModalAnticipo(false)}
          footer={
            <>
              <Button onClick={() => setModalAnticipo(false)}>Cancelar</Button>
              <Button variant="primario" disabled={!puedeAnticipo} onClick={confirmarAnticipo}>
                Dar anticipo
              </Button>
            </>
          }
        >
          <p>
            Se le entrega dinero a Tipitapa (CrisMetal) para que compre material. Cuando traiga el
            material, se carga en la pestaña Compra y se descuenta de esta cuenta.
          </p>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="anticipo-sucursal">Monto (C$)</label>
            <input
              id="anticipo-sucursal"
              className={cx(uiStyles.campo)}
              autoFocus
              inputMode="decimal"
              placeholder="0.00"
              value={textoAnticipo}
              onChange={(e) => setTextoAnticipo(limpiarTextoPrecio(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && puedeAnticipo) confirmarAnticipo()
              }}
            />
          </div>
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="anticipo-sucursal-nota">Nota (opcional)</label>
            <input
              id="anticipo-sucursal-nota"
              className={cx(uiStyles.campo)}
              placeholder="Ej.: anticipo del día"
              value={notaAnticipo}
              onChange={(e) => setNotaAnticipo(e.target.value)}
            />
          </div>
          <p className={cx(commonStyles.ayuda)}>
            Saldo actual de la sucursal:{' '}
            <strong>
              {saldo < 0 ? `a favor ${monto(Math.abs(saldo))}` : monto(saldo)}
            </strong>
          </p>
        </Modal>
      )}
    </>
  )
}

/** Inventario de control de la sucursal: solo lo que compró CrisMetal. */
function InventarioSucursal({ compras }: { compras: ComprobanteCompra[] }) {
  const store = useStore()
  const { materiales } = store.state
  const [materialId, setMaterialId] = useState<string | null>(null)
  const material = materialId ? materialPorId(materiales, materialId) : undefined

  if (material && materialId) {
    const movimientos = movimientosDeMaterial(compras, materialId, material.unidad)
    const stock = stockDeMaterial(compras, materialId, material.unidad)
    return (
      <>
        <div style={{ marginBottom: 14 }}>
          <Button variant="fantasma" onClick={() => setMaterialId(null)}>
            <Icon name="atras" size={20} /> Todos los materiales
          </Button>
        </div>
        <section className={cx(commonStyles.card, commonStyles.estadoCabecera)}>
          <div>
            <span className={cx(commonStyles.etiqueta)}>Comprado por la sucursal</span>
            <h2>{material.nombre}</h2>
          </div>
          <div className={cx(commonStyles.stockGrande)}>
            <strong>
              {entero(stock)} {material.unidad}
            </strong>
            <span>acumulado de CrisMetal</span>
          </div>
        </section>
        <ul className={cx(commonStyles.estadoLista)}>
          {movimientos.length === 0 && (
            <li className={cx(commonStyles.estadoFila)}>
              <span className={cx(commonStyles.ayuda)}>La sucursal todavía no compró este material.</span>
            </li>
          )}
          {movimientos.map((mv) => (
            <li key={mv.id} className={cx(commonStyles.estadoFila)}>
              <div className={cx(commonStyles.estadoIzq)}>
                <strong>
                  {mv.referencia} · compra a {mv.contraparte}
                </strong>
                <span>{fechaHora(mv.fecha)}</span>
              </div>
              <div className={cx(commonStyles.estadoDer)}>
                <strong className={mv.gramos > 0 ? commonStyles.montoPositivo : commonStyles.montoNegativo}>
                  {mv.gramos > 0 ? '+' : '−'}
                  {entero(Math.abs(mv.cantidad))} {mv.unidad}
                </strong>
                <span>
                  Acumulado {entero(mv.saldo)} {mv.unidad}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <section className={cx(commonStyles.card, commonStyles.tablaScroll)}>
      <table className={cx(commonStyles.tablaGenerica)}>
        <thead>
          <tr>
            <th>Material</th>
            <th className={cx(commonStyles.der)}>Comprado por la sucursal</th>
            <th className={cx(commonStyles.der)}>Movimientos</th>
            <th className={cx(commonStyles.der)}>Estado de cuenta</th>
          </tr>
        </thead>
        <tbody>
          {materiales.map((m) => {
            const stock = stockDeMaterial(compras, m.id, m.unidad)
            const movs = movimientosDeMaterial(compras, m.id, m.unidad).length
            return (
              <tr key={m.id} className={cx(commonStyles.filaClick)} onClick={() => setMaterialId(m.id)}>
                <td>{m.nombre}</td>
                <td className={cx(commonStyles.der)}>
                  {stock > 0 ? (
                    <strong>
                      {entero(stock)} {m.unidad}
                    </strong>
                  ) : (
                    <span className={cx(commonStyles.vacio)}>—</span>
                  )}
                </td>
                <td className={cx(commonStyles.der)}>{movs}</td>
                <td className={cx(commonStyles.der)}>
                  <Button size="sm" onClick={() => setMaterialId(m.id)}>
                    Ver estado de cuenta
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
