'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { Check, Gamepad2, Loader2, Mail, Send, TreePine, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatMoney } from '@/lib/marketing'
import { CHALLENGE_STAGES } from '@/lib/christmas'
import { CHRISTMAS_ADMIN_KEY, itemsMenuValue, type ChristmasAdminChallenge, type ChristmasAdminData, type ChristmasAdminSettings } from '@/lib/christmas-admin'
import { EconomicsNote, fetchJson, Metric } from './economics-parts'
import { useStarCost } from './use-star-cost'
import { TabIntro } from './help-parts'
import { ChristmasChallengeRow } from './christmas-challenge-row'
import { ChristmasSettingsForm } from './christmas-settings-form'

const dayLabel = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–')

export function WorkshopChristmas() {
  const { data, error, isLoading, mutate } = useSWR<ChristmasAdminData>(CHRISTMAS_ADMIN_KEY, fetchJson)
  const star = useStarCost()

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:p-4">{error.message}</p>
  if (isLoading || star.isLoading || !data) return <div className="flex justify-center p-10"><Loader2 className="size-6 animate-spin text-primary" aria-label="Wczytywanie" /></div>

  const { settings, challenges, stats, menu } = data
  const gift = stats.gift ?? { players: 0, games: 0, median_best: 0, top_score: 0, games_per_player: 0 }
  const food = star.foodCostPercent
  const starMenuValue = star.data?.menuValue ?? 0
  const statByKey = new Map(stats.challenges.map((s) => [s.key, s]))
  const couponCost = (c: ChristmasAdminChallenge) => (itemsMenuValue(c.reward_items ?? [], menu) * food) / 100

  const starsIssued = stats.challenges.reduce((sum, s) => sum + s.stars_issued, 0)
  const couponsIssued = stats.challenges.reduce((sum, s) => sum + s.coupons, 0)
  const couponsUsed = stats.challenges.reduce((sum, s) => sum + s.coupons_used, 0)
  const couponsUsedCost = challenges.reduce((sum, c) => sum + (statByKey.get(c.key)?.coupons_used ?? 0) * couponCost(c), 0)
  const couponsOpenCost = challenges.reduce((sum, c) => sum + ((statByKey.get(c.key)?.coupons ?? 0) - (statByKey.get(c.key)?.coupons_used ?? 0)) * couponCost(c), 0)
  const realizedCost = starsIssued * star.starCost + couponsUsedCost

  const active = challenges.filter((c) => c.active)
  const maxPerCustomer = active.reduce((sum, c) => sum + c.stars * star.starCost + couponCost(c), 0)
  const maxPerCustomerMenu = active.reduce((sum, c) => sum + c.stars * starMenuValue + itemsMenuValue(c.reward_items ?? [], menu), 0)
  const prizesCost = settings.prizes.reduce((sum, p) => sum + (itemsMenuValue(p.items, menu) * food) / 100, 0) + 7 * settings.runner_up_stars * star.starCost

  const participantAvg = stats.participants ? stats.participant_orders / stats.participants : 0
  const otherAvg = stats.other_customers ? stats.other_orders / stats.other_customers : 0
  const totalCost = realizedCost + (settings.finalized_at ? prizesCost : 0)
  const roi = totalCost > 0 ? stats.participant_revenue / totalCost : 0
  const maxDaily = Math.max(1, ...stats.daily.map((d) => d.games + (d.gift_games ?? 0)))
  const maxBucket = Math.max(1, ...stats.buckets.map((b) => b.count))

  async function patch(body: object) {
    try {
      const response = await fetch(CHRISTMAS_ADMIN_KEY, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error ?? 'Nie udało się zapisać.')
      await mutate(result, { revalidate: false })
      toast.success('Zapisano')
      return true
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Nie udało się zapisać.')
      return false
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <TabIntro
        icon={TreePine}
        title="Święta: gra i zadania"
        lead="Świąteczny Burger (ranking z nagrodami) i świąteczne zadania w Yummy Club. Zadania na start dają Stars, zadania z zamówieniami – kupony na jedzenie, które klient wykorzystuje przy kolejnej wizycie."
        steps={[
          'Sprawdź wyniki i koszt na górze – liczymy go z wartości Stars i kosztu surowca.',
          'Kliknij zadanie, żeby zmienić nagrodę, cel albo je wyłączyć.',
          'Na dole ustawisz termin, ważność kuponów i nagrody dla TOP 3.',
        ]}
      />

      <section aria-labelledby="xm-results" className="flex flex-col gap-3">
        <h2 id="xm-results" className="text-base font-black text-zinc-900">Wyniki</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Uczestnicy" value={stats.participants} hint={`${pct(stats.participants, stats.club_members)} klubu (${stats.club_members})`} tone={stats.participants > 0 ? 'good' : 'default'} />
          <Metric label="Świąteczny Burger" value={stats.games} hint={`${stats.players} graczy · ${stats.games_per_player} gier / gracza`} />
          <Metric label="Łap Prezenty" value={gift.games} hint={`${gift.players} graczy · ${gift.games_per_player} gier / gracza`} />
          <Metric label="Dzisiaj (obie gry)" value={stats.today_games} hint={`${stats.today_players} graczy${stats.flagged ? ` · ${stats.flagged} podejrzanych` : ''}`} />
          <Metric label="Grają w obie" value={stats.both_games_players ?? 0} hint={`${pct(stats.both_games_players ?? 0, Math.max(stats.players, gift.players))} graczy – najbardziej zaangażowani`} />
          <Metric label="Burger: mediana / rekord" value={`${stats.median_best} / ${stats.top_score}`} hint={`Średnia najlepszych: ${stats.avg_best} warstw`} />
          <Metric label="Prezenty: mediana / rekord" value={`${gift.median_best} / ${gift.top_score}`} hint="najlepsze wyniki graczy (pkt)" />
          <Metric label="Kupony z zadań" value={`${couponsUsed} / ${couponsIssued}`} hint={`użyte / wydane · ${pct(couponsUsed, couponsIssued)} realizacji`} />
          <Metric label="Stars z zadań" value={starsIssued} hint={`ok. ${formatMoney(starsIssued * star.starCost)} surowca`} />
          <Metric label="Zamówienia uczestników" value={stats.participant_orders} hint={`${formatMoney(stats.participant_revenue)} obrotu w trakcie`} tone="good" />
          <Metric
            label="Częstotliwość"
            value={`${participantAvg.toFixed(2)} vs ${otherAvg.toFixed(2)}`}
            hint="zamówień / osobę: uczestnicy vs reszta klubu"
            tone={participantAvg > otherAvg ? 'good' : 'default'}
          />
        </div>
      </section>

      <section aria-labelledby="xm-cost" className="flex flex-col gap-3">
        <h2 id="xm-cost" className="text-base font-black text-zinc-900">Ile to kosztuje?</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Koszt do tej pory" value={formatMoney(realizedCost)} hint="Stars + użyte kupony (surowiec)" />
          <Metric label="Kupony w obiegu" value={formatMoney(couponsOpenCost)} hint="Koszt, jeśli wszystkie zostaną użyte" tone="warn" />
          <Metric label="Nagrody rankingu" value={formatMoney(prizesCost)} hint="TOP 3 + miejsca 4–10, jednorazowo" />
          <Metric label="Obrót / koszt" value={roi > 0 ? `${roi.toFixed(0)}×` : '–'} hint="Obrót uczestników na 1 zł kosztu" tone={roi >= 10 ? 'good' : 'default'} />
        </div>
        <EconomicsNote>
          <p>
            Jeden klient, który wykona wszystkie aktywne zadania, widzi nagrody warte <strong className="tabular-nums">{formatMoney(maxPerCustomerMenu)}</strong>, a Ciebie kosztuje najwyżej <strong className="tabular-nums">{formatMoney(maxPerCustomer)}</strong> surowca – i to dopiero po co najmniej 5 zamówieniach. Kupony wymagają kolejnej wizyty, więc każdy z nich to dodatkowe zamówienie.
          </p>
        </EconomicsNote>
      </section>

      <section aria-labelledby="xm-activity" className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <h2 id="xm-activity" className="flex items-center gap-2 text-sm font-black text-zinc-900"><Gamepad2 className="size-4 text-primary" aria-hidden="true" />Gry dziennie (30 dni)</h2>
          {stats.daily.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500">Brak gier – wykres pojawi się po starcie wydarzenia.</p>
          ) : (
            <ul className="mt-4 flex h-36 items-end gap-1" aria-label="Liczba gier dziennie">
              {stats.daily.map((d) => {
                const giftGames = d.gift_games ?? 0
                const label = `${dayLabel.format(new Date(d.day))}: Burger ${d.games}, Prezenty ${giftGames}, ${d.players} graczy`
                return (
                  <li key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={label}>
                    <span className="w-full rounded-t bg-[#1f7a4a]/80" style={{ height: `${(giftGames / maxDaily) * 100}%` }} />
                    <span className="w-full bg-primary/80" style={{ height: `${(d.games / maxDaily) * 100}%` }} />
                    <span className="sr-only">{label}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {stats.daily.length > 0 && (
            <p className="mt-2 flex gap-3 text-[11px] text-zinc-500">
              <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-primary/80" aria-hidden="true" />Świąteczny Burger</span>
              <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-[#1f7a4a]/80" aria-hidden="true" />Łap Prezenty</span>
            </p>
          )}
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-black text-zinc-900">Najlepsze wyniki graczy</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {stats.buckets.map((b) => (
              <li key={b.label} className="flex items-center gap-2 text-xs">
                <span className="w-12 shrink-0 font-semibold tabular-nums text-zinc-600">{b.label}</span>
                <span className="h-3 flex-1 overflow-hidden rounded-full bg-zinc-100">
                  <span className="block h-full rounded-full bg-amber-500" style={{ width: `${(b.count / maxBucket) * 100}%` }} />
                </span>
                <span className="w-8 shrink-0 text-right font-bold tabular-nums text-zinc-900">{b.count}</span>
              </li>
            ))}
          </ul>
          {stats.leaderboard.length > 0 && (
            <ol className="mt-4 flex flex-col gap-1 border-t border-zinc-100 pt-3 text-xs">
              {stats.leaderboard.slice(0, 5).map((r) => (
                <li key={r.rank} className="flex justify-between gap-2"><span className="truncate"><strong>{r.rank}.</strong> {r.name}</span><span className="font-bold tabular-nums">{r.score}</span></li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section aria-labelledby="xm-challenges" className="flex flex-col gap-3">
        <div>
          <h2 id="xm-challenges" className="text-base font-black text-zinc-900">Zadania i lejek</h2>
          <p className="text-sm text-zinc-500">„Wykonało” = spełnia warunek, „odebrało” = kliknęło po nagrodę. Kliknij zadanie, żeby je edytować.</p>
        </div>
        {CHALLENGE_STAGES.map((stage) => {
          const items = challenges.filter((c) => c.stage === stage.id)
          if (items.length === 0) return null
          return (
            <div key={stage.id} className="flex flex-col gap-2">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-zinc-400">{stage.label}</p>
              <ul className="flex flex-col gap-2">
                {items.map((challenge) => (
                  <ChristmasChallengeRow
                    key={`${challenge.key}-${challenge.stars}-${challenge.active}-${challenge.reward_title}-${challenge.target}`}
                    challenge={challenge}
                    stat={statByKey.get(challenge.key)}
                    menu={menu}
                    starCost={star.starCost}
                    starMenuValue={starMenuValue}
                    foodCostPercent={food}
                    clubMembers={stats.club_members}
                    onSave={(c) => patch({ challenge: c })}
                  />
                ))}
              </ul>
            </div>
          )
        })}
      </section>

      <section aria-label="Ustawienia wydarzenia" className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4">
        <ChristmasSettingsForm
          key={settings.starts_at + settings.ends_at + JSON.stringify(settings.prizes) + settings.runner_up_stars + settings.coupon_days}
          settings={settings}
          menu={menu}
          foodCostPercent={food}
          starCost={star.starCost}
          onSave={(s: Partial<ChristmasAdminSettings>) => patch({ settings: s })}
        />
      </section>

      {settings.finalized_at && <ChristmasWinnersAdminSection />}
    </div>
  )
}

type AdminWinner = {
  game: 'stack' | 'gift'
  place: number
  score: number
  prize: string
  stars: number
  code: string | null
  emailed_at: string | null
  full_name: string | null
  email: string | null
}

function ChristmasWinnersAdminSection() {
  const { data, isLoading, mutate } = useSWR<{ winners: AdminWinner[] }>('/api/workshop/christmas/emails', fetchJson)
  const [testEmail, setTestEmail] = useState('')
  const [busy, setBusy] = useState<'test' | 'all' | null>(null)

  const winners = data?.winners ?? []
  const unsentCount = winners.filter((w) => !w.emailed_at && w.email).length

  async function send(action: 'send_test' | 'send_all') {
    setBusy(action === 'send_test' ? 'test' : 'all')
    try {
      const response = await fetch('/api/workshop/christmas/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'send_test' ? { action, testEmail: testEmail.trim() || undefined } : { action }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error ?? 'Nie udało się wysłać wiadomości.')
      if (action === 'send_test') {
        toast.success(`Wysłano 2 maile testowe na ${payload.to}`)
      } else {
        toast.success(`Wysłano ${payload.sent} wiadomości do zwycięzców`)
        await mutate({ winners: payload.winners ?? winners }, { revalidate: false })
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Nie udało się wysłać wiadomości.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-labelledby="xm-winners" className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="xm-winners" className="flex items-center gap-2 text-base font-black text-zinc-900">
            <Trophy className="size-4 text-primary" aria-hidden="true" />
            Zwycięzcy i wysyłka maili
          </h2>
          <p className="text-xs text-zinc-500">
            Rozliczono {winners.length} nagród (wysłano: {winners.length - unsentCount}, oczekuje: {unsentCount}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="email"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="Adres e-mail na 2 testy..."
            className="h-9 w-56 text-xs"
          />
          <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => send('send_test')}>
            {busy === 'test' ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Mail className="mr-1.5 size-3.5" />}
            Wyślij 2 testy
          </Button>
          <Button type="button" size="sm" disabled={busy !== null || unsentCount === 0} onClick={() => send('send_all')}>
            {busy === 'all' ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Send className="mr-1.5 size-3.5" />}
            Wyślij do wszystkich ({unsentCount})
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-zinc-500">Wczytywanie zwycięzców...</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(['stack', 'gift'] as const).map((game) => (
            <div key={game} className="rounded-lg border border-zinc-100 bg-zinc-50/70 p-3">
              <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-zinc-700">
                {game === 'stack' ? 'Świąteczny Burger (TOP 10)' : 'Łap Prezenty (TOP 10)'}
              </p>
              <ul className="flex flex-col gap-1.5 text-xs">
                {winners
                  .filter((w) => w.game === game)
                  .map((w) => (
                    <li key={`${w.game}-${w.place}`} className="flex items-center justify-between gap-2 rounded-md bg-white px-2.5 py-1.5 ring-1 ring-zinc-200/70">
                      <span className="min-w-0 truncate">
                        <strong>{w.place}.</strong> {w.full_name || 'Gracz'} ({w.score}) - {w.code ?? `+${w.stars} Stars`}
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold text-zinc-500">
                        {w.emailed_at ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <Check className="size-3" /> Wysłano
                          </span>
                        ) : (
                          'Oczekuje'
                        )}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
