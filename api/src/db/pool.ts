import { Pool } from 'pg'

export function createPool(databaseUrl: string): Pool {
  const pool = new Pool({ connectionString: databaseUrl })
  // Si PostgreSQL corta una conexión ociosa (reinicio, failover o idle timeout), el pool emite
  // `error`: sin listener Node lo trata como excepción no capturada y termina el proceso.
  pool.on('error', (error) => {
    console.error('Conexión ociosa de PostgreSQL cerrada:', error.message)
  })
  return pool
}
