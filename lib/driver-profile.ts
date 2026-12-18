export const DRIVER_ROLES = ['admin', 'szef', 'kelner', 'kierowca'] as const

export const DRIVER_NAME_MAX = 40

export function normalizeDriverName(value: unknown) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, DRIVER_NAME_MAX)
}
