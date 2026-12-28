import styles from './CompraScreen.module.css'
import uiStyles from '@/components/common/ui.module.css'
import commonStyles from '@/styles/common.module.css'
import { cx } from '@/lib/cx'
import { Fragment, useEffect, useState } from 'react'
import { useStore } from '@/context/store'
import {
  cantidadDeItemDraft,
  draftConProveedor,
  itemsConCantidad,
  problemasDraft,
  totalDraft,
  type CompraDraft,
  type DraftItem,
} from '@/lib/draft'
import {
  materialPorId,
  netoDePesada,
  nuevoId,
  precioEfectivo,
  saldoAnticipo,
  totalCentavos,
} from '@sistema/shared'
import { cantidadConUnidad, fechaLarga, horaCorta, monto } from '@sistema/shared'
import { Button, Icon, IntInput, Modal, PriceInput, useReloj } from '@/components/common/ui'

interface Props {
  draft: CompraDraft
  onDraft: (draft: CompraDraft) => void
  onVistaPrevia: () => void
  /** Verdadero dentro de CrisMetal: proveedor fijo Tipitapa, sin selector. */
  sucursal?: boolean
  accionInicial?: { tipo: string; nonce: number } | null
  onAccionConsumida?: () => void
}

export function CompraScreen({
  draft,
  onDraft,
  onVistaPrevia,
  sucursal = false,
  accionInicial,
  onAccionConsumida,
}: Props) {
  const store = useStore()
  const { materiales, proveedores, precios } = store.state
  const ahora = useReloj()

  const proveedor = proveedores.find((p) => p.id === draft.proveedorId) ?? proveedores[0]
  const proveedoresCliente = proveedores.filter((p) => !p.esSucursal)

  const [selectorAbierto, setSelectorAbierto] = useState(false)
  const [busquedaProveedor, setBusquedaProveedor] = useState('')
  const [nuevoAbierto, setNuevoAbierto] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState('')

  useEffect(() => {
    if (!accionInicial || accionInicial.tipo !== 'nuevo-proveedor' || sucursal) return
    setNuevoAbierto(true)
    onAccionConsumida?.()
  }, [accionInicial, sucursal, onAccionConsumida])

  const problemas = problemasDraft(draft, materiales)
  const soloFaltaPesada =
    problemas.length === 1 && problemas[0] === 'Todavía no hay ninguna pesada cargada.'
  const total = totalDraft(draft)
  const conCantidad = itemsConCantidad(draft)
  const totalPesadas = draft.items.reduce(
    (acc, it) => acc + it.pesadas.filter((p) => p.peso > 0).length,
    0,
  )
  const tienePreciosPropios = precios.some((p) => p.clienteId === proveedor.id)

  const saldoCliente = saldoAnticipo(store.state.anticipos, draft.proveedorId)
  const anticipoAplicado = Math.max(
    0,
    Math.min(draft.anticipoAplicadoCentavos, total, saldoCliente),
  )

  const proveedoresFiltrados = proveedoresCliente.filter((p) =>
    p.nombre.toLowerCase().includes(busquedaProveedor.trim().toLowerCase()),
  )

  function itemDe(materialId: string): DraftItem {
    const existente = draft.items.find((i) => i.materialId === materialId)
    if (existente) return existente
    const precio = precioEfectivo(precios, draft.proveedorId, materialId)
    return {
      materialId,
      precioCentavos: precio ?? 0,
      precioListaCentavos: precio,
      pesadas: [],
    }
  }

  function actualizarItem(materialId: string, fn: (item: DraftItem) => DraftItem) {
    const existe = draft.items.some((it) => it.materialId === materialId)
    if (!existe) {
      onDraft({ ...draft, items: [...draft.items, fn(itemDe(materialId))] })
      return
    }
    onDraft({
      ...draft,
      items: draft.items.map((it) => (it.materialId === materialId ? fn(it) : it)),
    })
  }

  function alternar(materialId: string) {
    if (draft.abierto === materialId) {
      onDraft({ ...draft, abierto: null })
      return
    }
    const existente = draft.items.find((i) => i.materialId === materialId)
    let items = draft.items
    if (!existente) {
      items = [
        ...draft.items,
        { ...itemDe(materialId), pesadas: [{ id: nuevoId(), peso: 0, tara: 0 }] },
      ]
    } else if (existente.pesadas.length === 0) {
      // Peso y tara arrancan vacíos: la tara la escribe la persona.
      items = draft.items.map((it) =>
        it.materialId === materialId
          ? { ...it, pesadas: [{ id: nuevoId(), peso: 0, tara: 0 }] }
          : it,
      )
    }
    onDraft({ ...draft, items, abierto: materialId })
  }

  function agregarPesada(materialId: string) {
    // Cada pesada nueva arranca sin tara: no siempre es la misma.
    const pesada = { id: nuevoId(), peso: 0, tara: 0 }
    actualizarItem(materialId, (it) => ({ ...it, pesadas: [...it.pesadas, pesada] }))
  }

  function quitarPesada(materialId: string, pesadaId: string) {
    actualizarItem(materialId, (it) => ({
      ...it,
      pesadas: it.pesadas.filter((p) => p.id !== pesadaId),
    }))
  }

  function cambiarPesada(materialId: string, pesadaId: string, cambios: { peso?: number; tara?: number }) {
    actualizarItem(materialId, (it) => ({
      ...it,
      pesadas: it.pesadas.map((p) => (p.id === pesadaId ? { ...p, ...cambios } : p)),
    }))
  }

  function cambiarProveedor(proveedorId: string) {
    onDraft(draftConProveedor(draft, proveedorId, precios))
    setSelectorAbierto(false)
    setBusquedaProveedor('')
  }

  function crearProveedorRapido() {
    const nombre = nombreNuevo.trim()
    if (nombre === '') return
    const conPrecio = conCantidad.filter((it) => it.precioCentavos > 0)
    const nuevo = store.crearProveedor(nombre)
    if (conPrecio.length > 0) {
      store.guardarPrecios(
        nuevo.id,
        conPrecio.map((it) => ({ materialId: it.materialId, precioCentavos: it.precioCentavos })),
      )
    }
    const propios = new Map(conPrecio.map((it) => [it.materialId, it.precioCentavos]))
    onDraft({
      ...draft,
      proveedorId: nuevo.id,
      anticipoAplicadoCentavos: 0,
      items: draft.items.map((it) => {
        const precio =
          propios.get(it.materialId) ?? precioEfectivo(precios, nuevo.id, it.materialId) ?? 0
        return { ...it, precioCentavos: precio, precioListaCentavos: precio }
      }),
    })
    setNuevoAbierto(false)
    setNombreNuevo('')
    store.notify(`Proveedor «${nombre}» creado con los precios de esta factura.`)
  }

  return (
    <>
      <header className={cx(commonStyles.pageHead)}>
        <div>
          <h1>Nueva compra</h1>
          <p className={cx(commonStyles.sub)}>Elegí el proveedor, cargá las pesadas y revisá el total.</p>
        </div>
        <div className={cx(commonStyles.headMeta)}>
          <span className={cx(commonStyles.etiquetaBorrador)}>Borrador — el número se asigna al emitir</span>
          <span className={cx(commonStyles.reloj)}>
            {fechaLarga(ahora.toISOString())} · {horaCorta(ahora.toISOString())}
          </span>
        </div>
      </header>

      {draft.corrigeA !== undefined && (
        <div className={cx(styles.cintaCorreccion)} role="status">
          <Icon name="facturas" size={20} />
          Corrigiendo la factura {String(draft.corrigeA).padStart(5, '0')} — se emite como
          factura nueva al guardar.
        </div>
      )}

      <section className={cx(commonStyles.card, styles.proveedorCard)}>
        {sucursal ? (
          <div className={cx(styles.proveedorTexto)}>
            <span className={cx(commonStyles.etiqueta)}>Proveedor</span>
            <span className={cx(styles.selectorProveedor, styles.selectorFijo)}>Tipitapa</span>
            <span className={cx(commonStyles.ayuda)}>Sucursal CrisMetal — precios propios de la sucursal</span>
          </div>
        ) : (
          <>
            <div className={cx(styles.proveedorTexto)}>
              <span className={cx(commonStyles.etiqueta)}>Proveedor</span>
              <button
                className={cx(styles.selectorProveedor)}
                onClick={() => setSelectorAbierto(true)}
                aria-haspopup="dialog"
              >
                <span>{proveedor.nombre}</span>
                <Icon name="chevronAbajo" />
              </button>
              <span className={cx(commonStyles.ayuda)}>
                {proveedor.esGeneral || !tienePreciosPropios
                  ? 'Precios generales'
                  : 'Precios propios del proveedor'}
              </span>
            </div>
            <Button onClick={() => setNuevoAbierto(true)}>
              <Icon name="mas" size={20} /> Nuevo proveedor
            </Button>
          </>
        )}
      </section>

      {!sucursal && saldoCliente > 0 && (
        <section className={cx(commonStyles.card, styles.anticipoStrip)} aria-label="Anticipo del proveedor">
          <div className={cx(styles.anticipoInfo)}>
            <span className={cx(commonStyles.etiqueta)}>Anticipo de {proveedor.nombre}</span>
            <strong className={cx(styles.anticipoMonto)}>{monto(saldoCliente)}</strong>
            <span className={cx(commonStyles.ayuda)}>pendiente de material</span>
          </div>
          <div className={cx(styles.anticipoCampo)}>
            <span className={cx(styles.campoEtiqueta)}>Pagar con anticipo (C$)</span>
            <div className={cx(styles.anticipoCampoFila)}>
              <PriceInput
                value={draft.anticipoAplicadoCentavos}
                label="Monto del anticipo que se aplica a esta factura"
                onCommit={(centavos) => onDraft({ ...draft, anticipoAplicadoCentavos: centavos })}
              />
              <Button
                size="sm"
                onClick={() =>
                  onDraft({
                    ...draft,
                    anticipoAplicadoCentavos: Math.min(total, saldoCliente),
                  })
                }
              >
                Usar todo
              </Button>
            </div>
          </div>
          <div className={cx(styles.anticipoResumen)}>
            <span>
              Aplicado: <strong>{monto(anticipoAplicado)}</strong>
            </span>
            <span>
              En efectivo: <strong>{monto(Math.max(0, total - anticipoAplicado))}</strong>
            </span>
            <span className={cx(commonStyles.ayuda)}>
              Queda de anticipo: {monto(saldoCliente - anticipoAplicado)}
            </span>
          </div>
        </section>
      )}

      <section className={cx(commonStyles.card, styles.tablaCard)} aria-label="Materiales de la compra">
        <table className={cx(styles.tablaMateriales)}>
          <thead>
            <tr>
              <th className={cx(styles.colNum)} scope="col">
                #
              </th>
              <th scope="col">Material</th>
              <th className={cx(styles.colCant)} scope="col">
                Libras
              </th>
              <th className={cx(styles.colTot)} scope="col">
                Total
              </th>
              <th className={cx(styles.colAcc)} scope="col">
                <span className='sr-only'>Pesadas</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {materiales.map((m, idx) => {
              const item = itemDe(m.id)
              const abierto = draft.abierto === m.id
              const cantidad = cantidadDeItemDraft(item)
              const subtotal = totalCentavos(cantidad, item.precioCentavos)
              const precioCambiado =
                cantidad > 0 && item.precioCentavos > 0 && item.precioCentavos !== item.precioListaCentavos

              return (
                <Fragment key={m.id}>
                  <tr
                    className={cx(styles.filaMat, abierto && styles.abierta, cantidad > 0 && styles.conCantidad)}
                    onClick={() => alternar(m.id)}
                  >
                    <td className={cx(styles.colNum)}>{idx + 1}</td>
                    <td>
                      <span className={cx(styles.nombreMat)}>{m.nombre}</span>
                      <span className={cx(styles.lineaPrecio)} onClick={(e) => e.stopPropagation()}>
                        <span className={cx(styles.prefijo)}>C$</span>
                        <PriceInput
                          value={item.precioCentavos}
                          label={`Precio por libra de ${m.nombre}`}
                          onCommit={(centavos) =>
                            actualizarItem(m.id, (it) => ({ ...it, precioCentavos: centavos }))
                          }
                        />
                        <span className={cx(styles.sufijo)}>/ {m.unidad}</span>
                        {precioCambiado && (
                          <span className={cx(styles.marcaCambio)}>precio cambiado en esta factura</span>
                        )}
                      </span>
                    </td>
                    <td className={cx(styles.colCant)}>
                      {cantidad > 0 ? (
                        cantidadConUnidad(cantidad, m.unidad)
                      ) : (
                        <span className={cx(commonStyles.vacio)}>—</span>
                      )}
                    </td>
                    <td className={cx(styles.colTot)}>
                      {cantidad > 0 ? monto(subtotal) : <span className={cx(commonStyles.vacio)}>—</span>}
                    </td>
                    <td className={cx(styles.colAcc)}>
                      <button
                        className={cx(uiStyles.iconBtn)}
                        aria-expanded={abierto}
                        aria-label={
                          abierto
                            ? `Cerrar pesadas de ${m.nombre}`
                            : `Cargar pesadas de ${m.nombre}`
                        }
                        onClick={(e) => {
                          e.stopPropagation()
                          alternar(m.id)
                        }}
                      >
                        <span className={cx(styles.chevron)}>
                          <Icon name={abierto ? 'chevronAbajo' : 'chevron'} />
                        </span>
                      </button>
                    </td>
                  </tr>
                  {abierto && (
                    <tr className={cx(styles.filaPesadas)}>
                      <td colSpan={5}>
                        <div className={cx(styles.editorPesadas)}>
                          <div className={cx(styles.editorHead)}>
                            <strong>Pesadas de {m.nombre}</strong>
                            <span>peso − tara = neto</span>
                          </div>
                          {item.pesadas.length === 0 ? (
                            <p className={cx(commonStyles.ayuda)}>Sin pesadas. Agregá una para empezar.</p>
                          ) : (
                            <table className={cx(styles.tablaPesadas)}>
                              <thead>
                                <tr>
                                  <th>#</th>
                                  <th>Peso ({m.unidad})</th>
                                  <th>Tara ({m.unidad})</th>
                                  <th>Neto</th>
                                  <th>
                                    <span className='sr-only'>Quitar</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {item.pesadas.map((p, i) => {
                                  const neto = netoDePesada(p)
                                  const revisarTara = p.tara > p.peso
                                  return (
                                    <tr key={p.id}>
                                      <td>{i + 1}</td>
                                      <td>
                                        <IntInput
                                          value={p.peso}
                                          label={`Peso de la pesada ${i + 1} de ${m.nombre}`}
                                          onChange={(v) => cambiarPesada(m.id, p.id, { peso: v })}
                                        />
                                      </td>
                                      <td>
                                        <IntInput
                                          value={p.tara}
                                          label={`Tara de la pesada ${i + 1} de ${m.nombre}`}
                                          onChange={(v) => cambiarPesada(m.id, p.id, { tara: v })}
                                        />
                                      </td>
                                      <td className={cx(styles.neto, revisarTara && styles.netoError)}>
                                        {revisarTara
                                          ? 'Revisar tara'
                                          : `= ${cantidadConUnidad(neto, m.unidad)}`}
                                      </td>
                                      <td>
                                        <button
                                          className={cx(uiStyles.iconBtn)}
                                          aria-label={`Quitar pesada ${i + 1} de ${m.nombre}`}
                                          onClick={() => quitarPesada(m.id, p.id)}
                                        >
                                          <Icon name="equis" size={18} />
                                        </button>
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          )}
                          <div className={cx(styles.editorPie)}>
                            <Button size="sm" onClick={() => agregarPesada(m.id)}>
                              <Icon name="mas" size={18} /> Agregar pesada
                            </Button>
                            <span className={cx(styles.suma)}>
                              Suma: <strong>{cantidadConUnidad(cantidad, m.unidad)}</strong>
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </section>

      <footer className={cx(styles.barraTotal)}>
        <div className={cx(styles.barraInfo)}>
          <span>
            {conCantidad.length} {conCantidad.length === 1 ? 'material' : 'materiales'} ·{' '}
            {totalPesadas} {totalPesadas === 1 ? 'pesada' : 'pesadas'}
          </span>
          <span className={cx(styles.guardado)}>Borrador guardado</span>
        </div>
        <div className={cx(styles.barraCifra)}>
          {anticipoAplicado > 0 ? (
            <>
              <span>
                Total {monto(total)} − anticipo {monto(anticipoAplicado)}
              </span>
              <strong>{monto(Math.max(0, total - anticipoAplicado))}</strong>
            </>
          ) : (
            <>
              <span>Total a pagar</span>
              <strong>{monto(total)}</strong>
            </>
          )}
        </div>
        <div className={cx(styles.barraAccion)}>
          {problemas.length > 0 && !soloFaltaPesada && (
            <span className={cx(styles.problema)}>{problemas[0]}</span>
          )}
          <Button
            variant="primario"
            size="lg"
            disabled={problemas.length > 0 && !soloFaltaPesada}
            onClick={onVistaPrevia}
          >
            Vista previa →
          </Button>
        </div>
      </footer>

      {selectorAbierto && (
        <Modal
          title="Elegir proveedor"
          onClose={() => {
            setSelectorAbierto(false)
            setBusquedaProveedor('')
          }}
          ancho
        >
          <input
            className={cx(uiStyles.campo)}
            autoFocus
            placeholder="Buscar proveedor…"
            aria-label="Buscar proveedor"
            value={busquedaProveedor}
            onChange={(e) => setBusquedaProveedor(e.target.value)}
          />
          <ul className={cx(styles.listaOpciones)}>
            {proveedoresFiltrados.map((p) => (
              <li key={p.id}>
                <button
                  className={cx(styles.opcionProveedor, p.id === draft.proveedorId && styles.elegida)}
                  onClick={() => cambiarProveedor(p.id)}
                >
                  <strong>{p.nombre}</strong>
                  <span>
                    {p.esGeneral
                      ? 'Precios generales'
                      : precios.some((x) => x.clienteId === p.id)
                        ? 'Precios propios'
                        : 'Usa los precios generales'}
                    {saldoAnticipo(store.state.anticipos, p.id) > 0
                      ? ` · Anticipo ${monto(saldoAnticipo(store.state.anticipos, p.id))}`
                      : ''}
                  </span>
                </button>
              </li>
            ))}
            {proveedoresFiltrados.length === 0 && (
              <li className={cx(commonStyles.ayuda)}>Ningún proveedor coincide con la búsqueda.</li>
            )}
          </ul>
        </Modal>
      )}

      {nuevoAbierto && (
        <Modal
          title="Nuevo proveedor"
          onClose={() => {
            setNuevoAbierto(false)
            setNombreNuevo('')
          }}
          footer={
            <>
              <Button
                onClick={() => {
                  setNuevoAbierto(false)
                  setNombreNuevo('')
                }}
              >
                Cancelar
              </Button>
              <Button
                variant="primario"
                disabled={nombreNuevo.trim() === ''}
                onClick={crearProveedorRapido}
              >
                Crear proveedor
              </Button>
            </>
          }
        >
          <div className={cx(uiStyles.formFila)}>
            <label htmlFor="nuevo-proveedor-nombre">Nombre del proveedor</label>
            <input
              id="nuevo-proveedor-nombre"
              className={cx(uiStyles.campo)}
              autoFocus
              value={nombreNuevo}
              placeholder="Ej.: Rosa Pérez"
              onChange={(e) => setNombreNuevo(e.target.value)}
            />
          </div>
          {conCantidad.length > 0 ? (
            <div>
              <p className={cx(commonStyles.ayuda)}>Se guardarán como precios de este proveedor:</p>
              <table className={cx(commonStyles.tablaGenerica)}>
                <tbody>
                  {conCantidad.map((it) => (
                    <tr key={it.materialId}>
                      <td>{materialPorId(materiales, it.materialId)?.nombre}</td>
                      <td className={cx(commonStyles.der)}>{monto(it.precioCentavos)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={cx(commonStyles.ayuda)}>
              Sin pesadas cargadas: el proveedor usará los precios generales hasta que le
              cambies un precio.
            </p>
          )}
        </Modal>
      )}
    </>
  )
}
