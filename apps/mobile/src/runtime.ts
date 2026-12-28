import { ApiClient, resolveApiBaseUrl } from './api/client'
import { SecureTokenStorage } from './api/tokenStorage'
import { SqliteCacheDriver } from './db/sqliteDriver'
import { OfflineStore } from './lib/cache'
import { SyncEngine } from './lib/sync'

export interface MobileRuntime {
  api: ApiClient
  store: OfflineStore
  engine: SyncEngine
}

export function createMobileRuntime(): MobileRuntime {
  const tokenStorage = new SecureTokenStorage()
  const api = new ApiClient({ baseUrl: resolveApiBaseUrl(), tokenStorage })
  const store = new OfflineStore(new SqliteCacheDriver())
  const engine = new SyncEngine({ api, store })
  return { api, store, engine }
}
