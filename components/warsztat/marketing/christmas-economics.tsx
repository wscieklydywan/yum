'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { CheckCircle2, Clock, Gamepad2, Gift, Loader2, Sparkles, TreePine, Trophy, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EconomicsNote, Metric, fetchJson } from './economics-parts'
import type { WinnerSummaryItem } from '@/app/api/workshop/christmas-economics/route'

type EconomicsSummary = {
  starts_at: string
  ends_at: string
  period_end: string
  star_value: number
  food_cost_percent: number
  stars: { advent: number; challenge: number; game: number; granted: number; used: number; used_payment: number; used_other: number; outstanding: number; holders: number }
  coupons: { issued: number; used: number; waiting: number; used_menu_value: number; discount_used: number; by_source: Record<string, number> }
  participants: { people: number; orders: number; revenue: number; before_orders: number; before_revenue: number; new_customers: number }
  links: { links: number; visits: number; orders: number; revenue: number; outsider_orders: number; outsider_revenue: number }
  games: {
    stackGames: number
    stackPlayers: number
    stackTopScore: number
    giftGames: number
    giftPlayers: number
    giftTopScore: number
    totalGames: number
    bothPlayers: number
    clubMembers: number
  }
  advent: {
    opens: number
    players: number
    stars: number
    couponsIssued: number
    couponsUsed: number
    days: number
    activeDays: number
    perDay: { day: number; opens: number }[]
  }
  winners: WinnerSummaryItem[]
}

const KEY = '/api/workshop/christmas-economics'
const pln = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('pl-PL')
const day = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long' })
const shortDate = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short' })

export function ChristmasEconomics() {
  const { data, error, isLoading } = useSWR<EconomicsSummary>(KEY, fetchJson)
  const [showAllPlaces, setShowAllPlaces] = useState(false)

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error.message}</p>
  if (isLoading || !data) return <div className="flex justify-center p-6"><Loader2 className="size-5 animate-spin text-primary" aria-label="Wczytywanie" /></div>

  const fc = data.food_cost_percent / 100
  const starsPaidCost = data.stars.used_payment * data.star_value
  const starsRewardCost = data.stars.used_other * data.star_value * fc
  const couponCost = data.coupons.used_menu_value * fc
  const cost = starsPaidCost + starsRewardCost + couponCost
  const outstanding = data.stars.outstanding * data.star_value

  const extraRevenue = Math.max(0, data.participants.revenue - data.participants.before_revenue)
  const gain = extraRevenue * (1 - fc) + data.links.outsider_revenue * (1 - fc)
  const result = gain - cost
  const started = new Date(data.period_end) > new Date(data.starts_at)

  const topWinners = data.winners.filter((w) => w.place <= 3)
  const runnerUps = data.winners.filter((w) => w.place > 3)
  const redeemedTop = topWinners.filter((w) => w.status === 'redeemed').length
  const pendingTop = topWinners.filter((w) => w.status === 'pending').length
  const maxAdventDay = Math.max(1, ...data.advent.perDay.map((d) => d.opens))

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* 1. Główny wynik finansowy kampanii */}
      <section aria-labelledby="xe-result" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="xe-result" className="flex items-center gap-2 text-base font-black text-zinc-900">
            <TreePine className="size-4 text-primary" aria-hidden="true" />
            Podsumowanie kampanii świątecznej
          </h2>
          <p className="text-sm text-zinc-600">
            {day.format(new Date(data.starts_at))} - {day.format(new Date(data.ends_at))}.{' '}
            {started ? 'Zestawienie kosztów, przychodów, gier, adwentu i odebranych nagród.' : 'Kampania jeszcze nie ruszyła.'}
          </p>
        </div>

        <div
          className={cn(
            'rounded-2xl border p-4',
            result >= 0 ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50',
          )}
        >
          <p className="text-sm font-semibold text-zinc-700">
            Wydaliście <strong className="tabular-nums">{pln.format(cost)}</strong>, zarobiliście{' '}
            <strong className="tabular-nums">{pln.format(gain)}</strong> na marży.
          </p>
          <p className={cn('mt-1 text-2xl font-black tabular-nums', result >= 0 ? 'text-emerald-700' : 'text-red-600')}>
            {result >= 0 ? '+' : ''}
            {pln.format(result)}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Uczestnicy wydali dodatkowo {num.format(data.stars.outstanding)} Stars wciąż na kontach (maks. {pln.format(outstanding)} rabatu) i mają {data.coupons.waiting} aktywnych kuponów do wykorzystania.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric
            label="Wydaliście (koszt realny)"
            value={pln.format(cost)}
            hint={`Stars + użyte kupony po koszcie jedzenia (${data.food_cost_percent}%)`}
          />
          <Metric
            label="Zarobiliście (marża)"
            value={pln.format(gain)}
            hint={`Marża ${100 - data.food_cost_percent}% z dodatkowego obrotu i linków`}
            tone={gain > 0 ? 'good' : 'default'}
          />
          <Metric
            label="Uczestnicy i zamówienia"
            value={`${num.format(data.participants.people)} os.`}
            hint={`${num.format(data.participants.orders)} zam. · obrót ${pln.format(data.participants.revenue)} (${data.participants.new_customers} nowych)`}
          />
          <Metric
            label="Dodatkowy obrót"
            value={pln.format(extraRevenue)}
            hint={`Przed kampanią ci sami klienci: ${pln.format(data.participants.before_revenue)}`}
            tone={extraRevenue > 0 ? 'good' : 'default'}
          />
        </div>
      </section>

      {/* 2. Gry i Kalendarz adwentowy */}
      <section aria-labelledby="xe-activity" className="flex min-w-0 flex-col gap-3">
        <h2 id="xe-activity" className="flex items-center gap-2 text-base font-black text-zinc-900">
          <Gamepad2 className="size-4 text-primary" aria-hidden="true" />
          Gry i kalendarz adwentowy
        </h2>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric
            label="Rozegranych gier łącznie"
            value={num.format(data.games.totalGames)}
            hint={`Burger: ${num.format(data.games.stackGames)} (${data.games.stackPlayers} os.) · Prezenty: ${num.format(data.games.giftGames)} (${data.games.giftPlayers} os.)`}
          />
          <Metric
            label="Rekordy w grach"
            value={`${data.games.stackTopScore} / ${data.games.giftTopScore}`}
            hint={`Burger (pięter) / Prezenty (pkt) · ${data.games.bothPlayers} os. grało w obie`}
          />
          <Metric
            label="Otwarte okienka adwentowe"
            value={num.format(data.advent.opens)}
            hint={`${num.format(data.advent.players)} różnych osób · aktywne ${data.advent.activeDays} z ${data.advent.days} dni`}
          />
          <Metric
            label="Kupony z adwentu"
            value={`${num.format(data.advent.couponsUsed)} / ${num.format(data.advent.couponsIssued)}`}
            hint={`wykorzystane / rozdane · dodatkowo ${num.format(data.advent.stars)} Stars`}
          />
        </div>

        {data.advent.opens > 0 && (
          <div className="min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-white p-3.5 sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold text-zinc-900">
                <Gift className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>Otwarcia kalendarza adwentowego (1-{data.advent.days} grudnia)</span>
              </p>
              <span className="shrink-0 text-[11px] font-semibold text-zinc-500">Łącznie {num.format(data.advent.opens)} otwarć</span>
            </div>
            <div className="flex h-16 min-w-0 items-end gap-0.5 sm:gap-1" aria-label="Otwarcia okienek adwentowych dziennie">
              {data.advent.perDay.map((d) => (
                <div
                  key={d.day}
                  title={`Dzień ${d.day}: ${d.opens} otwarć`}
                  className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                >
                  <span
                    className="w-full rounded-t bg-primary/80 transition-all"
                    style={{ height: d.opens > 0 ? `${Math.max(12, Math.round((d.opens / maxAdventDay) * 100))}%` : '2px', opacity: d.opens > 0 ? 1 : 0.2 }}
                  />
                  <span
                    className={cn(
                      'text-[9px] font-semibold tabular-nums text-zinc-400',
                      d.day % 2 === 0 && d.day !== data.advent.days && 'hidden sm:inline',
                    )}
                  >
                    {d.day}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Kto odebrał nagrody */}
      <section aria-labelledby="xe-winners" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 id="xe-winners" className="flex items-center gap-2 text-base font-black text-zinc-900">
              <Trophy className="size-4 shrink-0 text-primary" aria-hidden="true" />
              Kto już odebrał nagrody?
            </h2>
            <p className="text-xs text-zinc-500">
              TOP 3 obu gier: odebrano <strong className="text-zinc-800">{redeemedTop}</strong> z <strong className="text-zinc-800">{topWinners.length}</strong> kuponów
              {pendingTop > 0 ? `, czeka na odbiór: ${pendingTop}` : ''}. Miejsca 4-10 dostały Stars automatycznie na konto ({runnerUps.length} osób).
            </p>
          </div>
          {runnerUps.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAllPlaces((v) => !v)}
              className="inline-flex h-8 shrink-0 items-center rounded-full border border-zinc-200 bg-white px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-50"
            >
              {showAllPlaces ? 'Pokaż tylko TOP 3' : `Pokaż też miejsca 4-10 (${runnerUps.length})`}
            </button>
          )}
        </div>

        {data.winners.length === 0 ? (
          <p className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-500">
            Brak rozliczonych zwycięzców w bazie.
          </p>
        ) : (
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            {(['stack', 'gift'] as const).map((game) => {
              const list = data.winners.filter((w) => w.game === game && (showAllPlaces || w.place <= 3))
              return (
                <div key={game} className="min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-white p-3.5">
                  <p className="mb-2.5 text-xs font-extrabold uppercase tracking-wide text-zinc-500">
                    {game === 'stack' ? 'Świąteczny Burger' : 'Łap Prezenty'}
                  </p>
                  <ul className="divide-y divide-zinc-100">
                    {list.map((w) => (
                      <li key={`${w.game}-${w.place}`} className="flex min-w-0 flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
                        <div className="flex min-w-0 items-baseline justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
                            <span className="shrink-0 text-xs font-black tabular-nums text-zinc-400">{w.place}.</span>
                            <span className="min-w-0 truncate text-sm font-bold text-zinc-900">{w.name}</span>
                          </div>
                          <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-500">
                            {w.score} {w.game === 'stack' ? 'pięter' : 'pkt'}
                          </span>
                        </div>
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                          <p className="min-w-0 flex-1 break-words text-xs leading-snug text-zinc-500">
                            {w.code ? `${w.prize} · kod ${w.code}` : w.prize}
                          </p>
                          <WinnerStatusBadge winner={w} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* 4. Szczegóły rozliczenia kosztów i linków */}
      <section aria-labelledby="xe-cost" className="flex min-w-0 flex-col gap-3">
        <h2 id="xe-cost" className="text-base font-black text-zinc-900">Szczegóły kosztów i źródeł</h2>
        <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Stars użyte przy kasie" value={pln.format(starsPaidCost)} hint={`${num.format(data.stars.used_payment)} Stars × ${data.star_value} zł`} />
          <Metric label="Stars wymienione na nagrody" value={pln.format(starsRewardCost)} hint={`${num.format(data.stars.used_other)} Stars (po koszcie jedzenia)`} />
          <Metric label="Wszystkie kupony kampanii" value={pln.format(couponCost)} hint={`${data.coupons.used} użytych z ${data.coupons.issued} · w menu ${pln.format(data.coupons.used_menu_value)}`} />
          <Metric label="Zamówienia z linków FB" value={pln.format(data.links.revenue)} hint={`${data.links.orders} zam. · ${data.links.visits} wejść z ${data.links.links} linków`} />
        </div>
        <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
          <Metric label="Stars: kalendarz" value={num.format(data.stars.advent)} hint="rozdane" />
          <Metric label="Stars: wyzwania" value={num.format(data.stars.challenge)} hint="rozdane" />
          <Metric label="Stars: gry" value={num.format(data.stars.game)} hint="rozdane" />
        </div>
        <EconomicsNote>
          <p>
            Kupony i nagrody liczymy po realnym koszcie surowca ({data.food_cost_percent}% wartości z menu), a zysk to marża ({100 - data.food_cost_percent}%) z dodatkowego obrotu uczestników (porównanych do ich zamówień sprzed startu kampanii) oraz z zamówień nowych osób z linków udostępnienia ({data.links.outsider_orders} zam., {pln.format(data.links.outsider_revenue)}).
          </p>
        </EconomicsNote>
      </section>
    </div>
  )
}

function WinnerStatusBadge({ winner }: { winner: WinnerSummaryItem }) {
  if (winner.status === 'redeemed') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
        Odebrana{winner.redeemedAt ? ` · ${shortDate.format(new Date(winner.redeemedAt))}` : ''}
      </span>
    )
  }
  if (winner.status === 'pending') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
        <Clock className="size-3.5" aria-hidden="true" />
        Czeka na odbiór
      </span>
    )
  }
  if (winner.status === 'stars_credited') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-bold text-zinc-700">
        <Sparkles className="size-3 text-amber-600" aria-hidden="true" />
        +{winner.stars} ★
      </span>
    )
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-bold text-zinc-500">
      <XCircle className="size-3.5" aria-hidden="true" />
      Wygasła
    </span>
  )
}
