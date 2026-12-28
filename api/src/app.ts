import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify'
import fastifyJwt from '@fastify/jwt'
import fastifyMultipart from '@fastify/multipart'
import type { Pool } from 'pg'
import {
  resolveAttachmentsConfig,
  resolveAuthConfig,
  resolveSecurityConfig,
  type AttachmentsConfig,
  type AuthConfig,
  type SecurityConfig,
} from './config.js'
import { createDb, type Db } from './db/db.js'
import { registerErrorEnvelope } from './errors.js'
import { registerHealthRoutes, type HealthDeps } from './routes/health.js'
import { registerAuthRoutes } from './routes/auth.js'
import { registerMaterialRoutes } from './routes/materials.js'
import { registerProviderRoutes } from './routes/providers.js'
import { registerPriceRoutes } from './routes/prices.js'
import { registerBusinessRoutes } from './routes/business.js'
import { registerQueryRoutes } from './routes/queries.js'
import { registerDeviceRoutes } from './routes/devices.js'
import { registerSyncRoutes } from './routes/sync.js'
import { registerAttachmentRoutes } from './routes/attachments.js'
import { registerSecurity } from './security.js'

export interface AppDeps extends HealthDeps {
  db?: Db
  auth?: Partial<AuthConfig>
  security?: Partial<SecurityConfig>
  attachments?: Partial<AttachmentsConfig>
}

export function buildApp(deps: AppDeps, options: FastifyServerOptions = {}): FastifyInstance {
  const app = Fastify(options)
  const db = deps.db ?? createDb(deps.pool as Pool)
  const auth = resolveAuthConfig(deps.auth)
  const security = resolveSecurityConfig(deps.security)
  const attachments = resolveAttachmentsConfig(deps.attachments)

  app.register(fastifyJwt, { secret: auth.jwtSecret })
  app.register(fastifyMultipart, {
    limits: {
      fileSize: attachments.maxBytes,
      files: 1,
      fields: 10,
      parts: 12,
    },
    throwFileSizeLimit: true,
  })
  registerSecurity(app, security)
  registerErrorEnvelope(app)
  registerHealthRoutes(app, deps)
  registerAuthRoutes(app, { db, auth })
  registerDeviceRoutes(app, { db, auth })
  registerMaterialRoutes(app, { db })
  registerProviderRoutes(app, { db })
  registerPriceRoutes(app, { db })
  registerBusinessRoutes(app, { db })
  registerQueryRoutes(app, { db })
  registerSyncRoutes(app, { db })
  registerAttachmentRoutes(app, { db, attachments })
  return app
}
