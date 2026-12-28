import type { FastifyInstance } from 'fastify'

/** Business/API error rendered with the single `{ code, message, detalles? }` envelope. */
export class ApiError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly detalles: unknown

  constructor(statusCode: number, code: string, message: string, detalles?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.detalles = detalles
  }
}

export function isPgError(error: unknown, code: string): boolean {
  let current: unknown = error
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current && (current as { code?: unknown }).code === code) return true
    if ('cause' in current) {
      current = (current as { cause?: unknown }).cause
      continue
    }
    break
  }
  return false
}

export function isUniqueViolation(error: unknown): boolean {
  return isPgError(error, '23505')
}

export function registerErrorEnvelope(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ code: 'NO_ENCONTRADO', message: 'Recurso no encontrado' })
  })

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      const body: { code: string; message: string; detalles?: unknown } = {
        code: error.code,
        message: error.message,
      }
      if (error.detalles !== undefined) body.detalles = error.detalles
      return reply.code(error.statusCode).send(body)
    }

    if (isUniqueViolation(error)) {
      return reply
        .code(409)
        .send({ code: 'CONFLICTO', message: 'Ya existe un registro con esos datos' })
    }
    if (isPgError(error, '23514') || isPgError(error, '23503') || isPgError(error, '22P02')) {
      return reply
        .code(400)
        .send({ code: 'DATOS_INVALIDOS', message: 'Los datos enviados no son válidos' })
    }

    const fastifyError =
      typeof error === 'object' && error !== null
        ? (error as { statusCode?: unknown; validation?: unknown })
        : {}
    const statusCode =
      typeof fastifyError.statusCode === 'number' ? fastifyError.statusCode : 500
    if (fastifyError.validation) {
      return reply.code(400).send({
        code: 'DATOS_INVALIDOS',
        message: 'Los datos enviados no son válidos',
        detalles: fastifyError.validation,
      })
    }
    if (statusCode === 400) {
      return reply.code(400).send({ code: 'SOLICITUD_INVALIDA', message: 'La solicitud no es válida' })
    }
    if (statusCode === 401) {
      return reply
        .code(401)
        .send({ code: 'NO_AUTENTICADO', message: 'Debe iniciar sesión para continuar' })
    }
    if (statusCode === 404) {
      return reply.code(404).send({ code: 'NO_ENCONTRADO', message: 'Recurso no encontrado' })
    }
    if (statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({ code: 'SOLICITUD_INVALIDA', message: 'La solicitud no es válida' })
    }

    request.log.error(error)
    return reply.code(500).send({ code: 'ERROR_INTERNO', message: 'Error interno del servidor' })
  })
}
