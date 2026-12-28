import type { FastifyInstance } from 'fastify'
import { asc, desc, eq, lte } from 'drizzle-orm'
import {
  SUCURSAL_ID,
  cantidadDeCompraItem,
  gramosCompradosEnRango,
  invertidoEnRango,
  movimientosDeMaterial,
  precioEfectivo,
  promedioCompraEnRango,
  redondearUnidad,
  totalCentavos,
  ventasEnRango,
  type Precio,
} from '@sistema/shared'
import type { Db } from '../db/db.js'
import { material, precio, proveedor } from '../db/schema.js'
import { ApiError } from '../errors.js'
import { ALL_ROLES } from '../auth/roles.js'
import { requireRole } from '../auth/require-role.js'
import { isRecord, requirePathUuid } from '../validation.js'
import {
  loadAjustes,
  loadComprobantes,
  parseFecha,
  serializeComprobante,
  toSharedComprobante,
  unidadDe,
} from './business-shared.js'

export interface QueryRoutesDeps {
  db: Db
}

function parseRange(query: Record<string, unknown>): { desde: string; hasta: string } {
  const rawDesde = query.desde
  const rawHasta = query.hasta
  if (
    typeof rawDesde !== 'string' ||
    rawDesde.trim() === '' ||
    typeof rawHasta !== 'string' ||
    rawHasta.trim() === ''
  ) {
    throw new ApiError(
      400,
      'DATOS_INVALIDOS',
      'Debe indicar el rango de fechas desde y hasta',
    )
  }
  const desde = parseFecha(rawDesde.trim(), 'fecha desde').toISOString()
  const hasta = parseFecha(rawHasta.trim(), 'fecha hasta').toISOString()
  return { desde, hasta }
}

function parseNumeroFilter(
  raw: unknown,
): { numero: number; serie?: string } | undefined {
  if (raw === undefined) return undefined
  if (typeof raw === 'number') {
    if (Number.isInteger(raw) && raw > 0) return { numero: raw }
    throw new ApiError(400, 'DATOS_INVALIDOS', 'El número de factura no es válido')
  }
  if (typeof raw !== 'string') {
    throw new ApiError(400, 'DATOS_INVALIDOS', 'El número de factura no es válido')
  }
  const value = raw.trim()
  if (value === '') return undefined
  const prefixed = /^([CTV])-?0*(\d+)$/i.exec(value)
  if (prefixed) {
    const numero = Number(prefixed[2])
    if (!Number.isInteger(numero) || numero <= 0) {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'El número de factura no es válido')
    }
    return { numero, serie: prefixed[1]?.toUpperCase() }
  }
  const plain = /^0*(\d+)$/.exec(value)
  if (plain) {
    const numero = Number(plain[1])
    if (!Number.isInteger(numero) || numero <= 0) {
      throw new ApiError(400, 'DATOS_INVALIDOS', 'El número de factura no es válido')
    }
    return { numero }
  }
  throw new ApiError(400, 'DATOS_INVALIDOS', 'El número de factura no es válido')
}

export function registerQueryRoutes(app: FastifyInstance, deps: QueryRoutesDeps): void {
  const { db } = deps

  app.get(
    '/api/v1/inventario',
    { preHandler: requireRole(...ALL_ROLES) },
    async (_request, reply) => {
      const materials = await db
        .select()
        .from(material)
        .where(eq(material.activo, true))
        .orderBy(asc(material.nombre))
      const details = await loadComprobantes(db)
      const comprobantes = details.map(toSharedComprobante)
      const ajustes = await loadAjustes(db)

      const rows = materials.map((mat) => {
        const unidad = unidadDe(mat.unidad)
        const movimientos = movimientosDeMaterial(comprobantes, mat.id, unidad, ajustes)
        const gramos = movimientos.reduce((acc, mov) => acc + mov.gramos, 0)
        const stock = redondearUnidad(gramos, unidad)
        return {
          id: mat.id,
          materialId: mat.id,
          codigo: mat.codigo,
          nombre: mat.nombre,
          unidad,
          stock,
          gramos,
          movimientos,
        }
      })
      return reply.code(200).send(rows)
    },
  )

  app.get(
    '/api/v1/inventario/:materialId/movimientos',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const params = isRecord(request.params) ? request.params : {}
      const materialId = requirePathUuid(
        params.materialId,
        'El identificador del material no es válido',
      )
      const [mat] = await db
        .select()
        .from(material)
        .where(eq(material.id, materialId))
        .limit(1)
      if (!mat) {
        throw new ApiError(404, 'MATERIAL_NO_ENCONTRADO', 'No se encontró el material')
      }
      const details = await loadComprobantes(db)
      const comprobantes = details.map(toSharedComprobante)
      const ajustes = await loadAjustes(db)
      const unidad = unidadDe(mat.unidad)
      const movimientos = movimientosDeMaterial(comprobantes, mat.id, unidad, ajustes)
      const gramos = movimientos.reduce((acc, mov) => acc + mov.gramos, 0)
      const stock = redondearUnidad(gramos, unidad)
      return reply.code(200).send({
        material: {
          id: mat.id,
          codigo: mat.codigo,
          nombre: mat.nombre,
          unidad,
          activo: mat.activo,
          creadoEn: mat.creadoEn.toISOString(),
        },
        materialId: mat.id,
        codigo: mat.codigo,
        nombre: mat.nombre,
        unidad,
        stock,
        gramos,
        saldoGramos: gramos,
        movimientos,
      })
    },
  )

  app.get(
    '/api/v1/facturas',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const query = isRecord(request.query) ? request.query : {}
      const numeroFilter = parseNumeroFilter(query.numero)

      let proveedorFilter: string | undefined
      if (query.proveedor !== undefined) {
        if (typeof query.proveedor !== 'string') {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'El filtro de proveedor no es válido')
        }
        const value = query.proveedor.trim()
        if (value !== '') proveedorFilter = value
      }

      let tipoFilter: 'compra' | 'venta' | undefined
      if (query.tipo !== undefined && query.tipo !== '') {
        if (typeof query.tipo !== 'string' || (query.tipo !== 'compra' && query.tipo !== 'venta')) {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'El tipo de factura no es válido')
        }
        tipoFilter = query.tipo
      }

      let sucursalFilter: 'sucursal' | 'empresa' | undefined
      if (query.sucursal !== undefined && query.sucursal !== '') {
        if (typeof query.sucursal !== 'string') {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'El filtro de sucursal no es válido')
        }
        const normalized = query.sucursal.trim().toLowerCase()
        if (['true', '1', 'si', 'sí'].includes(normalized)) {
          sucursalFilter = 'sucursal'
        } else if (['false', '0', 'no'].includes(normalized)) {
          sucursalFilter = 'empresa'
        } else {
          throw new ApiError(400, 'DATOS_INVALIDOS', 'El filtro de sucursal no es válido')
        }
      }

      const details = await loadComprobantes(db)
      const filtered = details.filter((detail) => {
        const row = detail.row
        if (numeroFilter) {
          if (row.numero !== numeroFilter.numero) return false
          if (numeroFilter.serie && row.serie !== numeroFilter.serie) return false
        }
        if (tipoFilter && row.tipo !== tipoFilter) return false
        if (proveedorFilter) {
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(proveedorFilter)) {
            if (row.proveedorId !== proveedorFilter) return false
          } else {
            const name = (row.proveedorNombre ?? '').toLowerCase()
            if (!name.includes(proveedorFilter.toLowerCase())) return false
          }
        }
        if (sucursalFilter === 'sucursal' && row.origen !== 'sucursal') return false
        if (sucursalFilter === 'empresa' && row.origen !== 'empresa') return false
        return true
      })

      filtered.sort((a, b) => {
        const byDate = b.row.fecha.getTime() - a.row.fecha.getTime()
        if (byDate !== 0) return byDate
        const bySerie = a.row.serie.localeCompare(b.row.serie)
        if (bySerie !== 0) return bySerie
        return b.row.numero - a.row.numero
      })

      return reply.code(200).send(filtered.map(serializeComprobante))
    },
  )

  app.get(
    '/api/v1/precios-promedio',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const query = isRecord(request.query) ? request.query : {}
      const { desde, hasta } = parseRange(query)
      const materials = await db
        .select()
        .from(material)
        .where(eq(material.activo, true))
        .orderBy(asc(material.nombre))
      const details = await loadComprobantes(db)
      const comprobantes = details.map(toSharedComprobante)

      const rows = materials.map((mat) => {
        const unidad = unidadDe(mat.unidad)
        const result = promedioCompraEnRango(comprobantes, mat.id, unidad, desde, hasta)
        return {
          materialId: mat.id,
          nombre: mat.nombre,
          unidad,
          precioCentavos: result.precioCentavos,
          precioPromedioCentavos: result.precioCentavos,
          cantidad: result.cantidad,
          invertidoCentavos: result.invertidoCentavos,
        }
      })
      return reply.code(200).send(rows)
    },
  )

  app.get(
    '/api/v1/reportes',
    { preHandler: requireRole(...ALL_ROLES) },
    async (request, reply) => {
      const query = isRecord(request.query) ? request.query : {}
      const { desde, hasta } = parseRange(query)

      const [materials, providers, currentPriceRows, details, ajustes] = await Promise.all([
        db
          .select()
          .from(material)
          .where(eq(material.activo, true))
          .orderBy(asc(material.nombre)),
        db.select().from(proveedor).orderBy(asc(proveedor.nombre)),
        db
          .select()
          .from(precio)
          .where(lte(precio.vigenteDesde, new Date()))
          .orderBy(desc(precio.vigenteDesde), desc(precio.creadoEn)),
        loadComprobantes(db),
        loadAjustes(db),
      ])
      const comprobantes = details.map(toSharedComprobante)

      const invertido = invertidoEnRango(comprobantes, desde, hasta)
      const vendido = ventasEnRango(comprobantes, desde, hasta)
      const facturas = comprobantes.filter(
        (c) =>
          c.tipo === 'compra' &&
          c.estado === 'vigente' &&
          c.fecha >= desde &&
          c.fecha < hasta,
      ).length

      const materialesComprados = materials
        .map((mat) => {
          const unidad = unidadDe(mat.unidad)
          const gramos = gramosCompradosEnRango(comprobantes, mat.id, unidad, desde, hasta)
          const cantidad = redondearUnidad(gramos, unidad)
          let invertidoMaterial = 0
          for (const c of comprobantes) {
            if (c.tipo !== 'compra' || c.estado !== 'vigente') continue
            if (c.fecha < desde || c.fecha >= hasta) continue
            for (const item of c.items) {
              if (item.materialId !== mat.id) continue
              invertidoMaterial += totalCentavos(
                cantidadDeCompraItem(item),
                item.precioCentavos,
              )
            }
          }
          return {
            materialId: mat.id,
            nombre: mat.nombre,
            unidad,
            cantidad,
            invertidoCentavos: invertidoMaterial,
          }
        })
        .filter((row) => row.cantidad > 0 || row.invertidoCentavos > 0)

      const totalLibras = materialesComprados.reduce((acc, row) => acc + row.cantidad, 0)

      const rankingMap = new Map<
        string,
        { proveedorId: string; nombre: string; totalCentavos: number; facturas: number }
      >()
      for (const c of comprobantes) {
        if (c.tipo !== 'compra' || c.estado !== 'vigente') continue
        if (c.fecha < desde || c.fecha >= hasta) continue
        const current = rankingMap.get(c.proveedorId) ?? {
          proveedorId: c.proveedorId,
          nombre: c.proveedorNombre,
          totalCentavos: 0,
          facturas: 0,
        }
        current.totalCentavos += c.totalCentavos
        current.facturas += 1
        rankingMap.set(c.proveedorId, current)
      }
      const ranking = [...rankingMap.values()].sort((a, b) => b.totalCentavos - a.totalCentavos)

      const inventario = materials.map((mat) => {
        const unidad = unidadDe(mat.unidad)
        const movimientos = movimientosDeMaterial(comprobantes, mat.id, unidad, ajustes)
        const gramos = movimientos.reduce((acc, mov) => acc + mov.gramos, 0)
        return {
          materialId: mat.id,
          nombre: mat.nombre,
          unidad,
          stock: redondearUnidad(gramos, unidad),
          gramos,
        }
      })

      const seenPriceKeys = new Set<string>()
      const currentPrices = currentPriceRows.filter((row) => {
        const key = `${row.clienteId}:${row.materialId}`
        if (seenPriceKeys.has(key)) return false
        seenPriceKeys.add(key)
        return true
      })

      const activeProviders = providers
        .filter((row) => row.activo)
        .sort((a, b) => Number(b.esGeneral) - Number(a.esGeneral) || a.nombre.localeCompare(b.nombre))
      const providerById = new Map(providers.map((row) => [row.id, row]))
      const sharedPrices: Precio[] = currentPrices.map((row) => {
        const owner = providerById.get(row.clienteId)
        const clienteId = owner?.esGeneral
          ? 'general'
          : owner?.esSucursal
            ? SUCURSAL_ID
            : row.clienteId
        return {
          clienteId,
          materialId: row.materialId,
          precioCentavos: row.precioCentavos,
        }
      })

      const clientProviders = activeProviders.filter((row) => !row.esSucursal)
      const matrizClientes = clientProviders.map((row) => ({
        id: row.id,
        nombre: row.nombre,
        esGeneral: row.esGeneral,
      }))

      const matrizFilas = materials.map((mat) => {
        const cells = clientProviders.map((client) => {
          const key = client.esGeneral ? 'general' : client.id
          const precioCentavos = precioEfectivo(sharedPrices, key, mat.id)
          const hasOwn = sharedPrices.some(
            (price) => price.clienteId === key && price.materialId === mat.id,
          )
          const origenPrecio =
            precioCentavos === null ? null : hasOwn ? (client.esGeneral ? 'general' : 'propio') : 'general'
          return {
            clienteId: client.id,
            nombre: client.nombre,
            precioCentavos,
            esMejor: false,
            origenPrecio,
          }
        })

        let bestPrice: number | null = null
        let bestCount = 0
        for (const cell of cells) {
          if (cell.precioCentavos === null) continue
          if (bestPrice === null || cell.precioCentavos > bestPrice) {
            bestPrice = cell.precioCentavos
            bestCount = 1
          } else if (cell.precioCentavos === bestPrice) {
            bestCount += 1
          }
        }
        const hasUniqueBest = bestPrice !== null && bestPrice > 0 && bestCount === 1
        let bestCell: (typeof cells)[number] | undefined
        if (hasUniqueBest) {
          bestCell = cells.find((cell) => cell.precioCentavos === bestPrice)
          if (bestCell) bestCell.esMejor = true
        }
        return {
          materialId: mat.id,
          nombre: mat.nombre,
          unidad: unidadDe(mat.unidad),
          clientes: cells,
          mejorPrecioCentavos: hasUniqueBest ? bestPrice : null,
          mejorClienteId: bestCell?.clienteId ?? null,
          mejorClienteNombre: bestCell?.nombre ?? null,
        }
      })

      const branch = activeProviders.find((row) => row.esSucursal)
      const sucursal = branch
        ? {
            proveedorId: branch.id,
            nombre: branch.nombre,
            precios: materials.map((mat) => {
              const ownPrice = precioEfectivo(sharedPrices, SUCURSAL_ID, mat.id)
              const row = matrizFilas.find((fila) => fila.materialId === mat.id)
              let bestClientPrice: number | null = null
              for (const cell of row?.clientes ?? []) {
                if (cell.precioCentavos === null) continue
                if (bestClientPrice === null || cell.precioCentavos > bestClientPrice) {
                  bestClientPrice = cell.precioCentavos
                }
              }
              return {
                materialId: mat.id,
                nombre: mat.nombre,
                unidad: unidadDe(mat.unidad),
                precioCentavos: ownPrice,
                mejorPrecioClienteCentavos: bestClientPrice,
              }
            }),
          }
        : null

      return reply.code(200).send({
        desde,
        hasta,
        kpis: {
          invertidoCentavos: invertido,
          ventasCentavos: vendido,
          facturas,
          totalLibras,
        },
        materialesComprados,
        ranking,
        inventario,
        matriz: {
          clientes: matrizClientes,
          filas: matrizFilas,
        },
        sucursal,
      })
    },
  )
}
