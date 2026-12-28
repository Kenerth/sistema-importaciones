import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { AttachmentsConfig } from '../config.js'
import type { Db } from '../db/db.js'
import { ApiError } from '../errors.js'
import { ALL_ROLES, DESKTOP_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import {
  createAttachment,
  findAttachmentById,
  listAttachmentsByComprobante,
  readAttachmentContent,
} from '../services/attachments.js'
import { isRecord, isUuid, requirePathUuid } from '../validation.js'

export interface AttachmentRoutesDeps {
  db: Db
  attachments: AttachmentsConfig
}

interface ParsedUpload {
  comprobanteId?: string
  tipo?: string
  file?: { buffer: Buffer; filename: string; mimetype: string }
}

function mapMultipartError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : ''
  if (code === 'FST_REQ_FILE_TOO_LARGE') {
    return new ApiError(
      413,
      'ARCHIVO_DEMASIADO_GRANDE',
      'El archivo supera el tamaño máximo de 10 MB',
    )
  }
  if (code.startsWith('FST_')) {
    return new ApiError(400, 'DATOS_INVALIDOS', 'La solicitud multipart no es válida')
  }
  return null
}

async function parseUpload(request: FastifyRequest): Promise<ParsedUpload> {
  if (!request.isMultipart()) {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe enviar el archivo como multipart/form-data')
  }

  const parsed: ParsedUpload = {}
  try {
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        if (parsed.file) {
          part.file.resume()
          throw new ApiError(400, 'DATOS_INVALIDOS', 'Solo se permite un archivo por adjunto')
        }
        const buffer = await part.toBuffer()
        parsed.file = { buffer, filename: part.filename, mimetype: part.mimetype }
      } else {
        if (part.valueTruncated) {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'Los campos del adjunto no son válidos')
        }
        if (typeof part.value === 'string') {
          if (part.fieldname === 'comprobanteId') parsed.comprobanteId = part.value.trim()
          else if (part.fieldname === 'tipo') parsed.tipo = part.value.trim()
        }
      }
    }
  } catch (error) {
    const mapped = mapMultipartError(error)
    if (mapped) throw mapped
    throw error
  }
  return parsed
}

function contentDisposition(nombre: string): string {
  const fallback = nombre.replace(/[\r\n"]/g, '_').replace(/[^\x20-\x7E]/g, '_')
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(nombre)}`
}

export function registerAttachmentRoutes(
  app: FastifyInstance,
  deps: AttachmentRoutesDeps,
): void {
  const { db, attachments } = deps

  app.post(
    '/api/v1/adjuntos',
    { preHandler: requireRole(...DESKTOP_ROLES) },
    async (request, reply) => {
      const parsed = await parseUpload(request)
      if (!parsed.file) {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe adjuntar un archivo')
      }
      if (!parsed.comprobanteId) {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar el comprobante del adjunto')
      }
      if (!isUuid(parsed.comprobanteId)) {
        throw new ApiError(400, 'ID_INVALIDO', 'El identificador del comprobante no es válido')
      }
      if (!parsed.tipo) {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar el tipo de adjunto')
      }

      const row = await createAttachment(
        db,
        attachments,
        {
          comprobanteId: parsed.comprobanteId,
          tipo: parsed.tipo,
          nombre: parsed.file.filename,
          mime: parsed.file.mimetype,
          content: parsed.file.buffer,
        },
        { usuarioId: request.user.sub, dispositivoId: request.user.dispositivoId ?? null },
      )
      return reply.code(201).send(row)
    },
  )

  app.get(
    '/api/v1/adjuntos',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const query = isRecord(request.query) ? request.query : {}
      const raw = query.comprobanteId
      if (typeof raw !== 'string' || raw.trim() === '') {
        throw new ApiError(400, 'DATOS_INVALIDOS', 'Debe indicar el comprobante')
      }
      const comprobanteId = raw.trim()
      if (!isUuid(comprobanteId)) {
        throw new ApiError(400, 'ID_INVALIDO', 'El identificador del comprobante no es válido')
      }
      const rows = await listAttachmentsByComprobante(db, comprobanteId)
      return reply.code(200).send(rows)
    },
  )

  app.get(
    '/api/v1/adjuntos/:id',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const params = isRecord(request.params) ? request.params : {}
      const id = requirePathUuid(params.id, 'El identificador del adjunto no es válido')
      const row = await findAttachmentById(db, id)
      if (!row) {
        throw new ApiError(404, 'ADJUNTO_NO_ENCONTRADO', 'No se encontró el adjunto')
      }
      const content = await readAttachmentContent(attachments, row)
      reply.header('content-disposition', contentDisposition(row.nombre))
      reply.header('content-type', row.mime)
      return reply.code(200).send(content)
    },
  )
}
