import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { asc, eq } from 'drizzle-orm'
import type { AttachmentsConfig } from '../config.js'
import type { Db } from '../db/db.js'
import { adjunto, comprobante } from '../db/schema.js'
import { ApiError } from '../errors.js'
import { recordCambio, type WriteContext } from './writes.js'

export const ATTACHMENT_TYPES = ['foto', 'pdf', 'excel'] as const
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number]

export const ALLOWED_ATTACHMENT_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const

export type AttachmentRow = typeof adjunto.$inferSelect

export interface CreateAttachmentInput {
  comprobanteId: string
  tipo: string
  nombre: string
  mime: string
  content: Buffer
}

function isAttachmentType(value: string): value is AttachmentType {
  return (ATTACHMENT_TYPES as readonly string[]).includes(value)
}

function normalizeMime(value: string): string {
  return value.split(';')[0]?.trim().toLowerCase() ?? ''
}

function resolveStoragePath(directory: string, storageKey: string): string {
  const root = path.resolve(directory)
  const target = path.resolve(root, storageKey)
  if (!target.startsWith(root + path.sep)) {
    throw new ApiError(500, 'ERROR_INTERNO', 'Clave de almacenamiento inválida')
  }
  return target
}

/**
 * Stores the binary on local disk (file name = uuid + sha256) and records the `adjunto`
 * row plus its `cambio` entry in the same database transaction. If the transaction fails,
 * the stored file is removed so no orphan remains.
 */
export async function createAttachment(
  db: Db,
  config: AttachmentsConfig,
  input: CreateAttachmentInput,
  ctx: WriteContext,
): Promise<AttachmentRow> {
  const tipo = input.tipo.trim()
  if (!isAttachmentType(tipo)) {
    throw new ApiError(400, 'TIPO_INVALIDO', 'El tipo de adjunto debe ser foto, pdf o excel')
  }

  const mime = normalizeMime(input.mime)
  if (!(ALLOWED_ATTACHMENT_MIMES as readonly string[]).includes(mime)) {
    throw new ApiError(
      400,
      'MIME_NO_PERMITIDO',
      'Solo se permiten archivos jpg, png, webp o pdf',
    )
  }

  if (input.content.length > config.maxBytes) {
    throw new ApiError(
      413,
      'ARCHIVO_DEMASIADO_GRANDE',
      'El archivo supera el tamaño máximo de 10 MB',
    )
  }

  const [found] = await db
    .select({ id: comprobante.id })
    .from(comprobante)
    .where(eq(comprobante.id, input.comprobanteId))
    .limit(1)
  if (!found) {
    throw new ApiError(404, 'COMPROBANTE_NO_ENCONTRADO', 'No se encontró el comprobante')
  }

  const id = randomUUID()
  const sha256 = createHash('sha256').update(input.content).digest('hex')
  const storageKey = `${id}-${sha256}`
  const nombre = input.nombre.trim() !== '' ? input.nombre.trim() : 'adjunto'
  const filePath = resolveStoragePath(config.directory, storageKey)

  await mkdir(config.directory, { recursive: true })
  await writeFile(filePath, input.content, { flag: 'wx' })

  try {
    const row = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(adjunto)
        .values({
          id,
          comprobanteId: input.comprobanteId,
          tipo,
          nombre,
          mime,
          tamano: input.content.length,
          sha256,
          claveStorage: storageKey,
          subidoPor: ctx.usuarioId,
        })
        .returning()
      if (!inserted) throw new ApiError(500, 'ERROR_INTERNO', 'Error interno del servidor')
      await recordCambio(tx, {
        entidad: 'adjunto',
        entidadId: inserted.id,
        payload: inserted,
      })
      return inserted
    })
    return row
  } catch (error) {
    await unlink(filePath).catch(() => undefined)
    throw error
  }
}

export async function findAttachmentById(
  db: Db,
  id: string,
): Promise<AttachmentRow | null> {
  const [row] = await db.select().from(adjunto).where(eq(adjunto.id, id)).limit(1)
  return row ?? null
}

export async function listAttachmentsByComprobante(
  db: Db,
  comprobanteId: string,
): Promise<AttachmentRow[]> {
  return db
    .select()
    .from(adjunto)
    .where(eq(adjunto.comprobanteId, comprobanteId))
    .orderBy(asc(adjunto.subidoEn), asc(adjunto.id))
}

export async function readAttachmentContent(
  config: AttachmentsConfig,
  row: AttachmentRow,
): Promise<Buffer> {
  const filePath = resolveStoragePath(config.directory, row.claveStorage)
  try {
    return await readFile(filePath)
  } catch {
    throw new ApiError(500, 'ERROR_INTERNO', 'No se pudo leer el adjunto')
  }
}
