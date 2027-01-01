export type PointsBurstDetail = { delta: number; total: number }

const EVENT = 'yummy:points-burst'

/** Pokazuje subtelną animację zmiany salda: „+100 pkt” nad palcem i mały portfel z odliczaniem. */
export function burstPoints(delta: number, total: number) {
  if (typeof window === 'undefined' || !delta) return
  window.dispatchEvent(new CustomEvent<PointsBurstDetail>(EVENT, { detail: { delta, total } }))
}

export function onPointsBurst(listener: (detail: PointsBurstDetail) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<PointsBurstDetail>).detail)
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}
