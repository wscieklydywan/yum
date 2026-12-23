import { vatSuffixedName } from './fiscal-receipt'

export type PosnetVatName = { name: string; minRate: number; lastRate: number; lastPrintedAt: string }
export type PosnetVatMemory = { resetAt: string | null; names: PosnetVatName[] }

const SUFFIX = /\s\d+%$/

export const POSNET_LOCKED_CODE = /kod(?: POSNET)? 2106\b/

/** POSNET error 2106: a product name already sold at a lower VAT rate was sent at a higher one. */
export function isVatLockError(error: unknown) {
  return error instanceof Error && POSNET_LOCKED_CODE.test(error.message)
}

export type VatAdvice = {
  /** Receipt names the printer holds at a lower rate than `rate`; they print with a rate suffix. */
  locked: { name: string; lockedRate: number; printedAs: string; since: string }[]
  /** Rate-suffixed names already printed for this product. */
  suffixed: PosnetVatName[]
  lowering: boolean
}

/** What happens on the receipt when the product is sold at `rate`, given what the printer remembers. */
export function vatAdvice(memory: PosnetVatMemory | undefined, rate: number | null, savedRate: number | null): VatAdvice {
  const names = memory?.names ?? []
  const locked = rate === null ? [] : names
    .filter((entry) => !SUFFIX.test(entry.name) && entry.minRate < rate)
    .sort((a, b) => b.lastPrintedAt.localeCompare(a.lastPrintedAt))
    .map((entry) => ({ name: entry.name, lockedRate: entry.minRate, printedAs: vatSuffixedName(entry.name, rate), since: entry.lastPrintedAt }))
  return {
    locked,
    suffixed: names.filter((entry) => SUFFIX.test(entry.name)),
    lowering: rate !== null && savedRate !== null && rate < savedRate,
  }
}
