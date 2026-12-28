import { describe, expect, it } from 'vitest'
import {
  ApiClient,
  ApiError,
  isAllowedMobileRequest,
  resolveApiBaseUrl,
} from '../src/api/client'
import { MemoryTokenStorage } from './memory'

const BASE_URL = 'https://api.test'
const USER = {
  id: '00000000-0000-4000-8000-000000000001',
  nombre: 'Socia',
  usuario: 'socia',
  email: 'socia@ejemplo.test',
  rol: 'jefe' as const,
  activo: true,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

interface RecordedCall {
  url: string
  method: string
  authorization: string | null
  body: Record<string, unknown> | null
}

function recordingFetch(
  handler: (call: RecordedCall) => Response | Promise<Response>,
): { fetchImpl: (url: string, init?: RequestInit) => Promise<Response>; calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  const fetchImpl = async (url: string, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers)
    const rawBody = typeof init?.body === 'string' ? init.body : null
    const call: RecordedCall = {
      url,
      method: init?.method ?? 'GET',
      authorization: headers.get('authorization'),
      body: rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : null,
    }
    calls.push(call)
    return handler(call)
  }
  return { fetchImpl, calls }
}

describe('mobile API client login and tokens', () => {
  it('logs in with identifier and password, stores tokens and sends bearer reads', async () => {
    const storage = new MemoryTokenStorage()
    const { fetchImpl, calls } = recordingFetch((call) => {
      if (call.url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'access-1',
          refreshToken: 'refresh-1',
          usuario: USER,
        })
      }
      expect(call.authorization).toBe('Bearer access-1')
      return jsonResponse([
        { id: 'p1', nombre: 'Rosa Pérez', esGeneral: false, esSucursal: false, activo: true },
      ])
    })
    const client = new ApiClient({ baseUrl: BASE_URL, tokenStorage: storage, fetchImpl })

    const session = await client.login('socia@ejemplo.test', 'ClaveDePrueba123')
    expect(session.usuario.rol).toBe('jefe')
    expect(storage.peek()).toMatchObject({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    })
    expect(calls[0]).toMatchObject({
      url: `${BASE_URL}/api/v1/auth/login`,
      method: 'POST',
      authorization: null,
      body: { usuario: 'socia@ejemplo.test', password: 'ClaveDePrueba123' },
    })

    const proveedores = await client.getProveedores()
    expect(proveedores).toHaveLength(1)
    expect(calls[1]).toMatchObject({
      url: `${BASE_URL}/api/v1/proveedores?incluirSucursal=true`,
      method: 'GET',
      authorization: 'Bearer access-1',
    })
  })

  it('maps login failures to the { code, message } envelope without storing tokens', async () => {
    const storage = new MemoryTokenStorage()
    const { fetchImpl } = recordingFetch(() =>
      jsonResponse(
        { code: 'CREDENCIALES_INVALIDAS', message: 'Usuario o contraseña incorrectos' },
        401,
      ),
    )
    const client = new ApiClient({ baseUrl: BASE_URL, tokenStorage: storage, fetchImpl })

    await expect(client.login('socia', 'mala')).rejects.toMatchObject({
      code: 'CREDENCIALES_INVALIDAS',
      message: 'Usuario o contraseña incorrectos',
      status: 401,
    })
    expect(storage.peek()).toBeNull()
  })

  it('rejects users that are not the socio role (jefe)', async () => {
    const storage = new MemoryTokenStorage()
    const { fetchImpl } = recordingFetch(() =>
      jsonResponse({
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
        usuario: { ...USER, rol: 'operadora' },
      }),
    )
    const client = new ApiClient({ baseUrl: BASE_URL, tokenStorage: storage, fetchImpl })

    await expect(client.login('mostrador', 'clave')).rejects.toMatchObject({
      code: 'ROL_NO_PERMITIDO',
    })
    expect(storage.peek()).toBeNull()
  })

  it('refreshes the access token on 401, rotates tokens and retries the read once', async () => {
    const storage = new MemoryTokenStorage()
    await storage.save({ accessToken: 'old-access', refreshToken: 'old-refresh', usuario: USER })
    let reads = 0
    const { fetchImpl, calls } = recordingFetch((call) => {
      if (call.url.endsWith('/api/v1/auth/refresh')) {
        expect(call.method).toBe('POST')
        expect(call.body).toEqual({ refreshToken: 'old-refresh' })
        return jsonResponse({ accessToken: 'new-access', refreshToken: 'new-refresh' })
      }
      reads += 1
      if (reads === 1) {
        return jsonResponse(
          { code: 'NO_AUTENTICADO', message: 'Debe iniciar sesión para continuar' },
          401,
        )
      }
      expect(call.authorization).toBe('Bearer new-access')
      return jsonResponse([])
    })
    const client = new ApiClient({ baseUrl: BASE_URL, tokenStorage: storage, fetchImpl })

    await client.getMateriales()
    expect(calls.map((call) => call.url)).toEqual([
      `${BASE_URL}/api/v1/materiales`,
      `${BASE_URL}/api/v1/auth/refresh`,
      `${BASE_URL}/api/v1/materiales`,
    ])
    expect(storage.peek()).toMatchObject({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    })
  })

  it('maps network failures to SIN_CONEXION', async () => {
    const storage = new MemoryTokenStorage()
    await storage.save({ accessToken: 'access-1', refreshToken: 'refresh-1', usuario: USER })
    const client = new ApiClient({
      baseUrl: BASE_URL,
      tokenStorage: storage,
      fetchImpl: async () => {
        throw new TypeError('Network request failed')
      },
    })

    await expect(client.getFacturas()).rejects.toMatchObject({
      code: 'SIN_CONEXION',
      status: 0,
    })
  })

  it('logout revokes the refresh token, clears secure tokens and wipes the local cache', async () => {
    const storage = new MemoryTokenStorage()
    await storage.save({ accessToken: 'access-1', refreshToken: 'refresh-1', usuario: USER })
    let cleared = 0
    const { fetchImpl, calls } = recordingFetch((call) => {
      if (call.url.endsWith('/api/v1/auth/logout')) {
        expect(call.authorization).toBe('Bearer access-1')
        expect(call.body).toEqual({ refreshToken: 'refresh-1' })
        return jsonResponse({ ok: true })
      }
      return jsonResponse({}, 404)
    })
    const client = new ApiClient({ baseUrl: BASE_URL, tokenStorage: storage, fetchImpl })

    await client.logout(async () => {
      cleared += 1
    })
    expect(calls).toHaveLength(1)
    expect(storage.peek()).toBeNull()
    expect(cleared).toBe(1)
  })
})

describe('mobile API surface and HTTPS rule', () => {
  it('allows only the jefe endpoints and rejects forbidden business actions before fetch', async () => {
    for (const [method, url, allowed] of [
      ['GET', '/api/v1/proveedores', true],
      ['GET', '/api/v1/materiales', true],
      ['GET', '/api/v1/precios', true],
      ['GET', '/api/v1/inventario', true],
      ['GET', '/api/v1/facturas', true],
      ['POST', '/api/v1/proveedores', true],
      ['POST', '/api/v1/precios', true],
      ['POST', '/api/v1/sync/push', true],
      ['GET', '/api/v1/sync/pull', true],
      ['POST', '/api/v1/compras', false],
      ['POST', '/api/v1/compras/00000000-0000-4000-8000-000000000001/anular', false],
      ['POST', '/api/v1/ventas', false],
      ['POST', '/api/v1/anticipos', false],
      ['POST', '/api/v1/ajustes-inventario', false],
      ['POST', '/api/v1/materiales', false],
      ['PATCH', '/api/v1/proveedores/00000000-0000-4000-8000-000000000001', false],
      ['POST', '/api/v1/sync/numero', false],
    ] as const) {
      expect(isAllowedMobileRequest(method, url), `${method} ${url}`).toBe(allowed)
    }

    const storage = new MemoryTokenStorage()
    await storage.save({ accessToken: 'access-1', refreshToken: 'refresh-1', usuario: USER })
    let calls = 0
    const client = new ApiClient({
      baseUrl: BASE_URL,
      tokenStorage: storage,
      fetchImpl: async () => {
        calls += 1
        return jsonResponse([])
      },
    })
    const methods = Object.getOwnPropertyNames(ApiClient.prototype)
    expect(
      methods.some((name) => /^(create|save|post)(Compra|Venta|Anticipo|Ajuste)/i.test(name)),
    ).toBe(false)

    await expect(
      (client as unknown as { request: (method: string, path: string) => Promise<unknown> }).request(
        'POST',
        '/api/v1/compras',
      ),
    ).rejects.toMatchObject({ code: 'RUTA_NO_PERMITIDA' })
    expect(calls).toBe(0)
  })

  it('requires HTTPS except for localhost', () => {
    expect(resolveApiBaseUrl('https://tailscale.ejemplo.test/')).toBe(
      'https://tailscale.ejemplo.test',
    )
    expect(resolveApiBaseUrl('http://localhost:3000')).toBe('http://localhost:3000')
    expect(resolveApiBaseUrl('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000')
    expect(() => resolveApiBaseUrl('http://192.168.1.20:3000')).toThrow(ApiError)
    expect(() => resolveApiBaseUrl('http://api.ejemplo.test')).toThrow(
      /HTTPS|https|segura/i,
    )
  })
})
