const compactMoney = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', notation: 'compact', maximumFractionDigits: 1 })
const compactCount = new Intl.NumberFormat('pl-PL', { notation: 'compact', maximumFractionDigits: 1 })

/** Values from this magnitude get shortened on phones ("12 345,67 zł" → "12,3 tys. zł"). */
export const COMPACT_FROM = 10_000

const PL_NUMBER = /^([+\-−])?\s*(\d{1,3}(?:[\s\u00a0\u202f]\d{3})*|\d+)(?:,(\d+))?\s*(zł)?$/

/** Shortens an already formatted pl-PL amount or count. Returns null when the text is not a plain number or is short enough. */
export function compactFormatted(text: string, from = COMPACT_FROM): string | null {
  const match = PL_NUMBER.exec(text.trim())
  if (!match) return null
  const [, sign = '', whole, fraction, unit] = match
  const value = Number(`${whole.replace(/[\s\u00a0\u202f]/g, '')}.${fraction ?? '0'}`)
  if (!Number.isFinite(value) || value < from) return null
  const short = (unit ? compactMoney : compactCount).format(value)
  return `${sign}${short}`
}
