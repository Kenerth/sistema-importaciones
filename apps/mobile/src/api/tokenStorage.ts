import * as SecureStore from 'expo-secure-store'
import type { UsuarioDto } from './types'

export interface SessionTokens {
  accessToken: string
  refreshToken: string
  usuario: UsuarioDto
}

export interface TokenStorage {
  load(): Promise<SessionTokens | null>
  save(tokens: SessionTokens): Promise<void>
  clear(): Promise<void>
}

const SESSION_KEY = 'sistema.mobile.session'

function parseSession(raw: string): SessionTokens | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SessionTokens> | null
    if (!parsed || typeof parsed !== 'object') return null
    if (typeof parsed.accessToken !== 'string' || parsed.accessToken.trim() === '') return null
    if (typeof parsed.refreshToken !== 'string' || parsed.refreshToken.trim() === '') return null
    if (!parsed.usuario || typeof parsed.usuario !== 'object') return null
    if (typeof parsed.usuario.id !== 'string' || typeof parsed.usuario.rol !== 'string') return null
    return parsed as SessionTokens
  } catch {
    return null
  }
}

/** Persists the session tokens encrypted at rest through expo-secure-store. */
export class SecureTokenStorage implements TokenStorage {
  async load(): Promise<SessionTokens | null> {
    const raw = await SecureStore.getItemAsync(SESSION_KEY)
    return raw ? parseSession(raw) : null
  }

  async save(tokens: SessionTokens): Promise<void> {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(tokens))
  }

  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(SESSION_KEY)
  }
}
