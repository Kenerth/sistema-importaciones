export const ROLES = ['operadora', 'jefe', 'admin'] as const
export type Rol = (typeof ROLES)[number]

export const ALL_ROLES: readonly Rol[] = ROLES
export const DESKTOP_ROLES: readonly Rol[] = ['operadora', 'admin']

export function isRol(value: string): value is Rol {
  return (ROLES as readonly string[]).includes(value)
}
