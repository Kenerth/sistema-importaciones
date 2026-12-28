import { describe, expect, it } from 'vitest'
import { OfflineStore } from '../src/lib/cache'
import { MemoryCacheDriver } from './memory'

const NOW = new Date('2026-11-15T12:00:00.000Z')
const OLD = '2026-11-15T10:00:00.000Z'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function seededStore() {
  const driver = new MemoryCacheDriver()
  const store = new OfflineStore(driver, () => NOW)
  await store.initialize()
  await store.setSnapshot(
    'proveedores',
    [
      { id: 'general', nombre: 'Cliente común', esGeneral: true, esSucursal: false, activo: true },
      { id: 'rosa', nombre: 'Rosa Pérez', esGeneral: false, esSucursal: false, activo: true },
      { id: 'sucursal', nombre: 'Tipitapa', esGeneral: false, esSucursal: true, activo: true },
    ],
    OLD,
  )
  await store.setSnapshot(
    'precios',
    [
      {
        id: 'price-1',
        clienteId: 'rosa',
        materialId: 'cobre',
        precioCentavos: 1100,
        vigenteDesde: '2026-11-01T00:00:00.000Z',
      },
    ],
    OLD,
  )
  return { driver, store }
}

describe('offline outbox queue', () => {
  it('enqueues a price change with the endpoint payload and updates the cached list optimistically', async () => {
    const { store } = await seededStore()

    const row = await store.enqueuePriceChange({
      clienteId: 'rosa',
      materialId: 'cobre',
      precioCentavos: 1150,
      motivo: 'Cambio desde el móvil',
    })

    expect(row.opId).toMatch(UUID)
    expect(row.entidad).toBe('precio')
    expect(row.operacion).toBe('upsert')
    expect(row.entidadId).toMatch(UUID)
    expect(row.creadoEn).toBe(NOW.toISOString())
    expect(row.intentos).toBe(0)
    expect(row.ultimoError).toBeNull()
    expect(row.payload).toMatchObject({
      id: row.entidadId,
      clienteId: 'rosa',
      materialId: 'cobre',
      precioCentavos: 1150,
      vigenteDesde: NOW.toISOString(),
      motivo: 'Cambio desde el móvil',
    })

    const outbox = await store.listOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0]?.opId).toBe(row.opId)

    const cachedPrices = await store.getSnapshot<Array<Record<string, unknown>>>('precios')
    expect(cachedPrices?.fetchedAt).toBe(OLD)
    expect(cachedPrices?.data).toHaveLength(2)
    expect(cachedPrices?.data[1]).toMatchObject({
      clienteId: 'rosa',
      materialId: 'cobre',
      precioCentavos: 1150,
    })
  })

  it('enqueues a new client with a UUID id and adds it to the cached provider list', async () => {
    const { store } = await seededStore()

    const result = await store.enqueueNewProvider({ nombre: 'Cliente Nuevo' })

    expect(result.id).toMatch(UUID)
    expect(result.row.entidad).toBe('proveedor')
    expect(result.row.operacion).toBe('upsert')
    expect(result.row.entidadId).toBe(result.id)
    expect(result.row.payload).toEqual({ id: result.id, nombre: 'Cliente Nuevo' })

    const cachedProviders = await store.getSnapshot<Array<Record<string, unknown>>>('proveedores')
    expect(cachedProviders?.fetchedAt).toBe(OLD)
    expect(cachedProviders?.data).toHaveLength(4)
    expect(cachedProviders?.data[3]).toMatchObject({
      id: result.id,
      nombre: 'Cliente Nuevo',
      esGeneral: false,
      esSucursal: false,
      activo: true,
    })
  })

  it('removes accepted operations, records rejected ones with error and attempts, and clears cache', async () => {
    const { store } = await seededStore()
    const first = await store.enqueuePriceChange({
      clienteId: 'rosa',
      materialId: 'cobre',
      precioCentavos: 1150,
    })
    const second = await store.enqueueNewProvider({ nombre: 'Cliente Nuevo' })

    await store.resolveOutboxResults([
      { opId: first.opId, ok: true },
      { opId: second.row.opId, ok: false, error: 'DATOS_INVALIDOS' },
    ])

    let outbox = await store.listOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({
      opId: second.row.opId,
      intentos: 1,
      ultimoError: 'DATOS_INVALIDOS',
    })
    expect(await store.pendingErrorCodes()).toEqual(['DATOS_INVALIDOS'])

    await store.resolveOutboxResults([
      { opId: second.row.opId, ok: false, error: 'DATOS_INVALIDOS' },
    ])
    outbox = await store.listOutbox()
    expect(outbox[0]).toMatchObject({ intentos: 2, ultimoError: 'DATOS_INVALIDOS' })

    await store.setCursor(9)
    await store.setLastSyncAt(NOW.toISOString())
    await store.applyPullChanges([
      {
        entidad: 'movimiento_anticipo',
        operacion: 'upsert',
        payload: {
          id: 'mov-1',
          proveedorId: 'rosa',
          fecha: '2026-11-10T15:00:00.000Z',
          tipo: 'entrega',
          montoCentavos: 150000,
        },
      },
    ])
    expect(await store.listAnticipos()).toHaveLength(1)

    await store.clearCache()
    expect(await store.listOutbox()).toEqual([])
    expect(await store.getSnapshot('proveedores')).toBeNull()
    expect(await store.getCursor()).toBe(0)
    expect(await store.listAnticipos()).toEqual([])
  })

  it('persists the pull cursor and last sync timestamp across store instances', async () => {
    const driver = new MemoryCacheDriver()
    const first = new OfflineStore(driver, () => NOW)
    await first.initialize()
    await first.setCursor(42)
    await first.setLastSyncAt(NOW.toISOString())

    const second = new OfflineStore(driver, () => NOW)
    await second.initialize()
    expect(await second.getCursor()).toBe(42)
    expect(await second.getLastSyncAt()).toBe(NOW.toISOString())
  })
})
