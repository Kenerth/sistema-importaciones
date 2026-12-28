import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { Client } from 'pg'

let container: string | undefined

/**
 * PostgreSQL 16 de prueba: si existe `TEST_DATABASE_URL` se usa esa base (CI); si no, se
 * levanta un contenedor Docker `postgres:16` efímero.
 */
export async function setup(): Promise<void> {
  const provided = process.env.TEST_DATABASE_URL
  if (provided) {
    guardTestDatabase(provided)
    return
  }

  container = `sistema-api-test-${randomBytes(4).toString('hex')}`
  execFileSync(
    'docker',
    [
      'run',
      '--rm',
      '-d',
      '--name',
      container,
      '-e',
      'POSTGRES_PASSWORD=postgres',
      '-e',
      'POSTGRES_DB=test',
      '-p',
      '127.0.0.1::5432',
      'postgres:16',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )

  const portMapping = execFileSync('docker', ['port', container, '5432/tcp']).toString().trim()
  const port = portMapping.split(':').pop()
  const url = `postgres://postgres:postgres@127.0.0.1:${port}/test`
  await waitReady(url)
  process.env.TEST_DATABASE_URL = url
}

export async function teardown(): Promise<void> {
  if (!container) return
  execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' })
  container = undefined
}

function guardTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '')
  if (!/test/i.test(name)) {
    throw new Error(
      `TEST_DATABASE_URL debe apuntar a una base de pruebas (el nombre contiene "test"); recibido: "${name}"`,
    )
  }
}

async function waitReady(url: string): Promise<void> {
  const deadline = Date.now() + 60_000
  let lastError: unknown
  while (Date.now() < deadline) {
    const client = new Client({ connectionString: url })
    try {
      await client.connect()
      await client.query('select 1')
      await client.end()
      return
    } catch (error) {
      lastError = error
      await client.end().catch(() => undefined)
      await sleep(500)
    }
  }
  throw new Error(`PostgreSQL de prueba no respondió a tiempo: ${String(lastError)}`)
}
