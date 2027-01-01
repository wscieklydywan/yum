'use client'

import useSWR from 'swr'
import { AlertTriangle, CalendarClock, CalendarDays, Crown, Gamepad2, Info, Layers, Palette, Repeat, Sparkles, Star, Tag, TicketPercent, TrendingUp, UserMinus, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/marketing'
import { dashboardFetcher, MARKETING_DASHBOARD_KEY, STATS_SWR, type MarketingDashboard, type ScheduleItem } from '@/lib/marketing-dashboard'
import { ProfitSnapshot, defaultProfitKey, usePeriodReport } from '../analytics/profit-snapshot'
import { PromotionsPulse } from './promotion-results'
import { DashboardSkeleton } from './marketing-skeletons'
import { KpiCard, ModuleRow, RowButton, type ProgramStat, type StatusTone } from './dashboard-parts'

const number = new Intl.NumberFormat('pl-PL')
const dayMonth = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' })

const scheduleKind: Record<ScheduleItem['kind'], LucideIcon> = { promo: Tag, code: TicketPercent, event: Gamepad2, content: Star }

export function MarketingDashboard({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error, isLoading } = useSWR<MarketingDashboard>(MARKETING_DASHBOARD_KEY, dashboardFetcher, STATS_SWR)
  // Loaded alongside the dashboard (same key as the panel's first view), so the page appears in one piece.
  const profit = usePeriodReport(defaultProfitKey())

  if (error) return <p className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p>
  if (isLoading || !data || (!profit.data && !profit.error)) return <DashboardSkeleton />

  const { kpi, programs: p } = data
  const gamesLive = [p.games.wheelEnabled, p.games.advent === 'live'].filter(Boolean).length
  const gamesStatus = gamesLive ? { tone: 'on' as const, label: `${gamesLive} aktywne` } : p.games.advent === 'teaser' ? { tone: 'soon' as const, label: 'Wkrótce' } : { tone: 'off' as const, label: 'Wyłączone' }
  const promoStatus = p.promos.active + p.promos.codes > 0 ? { tone: 'on' as const, label: 'Aktywne' } : { tone: 'off' as const, label: 'Brak aktywnych' }

  const cost = kpi.rewardCost
  const modules: Array<ModuleDef> = [
    { id: 'profit', icon: TrendingUp, title: 'Zysk i analityka', description: 'Zysk na czysto, marże i ceny, kampanie reklamowe, analiza klientów i operacje.', detail: cost.costRatio === null ? `Koszt marketingu: ${formatMoney(cost.value)}` : `Marketing: ${formatMoney(cost.value)} · ${cost.costRatio}% sprzedaży klubu`,
      status: { tone: 'on', label: 'Ten miesiąc' }, stats: [{ label: 'Koszt mkt.', value: formatMoney(cost.value) }, { label: '% sprzedaży', value: cost.costRatio === null ? '—' : `${cost.costRatio}%` }, { label: 'Budżet koła', value: cost.budgetPercent === null ? '—' : `${cost.budgetPercent}%`, tone: cost.budgetPercent !== null && cost.budgetPercent >= 90 ? 'soon' : undefined }] },
    { id: 'club-tiers', icon: Crown, featured: true, title: 'Yummy Club', description: `Program lojalnościowy: ${p.club.rate}. Poziomy, nagrody za Stars, baza klientów i stare punkty.`, detail: `+${p.customers.newMembers} nowych w tym miesiącu${p.customers.pendingRecovery ? ` · ${p.customers.pendingRecovery} prośby o punkty` : ''}`,
      status: p.customers.pendingRecovery ? { tone: 'soon', label: `${p.customers.pendingRecovery} prośby` } : { tone: 'on', label: `${number.format(p.club.members)} członków` },
      stats: [{ label: 'Członkowie', value: number.format(p.club.members) }, { label: 'Nowi', value: `+${p.customers.newMembers}` }, { label: 'Prośby', value: String(p.customers.pendingRecovery) }] },
    { id: 'promotions', icon: Tag, title: 'Promocje i kody', description: 'Automatyczne obniżki w wybrane dni i godziny oraz kody rabatowe na ulotki i SMS.', detail: p.promos.maxDiscount ? `Maks. rabat −${p.promos.maxDiscount}%` : 'Obniżki i kody rabatowe',
      status: promoStatus, stats: [{ label: 'Promocje', value: String(p.promos.active), tone: p.promos.active ? 'on' : 'off' }, { label: 'Kody', value: String(p.promos.codes), tone: p.promos.codes ? 'on' : 'off' }, { label: 'Maks. rabat', value: p.promos.maxDiscount ? `−${p.promos.maxDiscount}%` : '—' }] },
    { id: 'wheel', icon: Gamepad2, title: 'Gry i wydarzenia', description: 'Koło fortuny i podsumowanie kampanii świątecznej.', detail: gamesDetail(p.games),
      status: gamesStatus, stats: [{ label: 'Koło', value: p.games.wheelEnabled ? 'Wł.' : 'Wył.', tone: p.games.wheelEnabled ? 'on' : 'off' }, { label: 'Adwent', value: eventLabel(p.games.advent), tone: p.games.advent === 'live' ? 'on' : p.games.advent === 'teaser' ? 'soon' : 'off' }] },
    { id: 'home-slides', icon: Layers, title: 'Zawartość aplikacji', description: 'Slider na stronie głównej aplikacji i wyróżniony burger tygodnia.', detail: p.content.burgerWeek ? `Burger tygodnia${p.content.burgerWeekUntil ? ` do ${dayMonth(p.content.burgerWeekUntil)}` : ''}` : 'Slider i burger tygodnia',
      status: { tone: p.content.visibleSlides ? 'on' : 'off', label: `${p.content.visibleSlides}/${p.content.totalSlides} slajdów` },
      stats: [{ label: 'Slajdy', value: `${p.content.visibleSlides}/${p.content.totalSlides}` }, { label: 'Burger tyg.', value: p.content.burgerWeek ? 'Wł.' : 'Wył.', tone: p.content.burgerWeek ? 'on' : 'off' }, { label: 'Do', value: p.content.burgerWeekUntil ? dayMonth(p.content.burgerWeekUntil) : '—' }] },
  ]

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-[auto_1fr] lg:gap-5">
        <Alerts data={data} onOpen={onOpen} className={cn('lg:col-start-3 lg:row-start-1', data.alerts.length === 0 && 'hidden lg:block')} />
        <div className="min-w-0 lg:col-span-2 lg:col-start-1 lg:row-span-2 lg:row-start-1"><ProfitSnapshot onOpen={onOpen} /></div>
        <Schedule items={data.schedule} onOpen={onOpen} className="lg:col-start-3 lg:row-start-2 lg:self-start" />
      </div>

      <section aria-label="Klienci" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <KpiCard icon={Users} value={number.format(kpi.activeCustomers.value)} label="Aktywni klienci · 30 dni" trend={kpi.activeCustomers} hint={`z ${number.format(kpi.activeCustomers.total)} członków`} />
        <KpiCard icon={Repeat} value={`${kpi.repeatRate.value}%`} label="Powroty · ten miesiąc" trend={kpi.repeatRate} points hint={`${number.format(kpi.repeatRate.repeatCustomers)} z ${number.format(kpi.repeatRate.customers)} klubowiczów, którzy zamówili w tym miesiącu, wróciło po raz drugi`} />
        <KpiCard icon={UserPlus} value={`+${number.format(p.customers.newMembers)}`} label="Nowi klienci" hint="dołączyli do klubu w tym miesiącu" />
        <KpiCard icon={UserMinus} value={number.format(kpi.lifecycle.atRisk)} label="Znikają" hint="ostatnio byli 31–90 dni temu, warto im się przypomnieć" />
      </section>

      <section aria-labelledby="mk-modules" className="flex min-w-0 flex-col gap-2.5">
        <h3 id="mk-modules" className="text-sm font-extrabold text-zinc-900 sm:text-base">Działy</h3>
        <div className="flex min-w-0 flex-col divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
          {modules.map((m) => (
            <ModuleRow key={m.id} featured={m.featured} icon={m.icon} title={m.title} detail={m.detail} status={m.status} stats={m.stats} onClick={() => onOpen(m.id)} />
          ))}
          <ModuleRow icon={Palette} title="Marka" detail="Logo, kolory, czcionki i szablony postów" stats={[]} onClick={() => onOpen('brand-identity')} />
        </div>
      </section>

      <PromotionsPulse onOpen={onOpen} />
    </div>
  )
}

type ModuleDef = { id: string; icon: LucideIcon; title: string; description: string; detail: string; featured?: boolean; status: { tone: StatusTone; label: string }; stats: ProgramStat[] }

function eventLabel(state: string) {
  return state === 'live' ? 'Trwa' : state === 'upcoming' || state === 'teaser' ? 'Wkrótce' : 'Wył.'
}

function Alerts({ data, onOpen, className }: { data: MarketingDashboard; onOpen: (id: string) => void; className?: string }) {
  const count = data.alerts.length
  return (
    <div className={cn('min-w-0 rounded-2xl border p-4 sm:p-5', count ? 'border-red-100 bg-red-50/60' : 'border-emerald-100 bg-emerald-50/60', className)}>
      <h3 className={cn('flex items-center gap-2 text-sm font-extrabold sm:text-base', count ? 'text-primary' : 'text-emerald-700')}>
        {count ? <AlertTriangle className="size-4" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
        {count ? 'Wymaga uwagi' : 'Wszystko gra'}
        {count > 0 && <span className="ml-auto flex size-6 items-center justify-center rounded-full bg-primary text-xs font-black text-white">{count}</span>}
      </h3>
      {count === 0 ? (
        <p className="mt-2 text-sm text-emerald-800/80">Brak spraw do załatwienia.</p>
      ) : (
        <div className="mt-2 flex flex-col">
          {data.alerts.map((alert) => (
            <RowButton key={alert.id} icon={alert.tone === 'info' ? Info : alert.tone === 'warning' ? CalendarClock : AlertTriangle} title={alert.title} detail={alert.detail} onClick={() => onOpen(alert.target)}
              iconClass={cn('bg-white', alert.tone === 'danger' && 'text-primary', alert.tone === 'warning' && 'text-amber-600', alert.tone === 'info' && 'text-sky-600')} />
          ))}
        </div>
      )}
    </div>
  )
}

function Schedule({ items, onOpen, className }: { items: ScheduleItem[]; onOpen: (id: string) => void; className?: string }) {
  return (
    <div className={cn('min-w-0 rounded-2xl bg-zinc-900 p-4 text-white sm:p-5', className)}>
      <h3 className="flex items-center gap-2 text-sm font-extrabold sm:text-base"><CalendarDays className="size-4 text-primary" aria-hidden="true" />Najbliższe terminy</h3>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-white/60">Nic zaplanowanego. Dodaj promocję z datą startu, żeby pojawiła się tutaj.</p>
      ) : (
        <ol className="mt-2 flex flex-col">
          {items.map((item) => {
            const Icon = scheduleKind[item.kind]
            return (
              <li key={item.id}>
                <button type="button" onClick={() => onOpen(item.target)} className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <time dateTime={item.date} className="w-12 shrink-0 rounded-lg bg-white/10 py-1 text-center text-xs font-bold tabular-nums">{dayMonth(item.date)}</time>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{item.title}</span>
                    <span className="flex items-center gap-1 truncate text-[11px] text-white/55"><Icon className="size-3 shrink-0" aria-hidden="true" />{item.detail}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

function gamesDetail(games: MarketingDashboard['programs']['games']) {
  const parts = [games.wheelEnabled ? `Koło: ${games.wheelPrizes} nagród` : 'Koło wyłączone']
  if (games.advent === 'live') parts.push('Adwent trwa')
  else if (games.advent === 'teaser') parts.push(`Adwent od ${dayMonth(games.adventStarts)}`)
  return parts.join(' · ')
}
