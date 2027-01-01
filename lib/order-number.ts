/** Formats a numeric order number as a 4-digit padded tag (e.g. 1 -> "#0001", 3213 -> "#3213"). */
export function formatOrderNumber(value: number | string): string {
  const raw = String(value).trim().replace(/^#/, '')
  return /^\d+$/.test(raw) ? `#${raw.padStart(4, '0')}` : `#${raw}`
}

/** Formats only the digits part without the leading "#" (e.g. 1 -> "0001", 3213 -> "3213"). */
export function padOrderNumber(value: number | string): string {
  const raw = String(value).trim().replace(/^#/, '')
  return /^\d+$/.test(raw) ? raw.padStart(4, '0') : raw
}
