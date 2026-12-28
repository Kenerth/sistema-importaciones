import { hash, verify, type Options } from '@node-rs/argon2'

// Algorithm.Argon2id is numeric value 2 in @node-rs/argon2's const enum.
const ARGON2ID: Options = { algorithm: 2 }

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2ID)
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password, ARGON2ID)
  } catch {
    return false
  }
}
