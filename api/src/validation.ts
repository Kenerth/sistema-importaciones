/**
 * Minimal local guards for request bodies and query strings.
 *
 * The shared Zod validators from `packages/shared` replace this module once that lane lands;
 * route handlers only call these helpers, so the swap stays local to validation.
 */
import { ApiError } from './errors.js'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function requireBody(body: unknown): Record<string, unknown> {
  if (!isRecord(body)) {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'El cuerpo de la solicitud es obligatorio')
  }
  return body
}

export function requireString(
  record: Record<string, unknown>,
  key: string,
  message: string,
  options: { trim?: boolean } = {},
): string {
  const value = record[key]
  if (typeof value !== 'string') {
    throw new ApiError(400, 'DATOS_INVALIDOS', message)
  }
  const normalized = options.trim === false ? value : value.trim()
  if (normalized === '') {
    throw new ApiError(400, 'DATOS_INVALIDOS', message)
  }
  return normalized
}

export function optionalString(
  record: Record<string, unknown>,
  key: string,
  message: string,
): string | null | undefined {
  if (!(key in record) || record[key] === undefined) return undefined
  const value = record[key]
  if (value === null) return null
  if (typeof value !== 'string') {
    throw new ApiError(400, 'DATOS_INVALIDOS', message)
  }
  return value.trim()
}

export function requireNonNegativeInteger(
  record: Record<string, unknown>,
  key: string,
  message: string,
): number {
  const value = record[key]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ApiError(400, 'DATOS_INVALIDOS', message)
  }
  return value
}

export function optionalNonNegativeInteger(
  record: Record<string, unknown>,
  key: string,
  message: string,
): number | undefined {
  if (!(key in record) || record[key] === undefined) return undefined
  return requireNonNegativeInteger(record, key, message)
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

export function requireUuid(
  record: Record<string, unknown>,
  key: string,
  message: string,
): string {
  const value = requireString(record, key, message)
  if (!isUuid(value)) {
    throw new ApiError(400, 'ID_INVALIDO', message)
  }
  return value
}

export function optionalUuid(
  value: unknown,
  message: string,
): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !isUuid(value)) {
    throw new ApiError(400, 'ID_INVALIDO', message)
  }
  return value
}

export function requirePathUuid(value: unknown, message: string): string {
  if (typeof value !== 'string' || !isUuid(value)) {
    throw new ApiError(400, 'ID_INVALIDO', message)
  }
  return value
}
