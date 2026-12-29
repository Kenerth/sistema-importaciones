export interface CamposImpresora {
  ip: string
  puerto: string
  ancho: string
  copias: string
  nombre: string
}

export type CampoImpresora = keyof CamposImpresora

export const CAMPOS_IMPRESORA_INICIALES: CamposImpresora = {
  ip: '',
  puerto: '9100',
  ancho: '80',
  copias: '1',
  nombre: '',
}

export const CLAVES_IMPRESORA = {
  ip: 'impresora_ip',
  puerto: 'impresora_puerto',
  ancho: 'impresora_ancho',
  copias: 'impresora_copias',
  nombre: 'impresora_nombre',
} as const

export interface ParametrosImpresoraLeidos {
  ip: string | null
  puerto: string | null
  ancho: string | null
  copias: string | null
  nombre: string | null
}

function valorConDefecto(valor: string | null | undefined, defecto: string): string {
  if (valor === null || valor === undefined) return defecto
  return valor.trim() === '' ? defecto : valor
}

export function camposDesdeParametros(parametros: ParametrosImpresoraLeidos): CamposImpresora {
  const ancho = valorConDefecto(parametros.ancho, CAMPOS_IMPRESORA_INICIALES.ancho)
  return {
    ip: parametros.ip ?? CAMPOS_IMPRESORA_INICIALES.ip,
    puerto: valorConDefecto(parametros.puerto, CAMPOS_IMPRESORA_INICIALES.puerto),
    ancho: ancho === '58' || ancho === '80' ? ancho : CAMPOS_IMPRESORA_INICIALES.ancho,
    copias: valorConDefecto(parametros.copias, CAMPOS_IMPRESORA_INICIALES.copias),
    nombre: parametros.nombre ?? CAMPOS_IMPRESORA_INICIALES.nombre,
  }
}

export const ERROR_IP_IMPRESORA =
  'La IP de la impresora no es válida. Usá 4 números entre 0 y 255 separados por puntos, sin espacios.'
export const ERROR_PUERTO_IMPRESORA = 'El puerto debe ser un número entero entre 1 y 65535.'
export const ERROR_COPIAS_IMPRESORA = 'Las copias deben ser un número entero entre 1 y 5.'
export const ERROR_ANCHO_IMPRESORA = 'El ancho de papel debe ser 58 u 80 mm.'

export type ResultadoValidacionImpresora =
  | {
      ok: true
      valores: {
        impresora_ip: string
        impresora_puerto: string
        impresora_ancho: string
        impresora_copias: string
        impresora_nombre: string
      }
    }
  | { ok: false; errores: Partial<Record<CampoImpresora, string>> }

function esIpValida(valor: string): boolean {
  if (valor === '') return true
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(valor)) return false
  return valor.split('.').every((octeto) => Number(octeto) <= 255)
}

export function validarCamposImpresora(campos: CamposImpresora): ResultadoValidacionImpresora {
  const errores: Partial<Record<CampoImpresora, string>> = {}

  if (!esIpValida(campos.ip)) {
    errores.ip = ERROR_IP_IMPRESORA
  }

  const puerto = /^\d+$/.test(campos.puerto) ? Number(campos.puerto) : Number.NaN
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
    errores.puerto = ERROR_PUERTO_IMPRESORA
  }

  const copias = /^\d+$/.test(campos.copias) ? Number(campos.copias) : Number.NaN
  if (!Number.isInteger(copias) || copias < 1 || copias > 5) {
    errores.copias = ERROR_COPIAS_IMPRESORA
  }

  if (campos.ancho !== '58' && campos.ancho !== '80') {
    errores.ancho = ERROR_ANCHO_IMPRESORA
  }

  if (Object.keys(errores).length > 0) {
    return { ok: false, errores }
  }

  return {
    ok: true,
    valores: {
      impresora_ip: campos.ip,
      impresora_puerto: String(puerto),
      impresora_ancho: campos.ancho,
      impresora_copias: String(copias),
      impresora_nombre: campos.nombre.trim(),
    },
  }
}
