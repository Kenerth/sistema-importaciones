import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Button, Modal } from '@/components/common/ui'
import { useStore } from '@/context/store'
import { isTauriRuntime } from '@/db'
import {
  IMPRESION_SOLO_ESCRITORIO,
  mensajeDeError,
  mensajeExitoImpresion,
} from '@/lib/impresion'
import { cx } from '@/lib/cx'
import {
  CAMPOS_IMPRESORA_INICIALES,
  CLAVES_IMPRESORA,
  camposDesdeParametros,
  validarCamposImpresora,
  type CampoImpresora,
  type CamposImpresora,
} from './configuracion'
import styles from './Impresora.module.css'

interface ResultadoPrueba {
  tipo: 'exito' | 'error'
  mensaje: string
}

export function ConfiguracionImpresora({ onClose }: { onClose: () => void }) {
  const store = useStore()
  const [campos, setCampos] = useState<CamposImpresora>(CAMPOS_IMPRESORA_INICIALES)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Partial<Record<CampoImpresora, string>>>({})
  const [probando, setProbando] = useState(false)
  const [resultadoPrueba, setResultadoPrueba] = useState<ResultadoPrueba | null>(null)

  useEffect(() => {
    let activo = true
    const cargar = async () => {
      try {
        const [ip, puerto, ancho, copias, nombre] = await Promise.all([
          store.leerParametro(CLAVES_IMPRESORA.ip),
          store.leerParametro(CLAVES_IMPRESORA.puerto),
          store.leerParametro(CLAVES_IMPRESORA.ancho),
          store.leerParametro(CLAVES_IMPRESORA.copias),
          store.leerParametro(CLAVES_IMPRESORA.nombre),
        ])
        if (!activo) return
        setCampos(camposDesdeParametros({ ip, puerto, ancho, copias, nombre }))
      } finally {
        if (activo) setCargando(false)
      }
    }
    void cargar()
    return () => {
      activo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function actualizarCampo(campo: CampoImpresora, valor: string) {
    setCampos((prev) => ({ ...prev, [campo]: valor }))
    setErrores((prev) => {
      if (!prev[campo]) return prev
      const siguiente = { ...prev }
      delete siguiente[campo]
      return siguiente
    })
  }

  async function guardar() {
    const validacion = validarCamposImpresora(campos)
    if (!validacion.ok) {
      setErrores(validacion.errores)
      return
    }
    setErrores({})
    setGuardando(true)
    try {
      for (const [clave, valor] of Object.entries(validacion.valores)) {
        await store.guardarParametro(clave, valor)
      }
      setCampos({
        ip: validacion.valores.impresora_ip,
        puerto: validacion.valores.impresora_puerto,
        ancho: validacion.valores.impresora_ancho,
        copias: validacion.valores.impresora_copias,
        nombre: validacion.valores.impresora_nombre,
      })
      store.notify('Configuración de impresora guardada.')
    } finally {
      setGuardando(false)
    }
  }

  async function probar() {
    setResultadoPrueba(null)
    if (!isTauriRuntime()) {
      setResultadoPrueba({ tipo: 'error', mensaje: IMPRESION_SOLO_ESCRITORIO })
      return
    }
    setProbando(true)
    try {
      const respuesta = await invoke<unknown>('probar_impresion')
      setResultadoPrueba({ tipo: 'exito', mensaje: mensajeExitoImpresion(respuesta, false) })
    } catch (error) {
      setResultadoPrueba({ tipo: 'error', mensaje: mensajeDeError(error) })
    } finally {
      setProbando(false)
    }
  }

  return (
    <Modal
      title="Impresora"
      onClose={onClose}
      footer={
        <>
          <Button variant="secundario" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="secundario"
            onClick={() => void probar()}
            disabled={probando || cargando}
          >
            {probando ? 'Probando impresión…' : 'Probar impresión'}
          </Button>
          <Button
            variant="primario"
            onClick={() => void guardar()}
            disabled={guardando || cargando}
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
      }
    >
      <div className={styles.formulario}>
        <div className={styles.campoGrupo}>
          <label className={styles.etiqueta} htmlFor="impresora-ip">
            IP de la impresora
          </label>
          <input
            id="impresora-ip"
            className={styles.campo}
            type="text"
            inputMode="decimal"
            value={campos.ip}
            onChange={(evento) => actualizarCampo('ip', evento.target.value)}
            placeholder="192.168.123.100"
            disabled={cargando}
          />
          <span className={styles.ayuda}>
            Dejalo vacío para usar el spooler de Windows.
          </span>
          {errores.ip && (
            <span className={styles.error} role="alert">
              {errores.ip}
            </span>
          )}
        </div>

        <div className={styles.fila}>
          <div className={styles.campoGrupo}>
            <label className={styles.etiqueta} htmlFor="impresora-puerto">
              Puerto
            </label>
            <input
              id="impresora-puerto"
              className={styles.campo}
              type="text"
              inputMode="numeric"
              value={campos.puerto}
              onChange={(evento) => actualizarCampo('puerto', evento.target.value)}
              placeholder="9100"
              disabled={cargando}
            />
            {errores.puerto && (
              <span className={styles.error} role="alert">
                {errores.puerto}
              </span>
            )}
          </div>

          <div className={styles.campoGrupo}>
            <label className={styles.etiqueta} htmlFor="impresora-ancho">
              Ancho de papel
            </label>
            <select
              id="impresora-ancho"
              className={styles.campo}
              value={campos.ancho}
              onChange={(evento) => actualizarCampo('ancho', evento.target.value)}
              disabled={cargando}
            >
              <option value="80">80 mm</option>
              <option value="58">58 mm</option>
            </select>
            {errores.ancho && (
              <span className={styles.error} role="alert">
                {errores.ancho}
              </span>
            )}
          </div>
        </div>

        <div className={styles.fila}>
          <div className={styles.campoGrupo}>
            <label className={styles.etiqueta} htmlFor="impresora-copias">
              Copias
            </label>
            <input
              id="impresora-copias"
              className={styles.campo}
              type="text"
              inputMode="numeric"
              value={campos.copias}
              onChange={(evento) => actualizarCampo('copias', evento.target.value)}
              placeholder="1"
              disabled={cargando}
            />
            {errores.copias && (
              <span className={styles.error} role="alert">
                {errores.copias}
              </span>
            )}
          </div>

          <div className={styles.campoGrupo}>
            <label className={styles.etiqueta} htmlFor="impresora-nombre">
              Nombre en el spooler de Windows (opcional)
            </label>
            <input
              id="impresora-nombre"
              className={styles.campo}
              type="text"
              value={campos.nombre}
              onChange={(evento) => actualizarCampo('nombre', evento.target.value)}
              placeholder="3nStar RPT004"
              disabled={cargando}
            />
          </div>
        </div>

        <span className={styles.ayuda}>
          La prueba usa la configuración guardada en la app.
        </span>

        {resultadoPrueba && (
          <p
            className={cx(
              styles.resultado,
              resultadoPrueba.tipo === 'exito' ? styles.exito : styles.error,
            )}
            role={resultadoPrueba.tipo === 'error' ? 'alert' : 'status'}
          >
            {resultadoPrueba.mensaje}
          </p>
        )}
      </div>
    </Modal>
  )
}
