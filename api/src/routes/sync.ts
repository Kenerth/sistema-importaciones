import type { FastifyInstance } from 'fastify'
import { asc, eq, gt, sql } from 'drizzle-orm'
import type { Db } from '../db/db.js'
import { cambio, dispositivo, parametro, rangoNumeracion } from '../db/schema.js'
import { ApiError, isPgError, isUniqueViolation } from '../errors.js'
import { ALL_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import { applySyncOperation } from '../services/sync-apply.js'
import type { WriteContext } from '../services/writes.js'
import { isRecord, isUuid, requireBody } from '../validation.js'

export interface SyncRoutesDeps {
  db: Db
}

const MAX_PUSH_BATCH = 200
const DEFAULT_PULL_LIMIT = 200

type NumeracionKey = 'compraEmpresa' | 'compraSucursal' | 'venta'

const SERIE_KEY: Record<'C' | 'T' | 'V', NumeracionKey> = {
  C: 'compraEmpresa',
  T: 'compraSucursal',
  V: 'venta',
}

function parseQueryInteger(
  value: unknown,
  field: string,
  fallback: number,
  options: { min: number; max?: number } = { min: 0 },
): number {
  if (value === undefined || value === '') return fallback
  const raw = typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
  if (!/^\d+$/.test(raw)) {
    throw new ApiError(400, 'DATOS_INVALIDOS', `El ${field} no es válido`)
  }
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed) || parsed < options.min || (options.max !== undefined && parsed > options.max)) {
    throw new ApiError(400, 'DATOS_INVALIDOS', `El ${field} no es válido`)
  }
  return parsed
}

async function resolveDispositivoId(
  exec: Pick<Db, 'select' | 'insert'>,
  user: { sub: string; rol: string; usuario: string; dispositivoId?: string },
): Promise<string> {
  if (user.dispositivoId && isUuid(user.dispositivoId)) {
    const [found] = await exec
      .select({ id: dispositivo.id })
      .from(dispositivo)
      .where(eq(dispositivo.id, user.dispositivoId))
      .limit(1)
    if (found) return found.id
  }
  const [existing] = await exec
    .select({ id: dispositivo.id })
    .from(dispositivo)
    .where(eq(dispositivo.usuarioId, user.sub))
    .limit(1)
  if (existing) return existing.id
  const [created] = await exec
    .insert(dispositivo)
    .values({
      nombre: user.usuario,
      tipo: user.rol === 'jefe' ? 'movil' : 'escritorio',
      usuarioId: user.sub,
    })
    .returning({ id: dispositivo.id })
  if (!created) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
  return created.id
}

function pushError(error: unknown): { code: string; message: string } {
  if (error instanceof ApiError) return { code: error.code, message: error.message }
  if (isUniqueViolation(error)) {
    return { code: 'CONFLICTO', message: 'Ya existe un registro con esos datos' }
  }
  if (isPgError(error, '23514') || isPgError(error, '23503') || isPgError(error, '22P02')) {
    return { code: 'DATOS_INVALIDOS', message: 'Los datos enviados no son válidos' }
  }
  return { code: 'ERROR_INTERNO', message: 'Error interno del servidor' }
}

export function registerSyncRoutes(app: FastifyInstance, deps: SyncRoutesDeps): void {
  const { db } = deps

  app.post(
    '/api/v1/sync/push',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const body = requireBody(request.body)
      if (!Array.isArray(body.operaciones)) {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar las operaciones a sincronizar')
      }
      if (body.operaciones.length > MAX_PUSH_BATCH) {
        throw new ApiError(
          400,
          'DATOS_INVALIDOS',
          `El lote de sincronización admite hasta ${MAX_PUSH_BATCH} operaciones`,
        )
      }
      let opIds: Array<string | null> = []
      if (body.opIds !== undefined) {
        if (!Array.isArray(body.opIds) || body.opIds.length > MAX_PUSH_BATCH) {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'Los identificadores de operación no son válidos')
        }
        for (const value of body.opIds) {
          if (typeof value !== 'string' || value.trim() === '') {
            throw new ApiError(400, 'DATOS_INVALIDOS', 'Los identificadores de operación no son válidos')
          }
        }
        opIds = body.opIds.map((value) => (value as string).trim())
      }

      const ctx: WriteContext = {
        usuarioId: request.user.sub,
        dispositivoId: request.user.dispositivoId ?? null,
      }
      const results: Array<Record<string, unknown>> = []

      for (let index = 0; index < body.operaciones.length; index += 1) {
        const rawOp: unknown = body.operaciones[index]
        const fallbackOpId = opIds[index] ?? null
        if (!isRecord(rawOp)) {
          results.push({
            opId: fallbackOpId,
            entidad: '',
            entidadId: null,
            status: 'error',
            estado: 'error',
            ok: false,
            code: 'DATOS_INVALIDOS',
            message: 'La operación de sincronización no es válida',
          })
          continue
        }

        const payload = rawOp.payload
        const entidad =
          typeof rawOp.entidad === 'string'
            ? rawOp.entidad.trim()
            : typeof rawOp.entity === 'string'
              ? rawOp.entity.trim()
              : ''
        const operacion =
          typeof rawOp.operacion === 'string'
            ? rawOp.operacion.trim()
            : typeof rawOp.operation === 'string'
              ? rawOp.operation.trim()
              : ''
        const rawEntidadId =
          rawOp.entidadId ?? rawOp.entidad_id ?? (isRecord(payload) ? payload.id : undefined)
        const entidadId = typeof rawEntidadId === 'string' ? rawEntidadId : null
        const explicitOpId =
          typeof rawOp.opId === 'string'
            ? rawOp.opId
            : typeof rawOp.op_id === 'string'
              ? rawOp.op_id
              : null
        const opId =
          explicitOpId ?? fallbackOpId ?? (typeof rawOp.id === 'string' ? rawOp.id : null)
        const creadoEn =
          typeof rawOp.creadoEn === 'string'
            ? rawOp.creadoEn
            : typeof rawOp.creado_en === 'string'
              ? rawOp.creado_en
              : undefined

        if (!entidad || !operacion) {
          results.push({
            opId,
            entidad,
            entidadId,
            status: 'error',
            estado: 'error',
            ok: false,
            code: 'DATOS_INVALIDOS',
            message: 'La operación de sincronización no es válida',
          })
          continue
        }

        try {
          const applied = await db.transaction((tx) =>
            applySyncOperation(
              tx,
              {
                entidad,
                ...(entidadId ? { entidadId } : {}),
                operacion,
                payload,
                ...(creadoEn ? { creadoEn } : {}),
              },
              ctx,
            ),
          )
          results.push({
            opId,
            entidad,
            entidadId: applied.entidadId,
            status: 'ok',
            estado: 'ok',
            ok: true,
          })
        } catch (error) {
          const mapped = pushError(error)
          if (mapped.code === 'ERROR_INTERNO') request.log.error(error)
          results.push({
            opId,
            entidad,
            entidadId,
            status: 'error',
            estado: 'error',
            ok: false,
            code: mapped.code,
            message: mapped.message,
          })
        }
      }

      if (request.user.dispositivoId && isUuid(request.user.dispositivoId)) {
        await db
          .update(dispositivo)
          .set({ ultimaSync: new Date() })
          .where(eq(dispositivo.id, request.user.dispositivoId))
      }

      const aplicadas = results.filter((result) => result.ok === true).length
      return reply.code(200).send({
        resultados: results,
        results,
        total: results.length,
        aplicadas,
        fallidas: results.length - aplicadas,
      })
    },
  )

  app.get(
    '/api/v1/sync/pull',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const query = isRecord(request.query) ? request.query : {}
      const cursor = parseQueryInteger(query.cursor, 'cursor', 0, { min: 0 })
      const limit = parseQueryInteger(query.limit, 'límite', DEFAULT_PULL_LIMIT, {
        min: 1,
        max: 1000,
      })

      const rows = await db
        .select()
        .from(cambio)
        .where(gt(cambio.seq, cursor))
        .orderBy(asc(cambio.seq))
        .limit(limit + 1)
      const hasMore = rows.length > limit
      const page = hasMore ? rows.slice(0, limit) : rows
      const newCursor = page.length > 0 ? page[page.length - 1]!.seq : cursor

      if (request.user.dispositivoId && isUuid(request.user.dispositivoId)) {
        await db
          .update(dispositivo)
          .set({ ultimaSync: new Date() })
          .where(eq(dispositivo.id, request.user.dispositivoId))
      }

      return reply.code(200).send({
        cambios: page.map((row) => ({
          seq: row.seq,
          entidad: row.entidad,
          entidadId: row.entidadId,
          operacion: row.operacion,
          payload: row.payload,
          serverTs: row.serverTs.toISOString(),
        })),
        cursor: newCursor,
        hayMas: hasMore,
      })
    },
  )

  app.post(
    '/api/v1/sync/numero',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const body = requireBody(request.body)
      const serieRaw = body.serie
      if (serieRaw !== 'C' && serieRaw !== 'T' && serieRaw !== 'V') {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'La serie debe ser C, T o V')
      }
      const serie = serieRaw
      const cantidad = body.cantidad
      if (typeof cantidad !== 'number' || !Number.isInteger(cantidad) || cantidad <= 0) {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'La cantidad debe ser un entero positivo')
      }
      const key = SERIE_KEY[serie]

      const range = await db.transaction(async (tx) => {
        const dispositivoId = await resolveDispositivoId(tx, request.user)
        const [paramRow] = await tx
          .select()
          .from(parametro)
          .where(eq(parametro.clave, 'numeracion'))
          .for('update')
        const raw = paramRow && isRecord(paramRow.valor) ? paramRow.valor : {}
        const currentCounter =
          typeof raw[key] === 'number' && Number.isInteger(raw[key]) ? (raw[key] as number) : 1

        const [maxRow] = await tx
          .select({ max: sql<number>`coalesce(max(${rangoNumeracion.hasta}), 0)` })
          .from(rangoNumeracion)
          .where(eq(rangoNumeracion.serie, serie))
        const maxHasta = Number(maxRow?.max ?? 0)

        const desde = Math.max(1, currentCounter, maxHasta + 1)
        const hasta = desde + cantidad - 1
        if (!Number.isSafeInteger(hasta) || hasta > 2_147_483_647) {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'La cantidad de números solicitada es demasiado grande')
        }

        await tx.insert(rangoNumeracion).values({
          serie,
          dispositivoId,
          desde,
          hasta,
          siguiente: desde,
        })

        const nextValor = { ...raw, [key]: hasta + 1 }
        if (paramRow) {
          await tx
            .update(parametro)
            .set({ valor: nextValor })
            .where(eq(parametro.clave, 'numeracion'))
        } else {
          await tx.insert(parametro).values({ clave: 'numeracion', valor: nextValor })
        }

        return { desde, hasta }
      })

      return reply.code(200).send(range)
    },
  )
}
