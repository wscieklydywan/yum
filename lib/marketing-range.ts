/** Date range for marketing stats. Both ends are Warsaw calendar days (YYYY-MM-DD), inclusive. */
export type DateRange = { from: string; to: string }

export type RangePresetId = 'month' | 'prevMonth' | 'week' | 'last7' | 'last30' | 'year'

export const MAX_RANGE_DAYS = 366
const DAY = 86_400_000
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const warsawToday = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })

const parts = (date: string) => date.split('-').map(Number) as [number, number, number]
const fmt = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.toISOString().slice(0, 10)
}

export function addDays(date: string, days: number) {
  const [y, m, d] = parts(date)
  return fmt(y, m, d + days)
}

export const monthStart = (date: string) => `${date.slice(0, 7)}-01`
export function monthEnd(date: string) {
  const [y, m] = parts(date)
  return fmt(y, m + 1, 0)
}
export function shiftMonth(date: string, months: number) {
  const [y, m] = parts(date)
  return fmt(y, m + months, 1)
}

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1

/** Monday of the week containing `date`. */
function weekStart(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return addDays(date, -((day + 6) % 7))
}

export function presetRange(id: RangePresetId, today = warsawToday()): DateRange {
  switch (id) {
    case 'month': return { from: monthStart(today), to: monthEnd(today) }
    case 'prevMonth': { const start = shiftMonth(today, -1); return { from: start, to: monthEnd(start) } }
    case 'week': { const start = weekStart(today); return { from: start, to: addDays(start, 6) } }
    case 'last7': return { from: addDays(today, -6), to: today }
    case 'last30': return { from: addDays(today, -29), to: today }
    case 'year': return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` }
  }
}

export const RANGE_PRESETS: { id: RangePresetId; label: string }[] = [
  { id: 'month', label: 'Ten miesiąc' },
  { id: 'prevMonth', label: 'Poprzedni miesiąc' },
  { id: 'week', label: 'Ten tydzień' },
  { id: 'last7', label: '7 dni' },
  { id: 'last30', label: '30 dni' },
  { id: 'year', label: 'Ten rok' },
]

export const isFullMonth = ({ from, to }: DateRange) => from === monthStart(from) && to === monthEnd(from)

export function matchPreset(range: DateRange, today = warsawToday()): RangePresetId | null {
  return RANGE_PRESETS.find((p) => { const r = presetRange(p.id, today); return r.from === range.from && r.to === range.to })?.id ?? null
}

export function parseRange(from: string | null, to: string | null, today = warsawToday()): DateRange | null {
  if (!from || !to) return presetRange('month', today)
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return null
  if (from > to || daysBetween(from, to) > MAX_RANGE_DAYS) return null
  return { from, to }
}

const longDate = (date: string, withYear = true) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
export const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
export const monthLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export function rangeLabel(range: DateRange) {
  if (isFullMonth(range)) return monthLabel(range.from)
  if (range.from === range.to) return longDate(range.from)
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4)
  return `${longDate(range.from, !sameYear)} – ${longDate(range.to)}`
}

/** Minutes east of UTC for Europe/Warsaw at the given instant. */
function warsawOffset(instant: number) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Warsaw', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(instant)).map((x) => [x.type, x.value]),
  )
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - instant) / 60_000
}

/** The UTC instant of Warsaw midnight starting `date`. */
export function warsawMidnight(date: string) {
  const [y, m, d] = parts(date)
  const utc = Date.UTC(y, m - 1, d)
  const guess = utc - warsawOffset(utc) * 60_000
  return new Date(utc - warsawOffset(guess) * 60_000)
}

export type RangeBounds = {
  from: Date
  /** Exclusive end, never later than now — so "this month" means the 1st up to today. */
  to: Date
  previousFrom: Date
  previousTo: Date
  previousKind: 'month' | 'period'
  /** Last Warsaw day that is actually counted (the range clipped to today). */
  lastDay: string
}

/**
 * A range that starts on the 1st of a month is compared with the same days of the previous month
 * (1–24 listopada vs 1–24 października). Any other range is compared with as many days right before it.
 */
export function rangeBounds(range: DateRange, now = new Date()): RangeBounds {
  const today = warsawToday(now)
  const lastDay = range.to > today ? (range.from > today ? range.from : today) : range.to
  const from = warsawMidnight(range.from)
  const fullEnd = warsawMidnight(addDays(lastDay, 1))
  const to = new Date(Math.min(fullEnd.getTime(), Math.max(now.getTime(), from.getTime())))
  const length = to.getTime() - from.getTime()
  if (range.from === monthStart(range.from) && range.to <= monthEnd(range.from)) {
    const previousFrom = warsawMidnight(shiftMonth(range.from, -1))
    return { from, to, previousFrom, previousTo: new Date(Math.min(previousFrom.getTime() + length, from.getTime())), previousKind: 'month', lastDay }
  }
  const days = daysBetween(range.from, lastDay)
  return { from, to, previousFrom: warsawMidnight(addDays(range.from, -days)), previousTo: from, previousKind: 'period', lastDay }
}

export const rangeQuery = (range: DateRange) => `from=${range.from}&to=${range.to}`
