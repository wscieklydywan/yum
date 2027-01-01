'use client'

import { useState } from 'react'
import { ratio } from '@/lib/analytics'
import { CLUB_SEGMENTS } from '@/lib/marketing-dashboard'
import { cn } from '@/lib/utils'
import { ClubAgeNote } from '../marketing/marketing-stats'
import { Repeat, UserMinus, Users } from 'lucide-react'
import { Bar, DataTable, HowTo, LoadState, PeriodPicker, Section, ViewHeader, formatCount, formatMoney, formatPercent, useAnalytics } from './analytics-parts'
import { HeroPanel, Insight } from './hero-panel'

const BUYER_SEGMENTS = [
  { key: 'vip', label: 'Najlepsi', hint: '5 lub więcej zamówień i byli w ostatnich 30 dniach' },
  { key: 'regular', label: 'Stali', hint: '2–4 zamówienia i byli w ostatnich 30 dniach' },
  { key: 'oneTime', label: 'Jednorazowi', hint: '1 zamówienie, w ostatnich 30 dniach' },
  { key: 'atRisk', label: 'Znikają', hint: 'ostatnie zamówienie 31–90 dni temu' },
  { key: 'lost', label: 'Utraceni', hint: 'ostatnie zamówienie ponad 90 dni temu' },
] as const

const HOW_TO: Array<[string, string]> = [
  ['Klubowicze', 'Osoby z kontem w klubie. Te same liczby co w „Zdrowie klubu” na pulpicie. Liczy się zamówienie albo zebranie / wydanie Stars. Ręczne poprawki punktów przez obsługę się nie liczą.'],
  ['Wszyscy kupujący', 'Każdy, kto zamówił – też bez konta. Rozpoznajemy go po koncie albo po numerze telefonu.'],
  ['Nowy', 'Pierwsze zamówienie w życiu złożył w wybranym okresie.'],
  ['Powracający', 'Zamówił w tym okresie, ale kupował już wcześniej.'],
  ['Dlaczego nikogo nie ma w „Uśpieni”?', 'Uśpiony = nic nie robił od ponad 90 dni. Jeśli klub albo sklep działa krócej, ta grupa musi być pusta.'],
]

const date = (value: string) => new Date(value).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: '2-digit' })

export function CustomersAnalyticsView() {
  const [days, setDays] = useState(30)
  const { data, error, isLoading } = useAnalytics(days)
  const c = data?.customers
  const club = data?.club
  const segmentMax = c ? Math.max(...Object.values(c.segments)) : 0

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Klienci" description="Kto kupuje, kto wraca, a kto przestał przychodzić." action={<PeriodPicker value={days} onChange={setDays} />} />
      <HowTo items={HOW_TO} />
      <LoadState error={error} loading={isLoading && !data} />
      {c && club && (
        <>
          <HeroPanel id="customers-hero" eyebrow={`Kupujący · ostatnie ${days} dni`} value={formatCount(c.active)} icon={Users}
            sentence={c.active ? <><strong className="text-sky-300">{formatCount(c.new)}</strong> to nowi klienci, a <strong className="text-emerald-300">{formatCount(c.returning)}</strong> już u Was kupowało.</> : 'Brak zamówień w tym okresie.'}
            segments={[{ key: 'new', label: 'Nowi', value: c.new, color: 'bg-sky-400' }, { key: 'ret', label: 'Powracający', value: c.returning, color: 'bg-emerald-400' }]}
            segmentsNote="Cały pasek = wszyscy kupujący w okresie (z kontem i bez)."
            cells={[
              { label: 'Nowi', value: formatCount(c.new), hint: `${formatPercent(ratio(c.new * 100, c.active))} kupujących`, dot: 'bg-sky-400' },
              { label: 'Powracający', value: formatCount(c.returning), hint: `${formatPercent(ratio(c.returning * 100, c.active))} kupujących`, dot: 'bg-emerald-400' },
              { label: 'Średnie zamówienie', value: formatMoney(c.avgBasket), hint: `${formatCount(c.avgOrdersPerCustomer)} zamówienia na osobę` },
              { label: 'Co ile dni wracają', value: c.avgDaysBetween ? `${formatCount(c.avgDaysBetween)} dni` : '–', hint: 'u osób z 2+ zamówieniami' },
            ]} />

          <div className="grid gap-2.5 md:grid-cols-2">
            <Insight icon={Repeat} title={`${formatCount(c.repeatInPeriod)} osób zamówiło 2 lub więcej razy`} tone={ratio(c.repeatInPeriod * 100, c.active) !== null && (ratio(c.repeatInPeriod * 100, c.active) ?? 0) >= 20 ? 'good' : 'info'}>
              {`To ${formatPercent(ratio(c.repeatInPeriod * 100, c.active))} kupujących. Im więcej osób wraca, tym mniej trzeba wydawać na reklamy.`}
            </Insight>
            <Insight icon={UserMinus} title={c.segments.atRisk ? `${formatCount(c.segments.atRisk)} osób zaczyna znikać` : 'Nikt nie znika'} tone={c.segments.atRisk ? 'warn' : 'good'}>
              {c.segments.atRisk ? 'Ostatnio zamawiali 31–90 dni temu. Wyślij im kod rabatowy (Promocje i kody), zanim zapomną o Was na dobre.' : 'Nie ma klientów, którzy przestali zamawiać 31–90 dni temu.'}
            </Insight>
          </div>

          <Section title="Klubowicze – stan na dziś" description={`${formatCount(club.total)} osób z kontem. Te same liczby co na pulpicie.`}>
            <div className="flex h-3 overflow-hidden rounded-full bg-zinc-100" role="img" aria-label={CLUB_SEGMENTS.map((s) => `${s.label}: ${club[s.key]}`).join(', ')}>
              {CLUB_SEGMENTS.map((s) => club[s.key] > 0 && <div key={s.key} className={s.className} style={{ width: `${(club[s.key] / Math.max(1, club.total)) * 100}%` }} />)}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
              {CLUB_SEGMENTS.map((s) => (
                <li key={s.key} className="min-w-0 rounded-xl bg-zinc-50 px-3 py-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-700"><span className={cn('size-2 shrink-0 rounded-full', s.className)} aria-hidden="true" />{s.label}</span>
                  <span className="block text-lg font-black tabular-nums text-zinc-900">{formatCount(club[s.key])}</span>
                  <span className="block text-pretty text-[11px] leading-tight text-zinc-500">{s.hint}</span>
                </li>
              ))}
            </ul>
            <ClubAgeNote since={club.since} />
          </Section>

          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[1fr_1.6fr]">
            <Section title="Wszyscy kupujący – stan na dziś" description={`${formatCount(c.total)} osób (konto lub telefon). Tylko zamówienia.`}>
              <ul className="flex flex-col gap-3">
                {BUYER_SEGMENTS.map((s) => (
                  <li key={s.key} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-semibold text-zinc-800">{s.label}</span>
                      <span className="tabular-nums font-bold">{formatCount(c.segments[s.key])}</span>
                    </div>
                    <Bar value={c.segments[s.key]} max={segmentMax} className={s.key === 'atRisk' ? 'bg-amber-500' : s.key === 'lost' ? 'bg-zinc-400' : undefined} />
                    <p className="text-[11px] text-zinc-500">{s.hint}</p>
                  </li>
                ))}
              </ul>
            </Section>
            <Section title="Kto wydał najwięcej w tym okresie" description={`Liczymy wydane zamówienia (bez anulowanych). „W okresie” = ostatnie ${days} dni, „Od początku” = cała historia klienta.`}>
              <DataTable empty="Brak zamówień."
                head={[{ label: 'Klient' }, { label: `Zamówień w okresie`, align: 'right' }, { label: 'Wydał w okresie', align: 'right' }, { label: 'Zamówień od początku', align: 'right' }, { label: 'Pierwsze zamówienie', align: 'right' }]}
                rows={c.top.map((t) => [t.name || 'Bez nazwy', formatCount(t.period_orders), formatMoney(t.period_net), formatCount(t.lifetime_orders), date(t.first_at)])} />
            </Section>
          </div>
        </>
      )}
    </div>
  )
}
