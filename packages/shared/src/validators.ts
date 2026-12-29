import { z } from 'zod'

/** Domain error codes shared by API responses and client validation. */
export const ERROR_CODES = {
  SIN_PRECIO: 'SIN_PRECIO',
  STOCK_INSUFICIENTE: 'STOCK_INSUFICIENTE',
  MOTIVO_REQUERIDO: 'MOTIVO_REQUERIDO',
  TARA_INVALIDA: 'TARA_INVALIDA',
} as const

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

const idSchema = z.string().min(1, { message: 'El identificador es obligatorio' })
const fechaSchema = z.string().min(1, { message: 'La fecha es obligatoria' })
const precioCentavosSchema = z.number().int().positive({
  message: 'El precio debe ser un entero positivo en centavos',
})

const pesoDecimalSchema = z
  .number()
  .min(0, { message: 'El peso debe ser un número no negativo' })
  .refine((n) => Number.isFinite(n) && Math.abs(n * 10 - Math.round(n * 10)) < 1e-9, {
    message: 'El peso debe tener como máximo un decimal',
  })

const taraDecimalSchema = z
  .number()
  .min(0, { message: 'La tara debe ser un número no negativo' })
  .refine((n) => Number.isFinite(n) && Math.abs(n * 10 - Math.round(n * 10)) < 1e-9, {
    message: 'La tara debe tener como máximo un decimal',
  })

/** One scale line as sent by devices and accepted by the API. `peso`/`tara` admiten
 *  hasta un decimal (p. ej. 0.5 lb cuando se destara media libra). */
export const pesadaInputSchema = z
  .object({
    peso: pesoDecimalSchema,
    tara: taraDecimalSchema,
  })
  .superRefine((pesada, ctx) => {
    if (pesada.tara > pesada.peso) {
      ctx.addIssue({
        code: 'custom',
        path: ['tara'],
        message: 'Revisar tara',
        params: { code: ERROR_CODES.TARA_INVALIDA },
      })
    }
  })

export const compraItemSchema = z.object({
  materialId: idSchema,
  precioCentavos: precioCentavosSchema,
  pesadas: z.array(pesadaInputSchema).min(1, { message: 'Cada material necesita al menos una pesada' }),
})

/** POST /compras payload. */
export const compraSchema = z.object({
  id: idSchema,
  fecha: fechaSchema,
  proveedorId: idSchema,
  items: z.array(compraItemSchema).min(1, { message: 'La compra necesita al menos un material' }),
  corrigeA: z.number().int().positive().optional(),
  anticipoAplicadoCentavos: z.number().int().nonnegative().optional(),
  origen: z.enum(['empresa', 'sucursal']).optional(),
})

export const ventaItemSchema = z.object({
  materialId: idSchema,
  cantidad: z.number().int().positive({ message: 'La cantidad debe ser un entero positivo' }),
  precioCentavos: precioCentavosSchema,
})

/** POST /ventas payload. */
export const ventaSchema = z.object({
  id: idSchema,
  fecha: fechaSchema,
  items: z.array(ventaItemSchema).min(1, { message: 'La venta necesita al menos un material' }),
})

/** POST /ajustes-inventario payload (currently only initial inventory). */
export const ajusteInventarioSchema = z.object({
  id: idSchema,
  materialId: idSchema,
  cantidadGramos: z.number().int().positive({
    message: 'La cantidad en gramos debe ser un entero positivo',
  }),
  tipo: z.literal('inicial'),
  nota: z.string().optional(),
  fecha: fechaSchema,
})

/** POST /precios payload (append-only price version). */
export const precioSchema = z.object({
  clienteId: idSchema,
  materialId: idSchema,
  precioCentavos: precioCentavosSchema,
  motivo: z
    .string()
    .trim()
    .min(1, { message: 'El motivo es obligatorio' }),
})

export type PesadaInput = z.infer<typeof pesadaInputSchema>
export type CompraItemInput = z.infer<typeof compraItemSchema>
export type CompraInput = z.infer<typeof compraSchema>
export type VentaItemInput = z.infer<typeof ventaItemSchema>
export type VentaInput = z.infer<typeof ventaSchema>
export type AjusteInventarioInput = z.infer<typeof ajusteInventarioSchema>
export type PrecioInput = z.infer<typeof precioSchema>
