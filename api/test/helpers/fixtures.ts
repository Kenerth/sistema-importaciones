import { hash } from '@node-rs/argon2'
import type { FastifyInstance } from 'fastify'
import { createDb, type Db } from '../../src/db/db.js'
import { runMigrations } from '../../src/db/migrate.js'
import { seedDatabase } from '../../src/db/seed.js'
import { usuario } from '../../src/db/schema.js'
import type { TestDatabase } from './db.js'

export const TEST_PASSWORD = 'ClaveDePrueba123'

export interface LoginBody {
  accessToken: string
  refreshToken: string
  usuario: {
    id: string
    nombre: string
    usuario: string
    email: string | null
    rol: 'operadora' | 'jefe' | 'admin'
    activo: boolean
  }
}

export async function prepareDatabase(ctx: TestDatabase): Promise<Db> {
  const db = createDb(ctx.pool)
  await runMigrations(db)
  await seedDatabase(db)
  return db
}

export async function createUser(
  db: Db,
  input: {
    usuario: string
    rol: 'operadora' | 'jefe' | 'admin'
    nombre?: string
    email?: string
    activo?: boolean
    password?: string
  },
): Promise<{ id: string; usuario: string; rol: 'operadora' | 'jefe' | 'admin' }> {
  const passwordHash = await hash(input.password ?? TEST_PASSWORD, { algorithm: 2 })
  const [row] = await db
    .insert(usuario)
    .values({
      nombre: input.nombre ?? input.usuario,
      usuario: input.usuario,
      email: input.email ?? `${input.usuario}@ejemplo.test`,
      passwordHash,
      rol: input.rol,
      activo: input.activo ?? true,
    })
    .returning({ id: usuario.id, usuario: usuario.usuario, rol: usuario.rol })
  if (!row) throw new Error('No se pudo crear el usuario de prueba')
  return { id: row.id, usuario: row.usuario, rol: input.rol }
}

export async function loginAs(
  app: FastifyInstance,
  username: string,
  password: string = TEST_PASSWORD,
): Promise<LoginBody> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { usuario: username, password },
  })
  if (res.statusCode !== 200) {
    throw new Error(`Login de prueba falló (${res.statusCode}): ${res.body}`)
  }
  return res.json<LoginBody>()
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` }
}
