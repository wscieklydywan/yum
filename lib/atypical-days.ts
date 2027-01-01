const cache = new Map<number, Set<string>>()

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10)

/** Easter Sunday (Gregorian, anonymous algorithm). */
function easter(year: number) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return Date.UTC(year, month - 1, day)
}

/** Polish public holidays plus New Year's Eve – days when sales don't follow the usual weekday pattern. */
function atypicalDays(year: number) {
  const hit = cache.get(year)
  if (hit) return hit
  const e = easter(year)
  const fromEaster = (days: number) => new Date(e + days * 86_400_000).toISOString().slice(0, 10)
  const set = new Set([
    iso(year, 1, 1), iso(year, 1, 6), fromEaster(0), fromEaster(1), iso(year, 5, 1), iso(year, 5, 3),
    fromEaster(49), fromEaster(60), iso(year, 8, 15), iso(year, 11, 1), iso(year, 11, 11),
    iso(year, 12, 24), iso(year, 12, 25), iso(year, 12, 26), iso(year, 12, 31),
  ])
  cache.set(year, set)
  return set
}

/** `date` as "YYYY-MM-DD" in restaurant time. */
export function isAtypicalDate(date: string) {
  return atypicalDays(Number(date.slice(0, 4))).has(date)
}
