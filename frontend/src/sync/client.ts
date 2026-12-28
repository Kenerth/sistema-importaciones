import {
  NumberRangeExhaustedError,
  type LocalRepository,
  type NumberingRangeRow,
  type NumberingSerie,
  type OutboxResultEntry,
  type OutboxRow,
  type PullChange,
} from '@/db/repository'
import { DEFAULT_API_URL, DEFAULT_RANGE_SIZE, MAX_PUSH_BATCH, SESSION_PARAM_KEY } from './constants'
import { buildSyncStatus, type SyncStatus } from './status'

export type SyncFetch = (url: string, init?: RequestInit) => Promise<Response>

export interface SyncClientOptions {
  baseUrl?: string
  fetchImpl?: SyncFetch
}

export interface DeviceSession {
  accessToken: string
  refreshToken: string
  dispositivoId: string
  usuarioId?: string
  usuario?: string
  rol?: string
  nombre?: string
  linkedAt?: string
}

export interface LinkDeviceOptions {
  nombre?: string
  tipo?: 'escritorio' | 'movil'
}

export interface PushSummary {
  batches: number
  sent: number
  applied: number
  failed: number
  failedOpIds: string[]
}

export interface PullSummary {
  pages: number
  applied: number
  cursor: number
}

export interface SyncOnceResult {
  pushed: PushSummary
  pulled: PullSummary
  status: SyncStatus
}

export class SyncApiError extends Error {
  readonly code: string
  readonly status: number
  readonly detalles?: unknown

  constructor(code: string, message: string, status = 0, detalles?: unknown) {
    super(message)
    this.name = 'SyncApiError'
    this.code = code
    this.status = status
    this.detalles = detalles
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

function configuredApiUrl(): string | null {
  const meta = import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  const configured = meta['env']?.VITE_API_URL
  if (typeof configured !== 'string') return null
  const trimmed = configured.trim()
  return trimmed === '' ? null : trimmed.replace(/\/+$/, '')
}

export function isSyncConfigured(override?: string): boolean {
  if (override !== undefined) return override.trim() !== ''
  return configuredApiUrl() !== null
}

export function resolveApiBaseUrl(override?: string): string {
  const raw = override !== undefined ? override : (configuredApiUrl() ?? DEFAULT_API_URL)
  return raw.trim().replace(/\/+$/, '')
}

const TIPO_DISPOSITIVO_DEFAULT = 'escritorio' as const

export class SyncClient {
  readonly baseUrl: string
  private readonly fetchImpl: SyncFetch

  constructor(
    private readonly repository: LocalRepository,
    options: SyncClientOptions = {},
  ) {
    this.baseUrl = resolveApiBaseUrl(options.baseUrl)
    this.fetchImpl = options.fetchImpl ?? ((url, init) => globalThis.fetch(url, init))
  }

  async getSession(): Promise<DeviceSession | null> {
    const raw = await this.repository.getParametro(SESSION_PARAM_KEY)
    if (!raw || raw.trim() === '') return null
    try {
      const parsed = asRecord(JSON.parse(raw) as unknown)
      const accessToken = nonEmptyString(parsed.accessToken)
      const refreshToken = nonEmptyString(parsed.refreshToken)
      const dispositivoId = nonEmptyString(parsed.dispositivoId)
      if (!accessToken || !refreshToken || !dispositivoId) return null
      const session: DeviceSession = { accessToken, refreshToken, dispositivoId }
      if (typeof parsed.usuarioId === 'string') session.usuarioId = parsed.usuarioId
      if (typeof parsed.usuario === 'string') session.usuario = parsed.usuario
      if (typeof parsed.rol === 'string') session.rol = parsed.rol
      if (typeof parsed.nombre === 'string') session.nombre = parsed.nombre
      if (typeof parsed.linkedAt === 'string') session.linkedAt = parsed.linkedAt
      return session
    } catch {
      return null
    }
  }

  private async saveSession(session: DeviceSession): Promise<void> {
    await this.repository.setParametro(SESSION_PARAM_KEY, JSON.stringify(session))
  }

  async ensureDispositivo(
    id: string,
    nombre?: string,
    tipo: 'escritorio' | 'movil' = TIPO_DISPOSITIVO_DEFAULT,
  ): Promise<void> {
    await this.repository.ensureDispositivo({
      id,
      ...(nombre ? { nombre } : {}),
      tipo,
      usuarioId: null,
      ultimaSync: null,
    })
  }

  private async send(path: string, init: RequestInit): Promise<unknown> {
    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, init)
    } catch {
      throw new SyncApiError('SIN_CONEXION', 'No hay conexión con el servidor', 0)
    }
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }
    if (!response.ok) {
      const record = asRecord(body)
      const code = nonEmptyString(record.code) ?? 'ERROR_API'
      const message = nonEmptyString(record.message) ?? 'Error de comunicación con el servidor'
      throw new SyncApiError(code, message, response.status, record.detalles)
    }
    return body
  }

  private async request<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
    options: { auth?: boolean } = {},
  ): Promise<T> {
    const method = init.method ?? 'GET'
    const serializedBody = init.body !== undefined ? JSON.stringify(init.body) : undefined
    const doRequest = async (token?: string): Promise<T> => {
      const headers: Record<string, string> = {}
      if (serializedBody !== undefined) headers['content-type'] = 'application/json'
      if (token) headers.authorization = `Bearer ${token}`
      const responseBody = await this.send(path, {
        method,
        ...(serializedBody !== undefined ? { body: serializedBody } : {}),
        headers,
      })
      return responseBody as T
    }
    if (options.auth === false) return doRequest()
    const session = await this.getSession()
    if (!session) {
      throw new SyncApiError('SIN_SESION', 'El dispositivo no está vinculado', 0)
    }
    try {
      return await doRequest(session.accessToken)
    } catch (error) {
      if (error instanceof SyncApiError && error.status === 401 && session.refreshToken) {
        const token = await this.refreshSession()
        return doRequest(token)
      }
      throw error
    }
  }

  async linkDevice(codigo: string, options: LinkDeviceOptions = {}): Promise<DeviceSession> {
    const body = {
      codigo: codigo.trim(),
      tipo: options.tipo ?? TIPO_DISPOSITIVO_DEFAULT,
      ...(options.nombre && options.nombre.trim() !== '' ? { nombre: options.nombre.trim() } : {}),
    }
    const response = await this.request<unknown>(
      '/api/v1/dispositivos/vincular',
      { method: 'POST', body },
      { auth: false },
    )
    const record = asRecord(response)
    const accessToken = nonEmptyString(record.accessToken)
    const refreshToken = nonEmptyString(record.refreshToken)
    const dispositivo = asRecord(record.dispositivo)
    const dispositivoId = nonEmptyString(dispositivo.id)
    if (!accessToken || !refreshToken || !dispositivoId) {
      throw new SyncApiError('RESPUESTA_INVALIDA', 'La respuesta de vinculación no es válida', 200)
    }
    const usuario = asRecord(record.usuario)
    const nombreDispositivo = nonEmptyString(dispositivo.nombre) ?? options.nombre
    const tipoDispositivo =
      nonEmptyString(dispositivo.tipo) === 'movil' ? 'movil' : TIPO_DISPOSITIVO_DEFAULT
    await this.ensureDispositivo(dispositivoId, nombreDispositivo, tipoDispositivo)
    const session: DeviceSession = {
      accessToken,
      refreshToken,
      dispositivoId,
      linkedAt: new Date().toISOString(),
    }
    const usuarioId = nonEmptyString(usuario.id)
    const usuarioNombre = nonEmptyString(usuario.usuario)
    const rol = nonEmptyString(usuario.rol)
    if (usuarioId) session.usuarioId = usuarioId
    if (usuarioNombre) session.usuario = usuarioNombre
    if (rol) session.rol = rol
    if (nombreDispositivo) session.nombre = nombreDispositivo
    await this.saveSession(session)
    return session
  }

  async refreshSession(): Promise<string> {
    const session = await this.getSession()
    if (!session) {
      throw new SyncApiError('SIN_SESION', 'El dispositivo no está vinculado', 0)
    }
    const response = await this.request<unknown>(
      '/api/v1/auth/refresh',
      { method: 'POST', body: { refreshToken: session.refreshToken } },
      { auth: false },
    )
    const record = asRecord(response)
    const accessToken = nonEmptyString(record.accessToken)
    if (!accessToken) {
      throw new SyncApiError('RESPUESTA_INVALIDA', 'La respuesta de renovación no es válida', 200)
    }
    const refreshToken = nonEmptyString(record.refreshToken) ?? session.refreshToken
    const updated: DeviceSession = { ...session, accessToken, refreshToken }
    await this.saveSession(updated)
    return accessToken
  }

  async pushOutbox(options: { batchSize?: number } = {}): Promise<PushSummary> {
    const requested = options.batchSize ?? MAX_PUSH_BATCH
    const batchSize = Math.max(1, Math.min(MAX_PUSH_BATCH, Math.trunc(requested)))
    const rows = await this.repository.listOutbox()
    const summary: PushSummary = {
      batches: 0,
      sent: 0,
      applied: 0,
      failed: 0,
      failedOpIds: [],
    }
    for (let start = 0; start < rows.length; start += batchSize) {
      const chunk = rows.slice(start, start + batchSize)
      const response = await this.request<unknown>('/api/v1/sync/push', {
        method: 'POST',
        body: {
          opIds: chunk.map((row) => row.op_id),
          operaciones: chunk.map((row) => ({
            entidad: row.entidad,
            entidadId: row.entidad_id,
            operacion: row.operacion,
            payload: row.payload,
          })),
        },
      })
      const responseRecord = asRecord(response)
      const rawResults = Array.isArray(responseRecord.resultados)
        ? responseRecord.resultados
        : Array.isArray(responseRecord.results)
          ? responseRecord.results
          : []
      const results = rawResults.map((item) => {
        const record = asRecord(item)
        return {
          opId: nonEmptyString(record.opId) ?? nonEmptyString(record.op_id),
          ok: record.ok === true || record.status === 'ok' || record.estado === 'ok',
          code: nonEmptyString(record.code),
          message: nonEmptyString(record.message),
        }
      })
      const entries: OutboxResultEntry[] = chunk.map((row, index) => {
        const match = results.find((result) => result.opId === row.op_id) ?? results[index]
        if (!match) {
          return { opId: row.op_id, ok: false, error: 'SIN_RESPUESTA' }
        }
        return {
          opId: row.op_id,
          ok: match.ok,
          error: match.ok ? null : (match.code ?? match.message ?? 'ERROR_DESCONOCIDO'),
        }
      })
      await this.repository.applyOutboxResults(entries)
      summary.batches += 1
      summary.sent += chunk.length
      for (const entry of entries) {
        if (entry.ok) {
          summary.applied += 1
        } else {
          summary.failed += 1
          summary.failedOpIds.push(entry.opId)
        }
      }
    }
    return summary
  }

  async pullChanges(options: { cursorName?: string } = {}): Promise<PullSummary> {
    const cursorName = options.cursorName ?? 'cambio'
    let cursor = (await this.repository.getSyncCursor(cursorName)) ?? 0
    let pages = 0
    let applied = 0
    for (;;) {
      const response = await this.request<unknown>(
        `/api/v1/sync/pull?cursor=${encodeURIComponent(String(cursor))}`,
      )
      const record = asRecord(response)
      const rawCambios = Array.isArray(record.cambios) ? record.cambios : []
      const cambios: PullChange[] = rawCambios
        .filter(isRecord)
        .map((item) => {
          const entidad = nonEmptyString(item.entidad) ?? ''
          const operacion = nonEmptyString(item.operacion) ?? ''
          const cambio: PullChange = {
            entidad,
            operacion,
            payload: item.payload,
          }
          if (typeof item.seq === 'number') cambio.seq = item.seq
          const entidadId = nonEmptyString(item.entidadId) ?? nonEmptyString(item.entidad_id)
          if (entidadId) cambio.entidadId = entidadId
          if (typeof item.serverTs === 'string') cambio.serverTs = item.serverTs
          return cambio
        })
        .filter((cambio) => cambio.entidad !== '' && cambio.operacion !== '')
      const parsedCursor = record.cursor
      const nextCursor =
        typeof parsedCursor === 'number' && Number.isInteger(parsedCursor) && parsedCursor >= 0
          ? parsedCursor
          : cursor
      const hayMas = record.hayMas === true || record.hay_mas === true
      await this.repository.applyPullPage(cambios, nextCursor, cursorName)
      pages += 1
      applied += cambios.length
      const progressed = nextCursor > cursor
      cursor = nextCursor
      if (!hayMas || cambios.length === 0 || !progressed) break
    }
    return { pages, applied, cursor }
  }

  async reserveNumberRange(
    serie: NumberingSerie,
    cantidad: number,
  ): Promise<NumberingRangeRow> {
    if (serie !== 'C' && serie !== 'T' && serie !== 'V') {
      throw new SyncApiError('DATOS_INVALIDOS', 'La serie debe ser C, T o V', 400)
    }
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      throw new SyncApiError('DATOS_INVALIDOS', 'La cantidad debe ser un entero positivo', 400)
    }
    const session = await this.getSession()
    if (!session) {
      throw new SyncApiError('SIN_SESION', 'El dispositivo no está vinculado', 0)
    }
    const response = await this.request<unknown>('/api/v1/sync/numero', {
      method: 'POST',
      body: { serie, cantidad },
    })
    const record = asRecord(response)
    const desde = typeof record.desde === 'number' ? record.desde : Number(record.desde)
    const hasta = typeof record.hasta === 'number' ? record.hasta : Number(record.hasta)
    if (!Number.isInteger(desde) || !Number.isInteger(hasta) || hasta < desde) {
      throw new SyncApiError('RESPUESTA_INVALIDA', 'La respuesta del rango no es válida', 200)
    }
    const devices = await this.repository.listDispositivos()
    if (!devices.some((device) => device.id === session.dispositivoId)) {
      await this.ensureDispositivo(session.dispositivoId, session.nombre)
    }
    return this.repository.saveNumberingRange({
      serie,
      dispositivoId: session.dispositivoId,
      desde,
      hasta,
      siguiente: desde,
    })
  }

  async ensureNumberRange(
    serie: NumberingSerie,
    cantidad: number = DEFAULT_RANGE_SIZE,
  ): Promise<NumberingRangeRow> {
    const active = await this.repository.findActiveNumberingRange(serie)
    if (active) return active
    return this.reserveNumberRange(serie, cantidad)
  }

  async takeNumber(serie: NumberingSerie, options: { cantidad?: number } = {}): Promise<number> {
    const cantidad = options.cantidad ?? DEFAULT_RANGE_SIZE
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      throw new SyncApiError('DATOS_INVALIDOS', 'La cantidad debe ser un entero positivo', 400)
    }
    try {
      return await this.repository.consumeNumberFromRange(serie)
    } catch (error) {
      if (!(error instanceof NumberRangeExhaustedError)) throw error
    }
    try {
      await this.ensureNumberRange(serie, cantidad)
      return await this.repository.consumeNumberFromRange(serie)
    } catch (error) {
      if (error instanceof NumberRangeExhaustedError) throw error
      throw new NumberRangeExhaustedError()
    }
  }

  async syncOnce(options: { cursorName?: string } = {}): Promise<SyncOnceResult> {
    const pushed = await this.pushOutbox()
    const pulled = await this.pullChanges(options)
    const status = await buildSyncStatus(this.repository, {
      online: true,
      lastSyncAt: new Date().toISOString(),
    })
    return { pushed, pulled, status }
  }
}

export function createSyncClient(
  repository: LocalRepository,
  options: SyncClientOptions = {},
): SyncClient {
  return new SyncClient(repository, options)
}

/**
 * Creates the sync client only when a server URL is configured (`VITE_API_URL` or an
 * explicit override). Without a server the desktop works fully local and never touches
 * the network.
 */
export function createConfiguredSyncClient(
  repository: LocalRepository,
  options: SyncClientOptions = {},
): SyncClient | null {
  if (!isSyncConfigured(options.baseUrl)) return null
  return new SyncClient(repository, options)
}

export type { OutboxRow }
