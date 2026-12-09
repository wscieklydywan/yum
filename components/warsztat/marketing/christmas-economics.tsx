'use client'

import useSWR from 'swr'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EconomicsNote, Metric, fetchJson } from './economics-parts'

type Economics = {
  starts_at: string
  ends_at: string
  period_end: string
  star_value: number
  food_cost_percent: number
  stars: { advent: number; challenge: number; game: number; granted: number; used: number; used_payment: number; used_other: number; outstanding: number; holders: number }
  coupons: { issued: number; used: number; waiting: number; used_menu_value: number; discount_used: number; by_source: Record<string, number> }
  participants: { people: number; orders: number; revenue: number; before_orders: number; before_revenue: number; new_customers: number }
  links: { links: number; visits: number; orders: number; revenue: number; outsider_orders: number; outsider_revenue: number }
}

const KEY = '/api/workshop/christmas-economics'
const pln = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('pl-PL')
const day = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long' })

export function ChristmasEconomics() {
  const { data, error, isLoading } = useSWR<Economics>(KEY, fetchJson)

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

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="xe-result" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="xe-result" className="text-base font-black text-zinc-900">Czy kampania się opłaca?</h2>
          <p className="text-sm text-zinc-600">
            {day.format(new Date(data.starts_at))} – {day.format(new Date(data.ends_at))}.{' '}
            {started ? 'Liczby od startu do teraz, odświeżane co minutę.' : 'Kampania jeszcze nie ruszyła.'}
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
            Do tego klienci mają jeszcze {num.format(data.stars.outstanding)} Stars z kampanii (maks. {pln.format(outstanding)} rabatu), które mogą wydać później.
          </p>
        </div>
      </section>

      <section aria-labelledby="xe-cost" className="flex flex-col gap-3">
        <h2 id="xe-cost" className="text-base font-black text-zinc-900">Koszty</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Stars wydane na zamówienia" value={pln.format(starsPaidCost)} hint={`${num.format(data.stars.used_payment)} Stars × ${data.star_value} zł`} />
          <Metric label="Stars wymienione na nagrody" value={pln.format(starsRewardCost)} hint={`${num.format(data.stars.used_other)} Stars, liczone kosztem jedzenia`} />
          <Metric label="Kupony zrealizowane" value={pln.format(couponCost)} hint={`${data.coupons.used} z ${data.coupons.issued} · wartość w menu ${pln.format(data.coupons.used_menu_value)}`} />
          <Metric label="Stars czekające u klientów" value={num.format(data.stars.outstanding)} hint={`${data.stars.holders} os. · ${pln.format(outstanding)} jeśli wydadzą`} tone={outstanding > 0 ? 'warn' : 'default'} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Metric label="Rozdane: kalendarz" value={num.format(data.stars.advent)} hint="Stars" />
          <Metric label="Rozdane: wyzwania" value={num.format(data.stars.challenge)} hint="Stars" />
          <Metric label="Rozdane: gry" value={num.format(data.stars.game)} hint="Stars" />
        </div>
        <EconomicsNote>
          <p>
            Stars z kampanii są śledzone osobno od Stars za zakupy i nie liczą się do statusu w Yummy Club. Jeśli klient ma Stars z obu źródeł, najpierw liczymy, że wydał te z kampanii, więc koszt nie jest zaniżony. Kupony i nagrody liczymy po koszcie jedzenia ({data.food_cost_percent}% ceny), bo tyle naprawdę wychodzi z kuchni. {data.coupons.waiting} kuponów jeszcze czeka na użycie.
          </p>
        </EconomicsNote>
      </section>

      <section aria-labelledby="xe-revenue" className="flex flex-col gap-3">
        <h2 id="xe-revenue" className="text-base font-black text-zinc-900">Przychody</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Uczestnicy kampanii" value={num.format(data.participants.people)} hint={`${data.participants.new_customers} nowych klientów`} />
          <Metric
            label="Ich zamówienia w kampanii"
            value={pln.format(data.participants.revenue)}
            hint={`${data.participants.orders} zam. · przed kampanią ${pln.format(data.participants.before_revenue)}`}
          />
          <Metric label="Dodatkowy obrót" value={pln.format(extraRevenue)} hint="w porównaniu z tym samym okresem przed startem" tone={extraRevenue > 0 ? 'good' : 'default'} />
          <Metric
            label="Zamówienia z linków FB"
            value={pln.format(data.links.revenue)}
            hint={`${data.links.orders} zam. · ${data.links.visits} wejść z ${data.links.links} linków`}
          />
        </div>
        <EconomicsNote>
          <p>
            Zysk to marża ({100 - data.food_cost_percent}%) z dodatkowego obrotu uczestników i z zamówień nowych osób, które weszły z linku udostępnienia ({data.links.outsider_orders} zam., {pln.format(data.links.outsider_revenue)}). Porównujemy uczestników z nimi samymi sprzed kampanii, więc zwykłe zakupy stałych klientów nie są doliczane jako zysk z kampanii.
          </p>
        </EconomicsNote>
      </section>
    </div>
  )
}
