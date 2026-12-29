import { describe, expect, it } from 'vitest'
import {
  CAMPOS_IMPRESORA_INICIALES,
  camposDesdeParametros,
  validarCamposImpresora,
} from './configuracion'

describe('configuración de impresora', () => {
  it('uses the printer defaults when the keys do not exist', () => {
    expect(CAMPOS_IMPRESORA_INICIALES).toEqual({
      ip: '',
      puerto: '9100',
      ancho: '80',
      copias: '1',
      nombre: '',
    })
    expect(
      camposDesdeParametros({
        ip: null,
        puerto: null,
        ancho: null,
        copias: null,
        nombre: null,
      }),
    ).toEqual(CAMPOS_IMPRESORA_INICIALES)
    expect(
      camposDesdeParametros({
        ip: '192.168.123.100',
        puerto: '9101',
        ancho: '58',
        copias: '3',
        nombre: '3nStar RPT004',
      }),
    ).toEqual({
      ip: '192.168.123.100',
      puerto: '9101',
      ancho: '58',
      copias: '3',
      nombre: '3nStar RPT004',
    })
  })

  it('accepts an empty IP (Windows spooler) and keeps the five parameter keys', () => {
    expect(validarCamposImpresora(CAMPOS_IMPRESORA_INICIALES)).toEqual({
      ok: true,
      valores: {
        impresora_ip: '',
        impresora_puerto: '9100',
        impresora_ancho: '80',
        impresora_copias: '1',
        impresora_nombre: '',
      },
    })
  })

  it('accepts a valid IPv4, 58 mm paper and trims the printer name', () => {
    expect(
      validarCamposImpresora({
        ip: '255.0.123.100',
        puerto: '9100',
        ancho: '58',
        copias: '5',
        nombre: '  3nStar RPT004  ',
      }),
    ).toEqual({
      ok: true,
      valores: {
        impresora_ip: '255.0.123.100',
        impresora_puerto: '9100',
        impresora_ancho: '58',
        impresora_copias: '5',
        impresora_nombre: '3nStar RPT004',
      },
    })
  })

  it.each([
    '192.168.123',
    '192.168.123.256',
    '192.168.123.100 ',
    ' 192.168.123.100',
    '192.168.1.a',
    '1.2.3.4.5',
    '-1.2.3.4',
  ])('rejects invalid IPv4 address %j', (ip) => {
    const resultado = validarCamposImpresora({ ...CAMPOS_IMPRESORA_INICIALES, ip })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.errores.ip).toBe(
        'La IP de la impresora no es válida. Usá 4 números entre 0 y 255 separados por puntos, sin espacios.',
      )
    }
  })

  it.each(['0', '65536', '9100.5', 'abc', ' 9100'])('rejects invalid port %j', (puerto) => {
    const resultado = validarCamposImpresora({ ...CAMPOS_IMPRESORA_INICIALES, puerto })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.errores.puerto).toBe(
        'El puerto debe ser un número entero entre 1 y 65535.',
      )
    }
  })

  it.each(['0', '6', '1.5', 'dos'])('rejects invalid copy count %j', (copias) => {
    const resultado = validarCamposImpresora({ ...CAMPOS_IMPRESORA_INICIALES, copias })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.errores.copias).toBe(
        'Las copias deben ser un número entero entre 1 y 5.',
      )
    }
  })

  it.each(['100', '80mm', '', '58.0'])('rejects invalid paper width %j', (ancho) => {
    const resultado = validarCamposImpresora({ ...CAMPOS_IMPRESORA_INICIALES, ancho })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.errores.ancho).toBe('El ancho de papel debe ser 58 u 80 mm.')
    }
  })

  it('reports every invalid field at once', () => {
    const resultado = validarCamposImpresora({
      ip: '192.168.123.999',
      puerto: '70000',
      ancho: '70',
      copias: '9',
      nombre: '',
    })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(Object.keys(resultado.errores).sort()).toEqual(['ancho', 'copias', 'ip', 'puerto'])
    }
  })
})
