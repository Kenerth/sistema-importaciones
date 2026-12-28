import type { Unidad } from '@sistema/shared'

export type Rol = 'operadora' | 'jefe' | 'admin'

export interface UsuarioDto {
  id: string
  nombre: string
  usuario: string
  email: string | null
  rol: Rol
  activo: boolean
}

export interface LoginResponse {
  accessToken: string
  refreshToken: string
  usuario: UsuarioDto
}

export interface ProveedorDto {
  id: string
  nombre: string
  esGeneral: boolean
  esSucursal: boolean
  telefono?: string | null
  notas?: string | null
  activo: boolean
  creadoEn?: string
}

export interface MaterialDto {
  id: string
  codigo: string
  nombre: string
  unidad: Unidad
  activo?: boolean
}

export interface PrecioDto {
  id?: string
  clienteId: string
  materialId: string
  precioCentavos: number
  vigenteDesde?: string
  creadoEn?: string
  motivo?: string | null
}

export interface InventarioMovimientoDto {
  id?: string
  fecha: string
  materialId?: string
  gramos: number
  cantidad: number
  unidad: Unidad
  saldo: number
  clase: string
  referencia: string
  contraparte: string
  motivo?: string
}

export interface InventarioDto {
  id?: string
  materialId: string
  codigo?: string
  nombre: string
  unidad: Unidad
  stock: number
  gramos: number
  movimientos: InventarioMovimientoDto[]
}

export interface FacturaItemDto {
  id?: string
  materialId: string
  nombreMaterial: string
  unidad: Unidad
  precioCentavos: number
  cantidad: number
  subtotalCentavos?: number
  pesadas?: Array<{ id?: string; peso: number; tara: number; neto?: number }>
}

export interface FacturaDto {
  id: string
  tipo: 'compra' | 'venta'
  origen?: 'empresa' | 'sucursal' | null
  serie?: string
  numero: number
  numeroDocumento?: string
  codigo?: string
  fecha: string
  proveedorId?: string | null
  proveedorNombre?: string | null
  estado: 'vigente' | 'anulada'
  motivoAnulacion?: string | null
  anuladoEn?: string | null
  corrigeA?: number | null
  reemplazadaPor?: number | null
  anticipoAplicadoCentavos?: number | null
  totalCentavos: number
  efectivoCentavos?: number
  items: FacturaItemDto[]
}

export interface SyncPushOperation {
  entidad: string
  entidadId: string
  operacion: string
  payload: Record<string, unknown>
  creadoEn?: string
}

export interface SyncPushRequest {
  opIds: string[]
  operaciones: SyncPushOperation[]
}

export interface SyncPushResult {
  opId?: string | null
  op_id?: string | null
  entidad?: string
  entidadId?: string | null
  status?: string
  estado?: string
  ok?: boolean
  code?: string
  message?: string
}

export interface SyncPushResponse {
  resultados?: SyncPushResult[]
  results?: SyncPushResult[]
}

export interface PullChange {
  seq?: number
  entidad: string
  entidadId?: string
  operacion: string
  payload?: unknown
  serverTs?: string
}

export interface SyncPullResponse {
  cambios?: PullChange[]
  cursor?: number
  hayMas?: boolean
}
