import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import type { Db } from '../src/db/db.js'
import { createTestDatabase, type TestDatabase } from './helpers/db.js'
import {
  authHeader,
  createUser,
  loginAs,
  prepareDatabase,
  type LoginBody,
} from './helpers/fixtures.js'

interface MaterialDto {
  id: string
  nombre: string
}

interface ProveedorDto {
  id: string
}

interface ComprobanteDto {
  id: string
}

interface AdjuntoDto {
  id: string
  comprobanteId: string
  tipo: string
  nombre: string
  mime: string
  tamano: number
  sha256: string
  claveStorage: string
  subidoPor: string | null
  subidoEn: string
}

interface MultipartFilePart {
  fieldname?: string
  filename: string
  contentType: string
  content: Buffer
}

interface CambioDto {
  seq: number
  entidad: string
  entidadId: string
  operacion: string
  payload: Record<string, unknown>
}

const FECHA_COMPRA = '2026-12-01T15:00:00.000Z'
const MAX_BYTES = 10 * 1024 * 1024

function buildMultipart(
  fields: Record<string, string>,
  file: MultipartFilePart,
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = `----sistema-adjuntos-${randomUUID()}`
  const chunks: Buffer[] = []
  const push = (value: string | Buffer): void => {
    chunks.push(typeof value === 'string' ? Buffer.from(value, 'utf8') : value)
  }
  for (const [name, value] of Object.entries(fields)) {
    push(`--${boundary}\r\n`)
    push(`Content-Disposition: form-data; name="${name}"\r\n\r\n`)
    push(`${value}\r\n`)
  }
  const fieldname = file.fieldname ?? 'file'
  push(`--${boundary}\r\n`)
  push(`Content-Disposition: form-data; name="${fieldname}"; filename="${file.filename}"\r\n`)
  push(`Content-Type: ${file.contentType}\r\n\r\n`)
  push(file.content)
  push(`\r\n--${boundary}--\r\n`)
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  }
}

describe('attachments endpoints (T1-T5)', () => {
  let ctx: TestDatabase
  let db: Db
  let app: FastifyInstance
  let attachmentsDir: string
  let operadora: LoginBody
  let jefe: LoginBody
  let admin: LoginBody
  let compraId: string
  let cursorBeforeUpload: number

  async function upload(
    token: string,
    fields: Record<string, string>,
    file: MultipartFilePart,
  ) {
    const { payload, headers } = buildMultipart(fields, file)
    return app.inject({
      method: 'POST',
      url: '/api/v1/adjuntos',
      headers: { ...headers, ...authHeader(token) },
      payload,
    })
  }

  async function listAttachments(comprobanteId: string, token = operadora.accessToken) {
    return app.inject({
      method: 'GET',
      url: `/api/v1/adjuntos?comprobanteId=${comprobanteId}`,
      headers: authHeader(token),
    })
  }

  async function diskFileCount(): Promise<number> {
    return (await readdir(attachmentsDir)).length
  }

  beforeAll(async () => {
    ctx = await createTestDatabase()
    db = await prepareDatabase(ctx)
    attachmentsDir = await mkdtemp(path.join(os.tmpdir(), 'sistema-adjuntos-'))
    app = buildApp(
      { pool: ctx.pool, attachments: { directory: attachmentsDir } },
      { logger: false },
    )

    await createUser(db, { usuario: 'mostrador', rol: 'operadora' })
    await createUser(db, { usuario: 'socio', rol: 'jefe' })
    await createUser(db, { usuario: 'admin1', rol: 'admin' })
    operadora = await loginAs(app, 'mostrador')
    jefe = await loginAs(app, 'socio')
    admin = await loginAs(app, 'admin1')

    const materialesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/materiales',
      headers: authHeader(operadora.accessToken),
    })
    expect(materialesRes.statusCode).toBe(200)
    const material = materialesRes
      .json<MaterialDto[]>()
      .find((item) => item.nombre === 'Cobre No. 2')
    if (!material) throw new Error('Falta Cobre No. 2 en el seed')

    const proveedorRes = await app.inject({
      method: 'POST',
      url: '/api/v1/proveedores',
      headers: authHeader(operadora.accessToken),
      payload: { nombre: 'Rosa Adjuntos' },
    })
    expect(proveedorRes.statusCode).toBe(201)
    const proveedor = proveedorRes.json<ProveedorDto>()

    const compraRes = await app.inject({
      method: 'POST',
      url: '/api/v1/compras',
      headers: authHeader(operadora.accessToken),
      payload: {
        id: '00000000-0000-4000-8000-000000000901',
        fecha: FECHA_COMPRA,
        proveedorId: proveedor.id,
        items: [
          {
            materialId: material.id,
            precioCentavos: 1100,
            pesadas: [{ peso: 10, tara: 0 }],
          },
        ],
      },
    })
    expect(compraRes.statusCode).toBe(201)
    compraId = compraRes.json<ComprobanteDto>().id

    const { rows } = await ctx.pool.query<{ max: number }>(
      'select coalesce(max(seq), 0)::int as max from cambio',
    )
    cursorBeforeUpload = rows[0]?.max ?? 0
  })

  afterAll(async () => {
    await app.close()
    await ctx.close()
    await rm(attachmentsDir, { recursive: true, force: true })
  })

  it('sube un adjunto válido, lo guarda por uuid + sha256 y lo lista/descarga igual', async () => {
    const content = Buffer.from('contenido-foto-firmada', 'utf8')
    const sha256 = createHash('sha256').update(content).digest('hex')

    const res = await upload(
      operadora.accessToken,
      { comprobanteId: compraId, tipo: 'foto' },
      { filename: 'comprobante firmado.jpg', contentType: 'image/jpeg', content },
    )
    expect(res.statusCode).toBe(201)
    const body = res.json<AdjuntoDto>()
    expect(body).toMatchObject({
      comprobanteId: compraId,
      tipo: 'foto',
      nombre: 'comprobante firmado.jpg',
      mime: 'image/jpeg',
      tamano: content.length,
      sha256,
      claveStorage: `${body.id}-${sha256}`,
      subidoPor: operadora.usuario.id,
    })
    expect(typeof body.id).toBe('string')
    expect(Number.isNaN(Date.parse(body.subidoEn))).toBe(false)

    const stored = await readFile(path.join(attachmentsDir, body.claveStorage))
    expect(stored.equals(content)).toBe(true)
    expect(body.claveStorage).toContain(body.id)
    expect(body.claveStorage).toContain(sha256)

    for (const session of [operadora, jefe, admin]) {
      const list = await listAttachments(compraId, session.accessToken)
      expect(list.statusCode, session.usuario.rol).toBe(200)
      expect(
        list.json<AdjuntoDto[]>().some((item) => item.id === body.id),
        session.usuario.rol,
      ).toBe(true)

      const download = await app.inject({
        method: 'GET',
        url: `/api/v1/adjuntos/${body.id}`,
        headers: authHeader(session.accessToken),
      })
      expect(download.statusCode, session.usuario.rol).toBe(200)
      expect(download.headers['content-type'], session.usuario.rol).toContain('image/jpeg')
      expect(download.headers['content-disposition'], session.usuario.rol).toContain(
        'comprobante firmado.jpg',
      )
      expect(download.rawPayload.equals(content), session.usuario.rol).toBe(true)
    }

    const pull = await app.inject({
      method: 'GET',
      url: `/api/v1/sync/pull?cursor=${cursorBeforeUpload}`,
      headers: authHeader(jefe.accessToken),
    })
    expect(pull.statusCode).toBe(200)
    const changes = pull.json<{ cambios: CambioDto[] }>().cambios
    const cambio = changes.find(
      (item) => item.entidad === 'adjunto' && item.entidadId === body.id,
    )
    expect(cambio).toMatchObject({
      entidad: 'adjunto',
      entidadId: body.id,
      operacion: 'upsert',
      payload: { id: body.id, comprobanteId: compraId, sha256 },
    })
  })

  it('admin también puede subir un PDF', async () => {
    const content = Buffer.from('%PDF-1.4 factura de prueba', 'utf8')
    const res = await upload(
      admin.accessToken,
      { comprobanteId: compraId, tipo: 'pdf' },
      { filename: 'factura-00001.pdf', contentType: 'application/pdf', content },
    )
    expect(res.statusCode).toBe(201)
    expect(res.json<AdjuntoDto>()).toMatchObject({
      tipo: 'pdf',
      nombre: 'factura-00001.pdf',
      mime: 'application/pdf',
      tamano: content.length,
      subidoPor: admin.usuario.id,
    })
  })

  it('rechaza un mime no permitido y deja la base y el disco sin cambios', async () => {
    const beforeList = await listAttachments(compraId)
    const beforeFiles = await diskFileCount()
    const beforeCount = beforeList.json<AdjuntoDto[]>().length

    const res = await upload(
      operadora.accessToken,
      { comprobanteId: compraId, tipo: 'foto' },
      {
        filename: 'nota.txt',
        contentType: 'text/plain',
        content: Buffer.from('no es una imagen', 'utf8'),
      },
    )
    expect(res.statusCode).toBe(400)
    expect(res.json()).toEqual({
      code: 'MIME_NO_PERMITIDO',
      message: 'Solo se permiten archivos jpg, png, webp o pdf',
    })

    const badType = await upload(
      operadora.accessToken,
      { comprobanteId: compraId, tipo: 'otro' },
      {
        filename: 'foto.png',
        contentType: 'image/png',
        content: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      },
    )
    expect(badType.statusCode).toBe(400)
    expect(badType.json()).toEqual({
      code: 'TIPO_INVALIDO',
      message: 'El tipo de adjunto debe ser foto, pdf o excel',
    })

    const afterList = await listAttachments(compraId)
    expect(afterList.json<AdjuntoDto[]>()).toHaveLength(beforeCount)
    expect(await diskFileCount()).toBe(beforeFiles)
  })

  it('acepta exactamente 10 MB y rechaza un byte más', async () => {
    const maxContent = Buffer.alloc(MAX_BYTES, 0x61)
    const accepted = await upload(
      operadora.accessToken,
      { comprobanteId: compraId, tipo: 'foto' },
      { filename: 'limite.png', contentType: 'image/png', content: maxContent },
    )
    expect(accepted.statusCode).toBe(201)
    expect(accepted.json<AdjuntoDto>().tamano).toBe(MAX_BYTES)

    const beforeList = await listAttachments(compraId)
    const beforeFiles = await diskFileCount()
    const beforeCount = beforeList.json<AdjuntoDto[]>().length

    const tooLarge = await upload(
      operadora.accessToken,
      { comprobanteId: compraId, tipo: 'foto' },
      {
        filename: 'demasiado.png',
        contentType: 'image/png',
        content: Buffer.alloc(MAX_BYTES + 1, 0x62),
      },
    )
    expect(tooLarge.statusCode).toBe(413)
    expect(tooLarge.json()).toEqual({
      code: 'ARCHIVO_DEMASIADO_GRANDE',
      message: 'El archivo supera el tamaño máximo de 10 MB',
    })

    const afterList = await listAttachments(compraId)
    expect(afterList.json<AdjuntoDto[]>()).toHaveLength(beforeCount)
    expect(await diskFileCount()).toBe(beforeFiles)
  })

  it('rechaza un comprobante inexistente sin escribir archivo', async () => {
    const beforeFiles = await diskFileCount()
    const res = await upload(
      operadora.accessToken,
      { comprobanteId: '00000000-0000-4000-8000-000000000999', tipo: 'foto' },
      {
        filename: 'huérfano.webp',
        contentType: 'image/webp',
        content: Buffer.from('RIFF....WEBP', 'utf8'),
      },
    )
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({
      code: 'COMPROBANTE_NO_ENCONTRADO',
      message: 'No se encontró el comprobante',
    })
    expect(await diskFileCount()).toBe(beforeFiles)
  })

  it('el jefe no puede subir (403) y las rutas exigen autenticación (401)', async () => {
    const beforeList = await listAttachments(compraId)
    const beforeFiles = await diskFileCount()
    const beforeCount = beforeList.json<AdjuntoDto[]>().length

    const denied = await upload(
      jefe.accessToken,
      { comprobanteId: compraId, tipo: 'foto' },
      {
        filename: 'foto-jefe.png',
        contentType: 'image/png',
        content: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      },
    )
    expect(denied.statusCode).toBe(403)
    expect(denied.json()).toEqual({
      code: 'NO_AUTORIZADO',
      message: 'No tiene permiso para realizar esta acción',
    })

    const anonymousUpload = await upload(
      '',
      { comprobanteId: compraId, tipo: 'foto' },
      {
        filename: 'foto.png',
        contentType: 'image/png',
        content: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      },
    )
    expect(anonymousUpload.statusCode).toBe(401)
    expect(anonymousUpload.json()).toMatchObject({ code: 'NO_AUTENTICADO' })

    const anonymousList = await app.inject({
      method: 'GET',
      url: `/api/v1/adjuntos?comprobanteId=${compraId}`,
    })
    expect(anonymousList.statusCode).toBe(401)

    const lastList = await listAttachments(compraId)
    const existingId = lastList.json<AdjuntoDto[]>()[0]?.id ?? '00000000-0000-4000-8000-000000000901'
    const anonymousDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/adjuntos/${existingId}`,
    })
    expect(anonymousDownload.statusCode).toBe(401)

    const afterList = await listAttachments(compraId)
    expect(afterList.json<AdjuntoDto[]>()).toHaveLength(beforeCount)
    expect(await diskFileCount()).toBe(beforeFiles)
  })
})
