import { beforeEach, describe, expect, it, vi } from 'vitest'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('@tauri-apps/api/core', () => ({ invoke }))

import { TauriSqlDriver } from './tauri-driver'

describe('TauriSqlDriver', () => {
  beforeEach(() => {
    invoke.mockReset()
  })

  it('routes execute and query through the Rust db commands', async () => {
    const driver = await TauriSqlDriver.create()
    invoke.mockResolvedValueOnce(3)
    await expect(
      driver.execute('UPDATE material SET activo = ? WHERE id = ?', [1, 'm-cobre2']),
    ).resolves.toBe(3)
    expect(invoke).toHaveBeenNthCalledWith(1, 'db_execute', {
      sql: 'UPDATE material SET activo = ? WHERE id = ?',
      params: [1, 'm-cobre2'],
    })

    invoke.mockResolvedValueOnce([{ id: 'm-cobre2', precio_centavos: 1000 }])
    await expect(
      driver.query('SELECT id, precio_centavos FROM material WHERE id = ?', ['m-cobre2']),
    ).resolves.toEqual([{ id: 'm-cobre2', precio_centavos: 1000 }])
    expect(invoke).toHaveBeenNthCalledWith(2, 'db_select', {
      sql: 'SELECT id, precio_centavos FROM material WHERE id = ?',
      params: ['m-cobre2'],
    })
  })

  it('keeps BEGIN IMMEDIATE / work / COMMIT in order on one connection', async () => {
    const driver = await TauriSqlDriver.create()
    const calls: string[] = []
    invoke.mockImplementation(async (command: string) => {
      calls.push(command)
      return command === 'db_execute' ? 1 : undefined
    })

    const result = await driver.transaction(async () => {
      calls.push('work')
      await driver.execute('INSERT INTO comprobante (id) VALUES (?)', ['c-1'])
      return 'saved'
    })

    expect(result).toBe('saved')
    expect(calls).toEqual(['db_begin', 'work', 'db_execute', 'db_commit'])
  })

  it('rolls back when the work fails and surfaces the original error', async () => {
    const driver = await TauriSqlDriver.create()
    const calls: string[] = []
    invoke.mockImplementation(async (command: string) => {
      calls.push(command)
      if (command === 'db_rollback') throw new Error('rollback failed')
    })

    await expect(
      driver.transaction(async () => {
        calls.push('work')
        throw new Error('insert failed')
      }),
    ).rejects.toThrow('insert failed')

    expect(calls).toEqual(['db_begin', 'work', 'db_rollback'])
  })
})
