import type {
  FacturaDto,
  InventarioDto,
  LoginResponse,
  MaterialDto,
  PrecioDto,
  ProveedorDto,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  UsuarioDto,
} from './types'
import type { SessionTokens, TokenStorage } from './tokenStorage'

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly detalles?: unknown

  constructor(code: string, message: string, status = 0, detalles?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.detalles = detalles
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface ApiClientOptions {
  baseUrl: string
  tokenStorage: TokenStorage
  fetchImpl?: FetchLike
}

const DEFAULT_API_URL = 'http://127.0.0.1:3000'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** Enforces HTTPS outside localhost (Tailscale/VPS with TLS) and removes trailing slashes. */
export function resolveApiBaseUrl(raw?: string): string {
  const configured = raw ?? readEnvApiUrl() ?? DEFAULT_API_URL
  const trimmed = configured.trim().replace(/\/+$/, '')
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new ApiError('URL_INVALIDA', 'La dirección del servidor no es válida', 0)
  }
  if (parsed.protocol !== 'https:' && !LOCAL_HOSTS.has(parsed.hostname)) {
    throw new ApiError(
      'HTTPS_REQUERIDO',
      'La conexión con el servidor debe ser HTTPS',
      0,
    )
  }
  return trimmed
}

function readEnvApiUrl(): string | undefined {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env
  const value = env?.EXPO_PUBLIC_API_URL
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

const STATIC_ALLOWED: ReadonlyArray<readonly [string, string]> = [
  ['POST', '/api/v1/auth/login'],
  ['POST', '/api/v1/auth/refresh'],
  ['POST', '/api/v1/auth/logout'],
  ['GET', '/api/v1/me'],
  ['GET', '/api/v1/proveedores'],
  ['POST', '/api/v1/proveedores'],
  ['GET', '/api/v1/materiales'],
  ['GET', '/api/v1/precios'],
  ['POST', '/api/v1/precios'],
  ['GET', '/api/v1/inventario'],
  ['GET', '/api/v1/facturas'],
  ['POST', '/api/v1/sync/push'],
  ['GET', '/api/v1/sync/pull'],
]

const MOVIMIENTOS_PATH = /^\/api\/v1\/inventario\/[0-9a-f-]{36}\/movimientos$/i

/**
 * The mobile app only talks to the endpoints allowed for the socio role (jefe).
 * Business writes (purchases, sales, advances, initial inventory, materials) are rejected
 * here before any request even leaves the device; the API rejects them too with 403.
 */
export function isAllowedMobileRequest(method: string, path: string): boolean {
  const normalizedMethod = method.toUpperCase()
  const pathname = path.split('?')[0] ?? path
  if (normalizedMethod === 'GET' && MOVIMIENTOS_PATH.test(pathname)) return true
  return STATIC_ALLOWED.some(
    ([allowedMethod, allowedPath]) =>
      allowedMethod === normalizedMethod && allowedPath === pathname,
  )
}

function parseUsuario(value: unknown): UsuarioDto | null {
  if (!isRecord(value)) return null
  const id = nonEmptyString(value.id)
  const rol = value.rol
  if (!id || (rol !== 'operadora' && rol !== 'jefe' && rol !== 'admin')) return null
  return {
    id,
    nombre: typeof value.nombre === 'string' ? value.nombre : '',
    usuario: typeof value.usuario === 'string' ? value.usuario : '',
    email: typeof value.email === 'string' ? value.email : null,
    rol,
    activo: value.activo !== false,
  }
}

export class ApiClient {
  readonly baseUrl: string
  private readonly tokenStorage: TokenStorage
  private readonly fetchImpl: FetchLike

  constructor(options: ApiClientOptions) {
    this.baseUrl = resolveApiBaseUrl(options.baseUrl)
    this.tokenStorage = options.tokenStorage
    this.fetchImpl = options.fetchImpl ?? ((url, init) => globalThis.fetch(url, init))
  }

  async getSession(): Promise<SessionTokens | null> {
    return this.tokenStorage.load()
  }

  async login(identifier: string, password: string): Promise<SessionTokens> {
    const response = await this.request<LoginResponse>(
      'POST',
      '/api/v1/auth/login',
      { body: { usuario: identifier.trim(), password } },
      { auth: false },
    )
    const accessToken = nonEmptyString(response.accessToken)
    const refreshToken = nonEmptyString(response.refreshToken)
    const usuario = parseUsuario(response.usuario)
    if (!accessToken || !refreshToken || !usuario) {
      throw new ApiError('RESPUESTA_INVALIDA', 'La respuesta del servidor no es válida', 200)
    }
    if (usuario.rol !== 'jefe') {
      throw new ApiError(
        'ROL_NO_PERMITIDO',
        'Esta aplicación es solo para el socio (rol jefe)',
        403,
      )
    }
    const session: SessionTokens = { accessToken, refreshToken, usuario }
    await this.tokenStorage.save(session)
    return session
  }

  async logout(onClearCache?: () => Promise<void>): Promise<void> {
    const session = await this.tokenStorage.load()
    try {
      if (session) {
        await this.request(
          'POST',
          '/api/v1/auth/logout',
          { body: { refreshToken: session.refreshToken } },
        )
      }
    } catch {
      // Local logout must still clear tokens and cached data when the server is unreachable.
    } finally {
      await this.tokenStorage.clear()
      if (onClearCache) await onClearCache()
    }
  }

  getProveedores(incluirSucursal = true): Promise<ProveedorDto[]> {
    const query = incluirSucursal ? '?incluirSucursal=true' : ''
    return this.request<ProveedorDto[]>('GET', `/api/v1/proveedores${query}`)
  }

  getMateriales(): Promise<MaterialDto[]> {
    return this.request<MaterialDto[]>('GET', '/api/v1/materiales')
  }

  getPrecios(): Promise<PrecioDto[]> {
    return this.request<PrecioDto[]>('GET', '/api/v1/precios')
  }

  getInventario(): Promise<InventarioDto[]> {
    return this.request<InventarioDto[]>('GET', '/api/v1/inventario')
  }

  getFacturas(): Promise<FacturaDto[]> {
    return this.request<FacturaDto[]>('GET', '/api/v1/facturas?sucursal=false')
  }

  createProveedor(input: {
    id?: string
    nombre: string
    telefono?: string
    notas?: string
  }): Promise<ProveedorDto> {
    const payload: Record<string, unknown> = { nombre: input.nombre }
    if (input.id) payload.id = input.id
    if (input.telefono !== undefined) payload.telefono = input.telefono
    if (input.notas !== undefined) payload.notas = input.notas
    return this.request<ProveedorDto>('POST', '/api/v1/proveedores', { body: payload })
  }

  createPrecio(input: {
    clienteId: string
    materialId: string
    precioCentavos: number
    motivo?: string
  }): Promise<PrecioDto> {
    return this.request<PrecioDto>('POST', '/api/v1/precios', {
      body: {
        clienteId: input.clienteId,
        materialId: input.materialId,
        precioCentavos: input.precioCentavos,
        ...(input.motivo ? { motivo: input.motivo } : {}),
      },
    })
  }

  pushSync(body: SyncPushRequest): Promise<SyncPushResponse> {
    return this.request<SyncPushResponse>('POST', '/api/v1/sync/push', { body })
  }

  pullSync(cursor: number): Promise<SyncPullResponse> {
    return this.request<SyncPullResponse>('GET', `/api/v1/sync/pull?cursor=${encodeURIComponent(String(cursor))}`)
  }

  private async refreshSession(session: SessionTokens): Promise<string> {
    const response = await this.request<{ accessToken?: unknown; refreshToken?: unknown }>(
      'POST',
      '/api/v1/auth/refresh',
      { body: { refreshToken: session.refreshToken } },
      { auth: false },
    )
    const accessToken = nonEmptyString(response.accessToken)
    const refreshToken = nonEmptyString(response.refreshToken) ?? session.refreshToken
    if (!accessToken) {
      throw new ApiError('RESPUESTA_INVALIDA', 'La respuesta del servidor no es válida', 200)
    }
    await this.tokenStorage.save({ ...session, accessToken, refreshToken })
    return accessToken
  }

  private async request<T>(
    method: string,
    path: string,
    init: { body?: unknown } = {},
    options: { auth?: boolean } = {},
  ): Promise<T> {
    if (!isAllowedMobileRequest(method, path)) {
      throw new ApiError(
        'RUTA_NO_PERMITIDA',
        'Esta operación no está permitida en la app móvil',
        403,
      )
    }
    const serialized = init.body !== undefined ? JSON.stringify(init.body) : undefined
    const send = async (token?: string): Promise<T> => {
      const headers: Record<string, string> = {}
      if (serialized !== undefined) headers['content-type'] = 'application/json'
      if (token) headers.authorization = `Bearer ${token}`
      let response: Response
      try {
        response = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method,
          headers,
          ...(serialized !== undefined ? { body: serialized } : {}),
        })
      } catch {
        throw new ApiError('SIN_CONEXION', 'No hay conexión con el servidor', 0)
      }
      let body: unknown = null
      try {
        body = await response.json()
      } catch {
        body = null
      }
      if (!response.ok) {
        const record = isRecord(body) ? body : {}
        const code = nonEmptyString(record.code) ?? 'ERROR_API'
        const message =
          nonEmptyString(record.message) ?? 'Error de comunicación con el servidor'
        throw new ApiError(code, message, response.status, record.detalles)
      }
      return body as T
    }

    if (options.auth === false) return send()
    const session = await this.tokenStorage.load()
    if (!session) {
      throw new ApiError('SIN_SESION', 'Debe iniciar sesión para continuar', 401)
    }
    try {
      return await send(session.accessToken)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        let renewedToken: string
        try {
          renewedToken = await this.refreshSession(session)
        } catch (refreshError) {
          if (refreshError instanceof ApiError && refreshError.status === 401) {
            await this.tokenStorage.clear()
          }
          throw refreshError
        }
        return send(renewedToken)
      }
      throw error
    }
  }
}

export { UUID_PATTERN }
