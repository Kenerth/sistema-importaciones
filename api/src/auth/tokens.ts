import { createHash, randomBytes } from 'node:crypto'

export function createRefreshTokenValue(): string {
  return randomBytes(32).toString('base64url')
}

/** Refresh tokens are opaque secrets; only their SHA-256 hash is persisted. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
