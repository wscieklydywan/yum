'use client'

import { useState } from 'react'
import useSWR from 'swr'
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Crown,
  Disc3,
  Loader2,
  Send,
  Smartphone,
  Sparkles,
  Tag,
  TicketPercent,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { fetchJson, Metric } from './economics-parts'
import { TabIntro } from './help-parts'

const API = '/api/workshop/push/campaigns'

type Category = 'promo' | 'news' | 'wheel' | 'club' | 'custom'
type Audience = 'test' | 'club' | 'all'

type PushStats = {
  totalDevices: number
  clubMemberDevices: number
  guestDevices: number
  androidDevices: number
  appleDevices: number
}

type CampaignRow = {
  id: string
  category: Category
  title: string
  body: string
  url: string
  audience: Audience
  test_email: string | null
  targeted_count: number
  delivered_count: number
  expired_count: number
  failed_count: number
  clicked_count?: number
  sent_by_name: string | null
  created_at: string
}

type ActivePromo = { id: string; title: string; discountPercent: number | null }
type ActiveCode = { id: string; code: string; discountPercent: number | null }

type PushCampaignsResponse = {
  stats: PushStats
  campaigns: CampaignRow[]
  historyTableReady: boolean
  defaultTestEmail: string
  activePromos: ActivePromo[]
  activeCodes: ActiveCode[]
}

type DeliveryReport = {
  targeted: number
  delivered: number
  expired: number
  failed: number
}

const CATEGORY_PRESETS: Array<{
  id: Category
  label: string
  icon: typeof Tag
  title: string
  body: string
  url: string
}> = [
  {
    id: 'promo',
    label: 'Promocja',
    icon: Tag,
    title: 'Gorąca promocja w Yummy!',
    body: 'Sprawdź aktualne zniżki w aplikacji i zamów ulubionego burgera z rabatem.',
    url: '/yummy-club',
  },
  {
    id: 'news',
    label: 'Nowość',
    icon: Sparkles,
    title: 'Nowość w karcie Yummy!',
    body: 'W menu czeka świeża propozycja od naszej kuchni. Wpadnij spróbować!',
    url: '/',
  },
  {
    id: 'wheel',
    label: 'Koło fortuny',
    icon: Disc3,
    title: 'Zakręć kołem fortuny!',
    body: 'Twoje dzienne zakręcenie w Yummy Club czeka — odbierz bonus albo zniżkę.',
    url: '/yummy-club',
  },
  {
    id: 'club',
    label: 'Yummy Club',
    icon: Crown,
    title: 'Sprawdź swoje Stars w Clubie',
    body: 'Zbieraj punkty za zamówienia i wymieniaj je na darmowe burgery i dodatki.',
    url: '/yummy-club',
  },
  {
    id: 'custom',
    label: 'Własna',
    icon: BellRing,
    title: '',
    body: '',
    url: '/yummy-club',
  },
]

const CATEGORY_LABELS: Record<Category, string> = {
  promo: 'Promocja',
  news: 'Nowość',
  wheel: 'Koło fortuny',
  club: 'Yummy Club',
  custom: 'Własne',
}

const URL_OPTIONS = [
  { value: '/yummy-club', label: 'Yummy Club (/yummy-club)' },
  { value: '/', label: 'Menu i zamówienia (/)' },
  { value: '/o-nas', label: 'O nas (/o-nas)' },
]

const EMOJIS = ['🍔', '🔥', '🎁', '🎉', '⭐', '🍟']

const dateFormat = new Intl.DateTimeFormat('pl-PL', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export function WorkshopCustomerPush() {
  const { data, error, isLoading, mutate } = useSWR<PushCampaignsResponse>(API, fetchJson)

  const [category, setCategory] = useState<Category>('promo')
  const [title, setTitle] = useState(CATEGORY_PRESETS[0].title)
  const [body, setBody] = useState(CATEGORY_PRESETS[0].body)
  const [urlChoice, setUrlChoice] = useState('/yummy-club')
  const [customUrl, setCustomUrl] = useState('/yummy-club')
  const [audience, setAudience] = useState<Audience>('test')
  const [testEmail, setTestEmail] = useState('')
  const [confirmingMass, setConfirmingMass] = useState(false)
  const [sending, setSending] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [clearingAll, setClearingAll] = useState(false)
  const [lastReport, setLastReport] = useState<{ campaignId: string; report: DeliveryReport; title: string; audience: Audience; testEmail?: string } | null>(null)
  const [localHistory, setLocalHistory] = useState<CampaignRow[]>([])

  const effectiveUrl = urlChoice === '__custom' ? (customUrl.startsWith('/') ? customUrl : `/${customUrl}`) : urlChoice

  function applyPreset(presetId: Category) {
    setCategory(presetId)
    setConfirmingMass(false)
    const preset = CATEGORY_PRESETS.find((p) => p.id === presetId)
    if (!preset || presetId === 'custom') return
    setTitle(preset.title)
    setBody(preset.body)
    setUrlChoice(preset.url)
  }

  function applyActivePromo(promo: ActivePromo) {
    setCategory('promo')
    setConfirmingMass(false)
    setTitle(promo.discountPercent ? `Promocja −${promo.discountPercent}%: ${promo.title}` : `Promocja: ${promo.title}`)
    setBody(`Skorzystaj z oferty „${promo.title}” w aplikacji Yummy Rybnik!`)
    setUrlChoice('/')
  }

  function applyActiveCode(code: ActiveCode) {
    setCategory('promo')
    setConfirmingMass(false)
    setTitle(`Kod rabatowy: ${code.code}`)
    setBody(
      code.discountPercent
        ? `Wpisz kod ${code.code} w Yummy Club i odbierz −${code.discountPercent}% rabatu!`
        : `Wpisz kod ${code.code} w Yummy Club i odbierz niespodziankę!`,
    )
    setUrlChoice('/yummy-club')
  }

  function reuseCampaign(item: CampaignRow) {
    setCategory(item.category)
    setTitle(item.title)
    setBody(item.body)
    const knownUrl = URL_OPTIONS.some((o) => o.value === item.url)
    setUrlChoice(knownUrl ? item.url : '__custom')
    setCustomUrl(item.url)
    setConfirmingMass(false)
    toast.info('Wczytano treść do edytora')
  }

  async function handleSend() {
    if (sending) return
    const cleanTitle = title.trim()
    const cleanBody = body.trim()
    if (cleanTitle.length < 2 || cleanBody.length < 2) {
      toast.error('Uzupełnij tytuł i treść powiadomienia.')
      return
    }
    if (audience === 'test' && !testEmail.trim().includes('@')) {
      toast.error('Podaj poprawny adres e-mail konta testowego.')
      return
    }
    if (audience !== 'test' && !confirmingMass) {
      setConfirmingMass(true)
      return
    }

    setSending(true)
    setConfirmingMass(false)
    try {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          title: cleanTitle,
          body: cleanBody,
          url: effectiveUrl,
          audience,
          testEmail: audience === 'test' ? testEmail.trim() : undefined,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error ?? 'Nie udało się wysłać powiadomień.')

      const report = payload.report as DeliveryReport
      const campaign = payload.campaign as CampaignRow
      const nextStats = payload.stats as PushStats

      setLastReport({
        campaignId: campaign.id,
        report,
        title: cleanTitle,
        audience,
        testEmail: audience === 'test' ? testEmail.trim() : undefined,
      })

      if (payload.historySaved) {
        await mutate(
          (current) =>
            current
              ? {
                  ...current,
                  stats: nextStats,
                  campaigns: [campaign, ...current.campaigns].slice(0, 5),
                }
              : current,
          { revalidate: false },
        )
      } else {
        setLocalHistory((prev) => [campaign, ...prev].slice(0, 5))
        await mutate((current) => (current ? { ...current, stats: nextStats } : current), { revalidate: false })
      }

      if (report.delivered > 0) {
        toast.success(`Dostarczono do ${report.delivered} z ${report.targeted} urządzeń`)
      } else {
        toast.warning(`Brak aktywnych doręczeń (wygasłe: ${report.expired}, błędy: ${report.failed})`)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Błąd wysyłki powiadomień.')
    } finally {
      setSending(false)
    }
  }

  async function deleteCampaign(id: string) {
    if (deletingId || clearingAll) return
    if (!data?.historyTableReady || id.startsWith('local-')) {
      setLocalHistory((prev) => prev.filter((item) => item.id !== id))
      if (lastReport?.campaignId === id) setLastReport(null)
      toast.success('Usunięto wpis')
      return
    }
    setDeletingId(id)
    try {
      const response = await fetch(`${API}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error ?? 'Nie udało się usunąć wpisu.')
      await mutate((current) => (current ? { ...current, campaigns: payload.campaigns ?? [] } : current), { revalidate: false })
      if (lastReport?.campaignId === id) setLastReport(null)
      toast.success('Usunięto z historii')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Błąd usuwania wpisu.')
    } finally {
      setDeletingId(null)
    }
  }

  async function clearAllCampaigns() {
    if (clearingAll || deletingId) return
    if (!data?.historyTableReady) {
      setLocalHistory([])
      setLastReport(null)
      toast.success('Wyczyszczono historię')
      return
    }
    setClearingAll(true)
    try {
      const response = await fetch(`${API}?all=1`, { method: 'DELETE' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error ?? 'Nie udało się wyczyścić historii.')
      await mutate((current) => (current ? { ...current, campaigns: [] } : current), { revalidate: false })
      setLastReport(null)
      toast.success('Wyczyszczono historię i raporty')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Błąd czyszczenia historii.')
    } finally {
      setClearingAll(false)
    }
  }

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:p-4">{error.message}</p>
  if (isLoading || !data) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="size-6 animate-spin text-primary" aria-label="Wczytywanie" />
      </div>
    )
  }

  const { stats, activePromos, activeCodes } = data
  const historyRows = data.historyTableReady ? data.campaigns : localHistory
  const targetCount =
    audience === 'all' ? stats.totalDevices : audience === 'club' ? stats.clubMemberDevices : null

  return (
    <div className="flex flex-col gap-6">
      <TabIntro
        icon={BellRing}
        title="Powiadomienia push do klientów"
        lead="Wysyłaj powiadomienia bezpośrednio na telefony klientów, którzy włączyli powiadomienia w Yummy Club lub przy zamówieniu. Najpierw możesz wysłać bezpieczny test tylko na jedno konto."
        steps={[
          'Wybierz typ wiadomości (Promocja, Nowość, Koło fortuny) lub wpisz własną treść.',
          'Sprawdź podgląd po prawej stronie i wybierz odbiorców — domyślnie „Test na jedno konto”.',
          'Po wysyłce od razu zobaczysz, do ilu urządzeń push został dostarczony, a wygasłe subskrypcje wyczyszczą się same.',
        ]}
      />

      {/* Live Reach Metrics */}
      <section aria-label="Zasięg powiadomień" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          label="Wszystkie urządzenia"
          value={stats.totalDevices}
          hint="aktywne zapisy w bazie"
          tone={stats.totalDevices > 0 ? 'good' : 'default'}
        />
        <Metric
          label="Klubowicze (zalogowani)"
          value={stats.clubMemberDevices}
          hint={`${stats.guestDevices} gości bez logowania`}
        />
        <Metric label="Android / Chrome" value={stats.androidDevices} hint="FCM Web Push" />
        <Metric label="iPhone / Safari" value={stats.appleDevices} hint="Apple Web Push (PWA)" />
      </section>

      {/* Main Configurator + Live Preview */}
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 lg:col-span-3">
          {/* Category Presets */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
              Rodzaj powiadomienia
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_PRESETS.map((preset) => {
                const Icon = preset.icon
                const active = category === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors',
                      active
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100',
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {preset.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Quick 1-click Active Promos / Promo Codes */}
          {(activePromos.length > 0 || activeCodes.length > 0) && (
            <div className="rounded-xl border border-zinc-100 bg-zinc-50/80 p-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Wstaw z aktywnych promocji i kodów
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activePromos.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyActivePromo(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:border-primary/40 hover:text-primary"
                  >
                    <Tag className="size-3 text-primary" aria-hidden="true" />
                    {p.title}
                    {p.discountPercent ? ` (−${p.discountPercent}%)` : ''}
                  </button>
                ))}
                {activeCodes.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => applyActiveCode(c)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:border-primary/40 hover:text-primary"
                  >
                    <TicketPercent className="size-3 text-emerald-600" aria-hidden="true" />
                    Kod: {c.code}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Title */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="push-title" className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Tytuł powiadomienia
              </label>
              <span className="text-[11px] tabular-nums text-zinc-400">{title.length}/80</span>
            </div>
            <input
              id="push-title"
              value={title}
              maxLength={80}
              onChange={(e) => {
                setTitle(e.target.value)
                setConfirmingMass(false)
              }}
              placeholder="np. Gorąca promocja na weekend!"
              className="h-11 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm font-bold text-zinc-900 focus:border-primary focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[11px] text-zinc-400">Dodaj emoji:</span>
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setTitle((t) => `${t}${t.endsWith(' ') || !t ? '' : ' '}${emoji}`.slice(0, 80))}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-xs hover:bg-zinc-100"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Body */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="push-body" className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Treść wiadomości
              </label>
              <span className="text-[11px] tabular-nums text-zinc-400">{body.length}/220</span>
            </div>
            <textarea
              id="push-body"
              value={body}
              maxLength={220}
              rows={3}
              onChange={(e) => {
                setBody(e.target.value)
                setConfirmingMass(false)
              }}
              placeholder="Krótka, konkretna zachęta dla klienta…"
              className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-primary focus:outline-none"
            />
          </div>

          {/* Target URL */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="push-url" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-zinc-500">
                Po kliknięciu otwórz
              </label>
              <select
                id="push-url"
                value={urlChoice}
                onChange={(e) => setUrlChoice(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 focus:border-primary focus:outline-none"
              >
                {URL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                <option value="__custom">Własny adres (/...)</option>
              </select>
            </div>

            {urlChoice === '__custom' && (
              <div>
                <label htmlFor="push-custom-url" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Ścieżka docelowa
                </label>
                <input
                  id="push-custom-url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="/yummy-club"
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:border-primary focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Audience */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
              Odbiorcy wysyłki
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  setAudience('test')
                  setConfirmingMass(false)
                }}
                className={cn(
                  'flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors',
                  audience === 'test'
                    ? 'border-sky-500 bg-sky-50 text-sky-950'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50',
                )}
              >
                <span className="text-xs font-extrabold">Test (1 konto)</span>
                <span className="mt-0.5 text-[11px] opacity-75">Bezpieczny test na telefon</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAudience('club')
                  setConfirmingMass(false)
                }}
                className={cn(
                  'flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors',
                  audience === 'club'
                    ? 'border-primary bg-primary/10 text-zinc-900'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50',
                )}
              >
                <span className="text-xs font-extrabold">Klubowicze ({stats.clubMemberDevices})</span>
                <span className="mt-0.5 text-[11px] opacity-75">Zalogowani w Clubie</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAudience('all')
                  setConfirmingMass(false)
                }}
                className={cn(
                  'flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors',
                  audience === 'all'
                    ? 'border-primary bg-primary/10 text-zinc-900'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50',
                )}
              >
                <span className="text-xs font-extrabold">Wszyscy ({stats.totalDevices})</span>
                <span className="mt-0.5 text-[11px] opacity-75">Klub + goście z zamówień</span>
              </button>
            </div>

            {audience === 'test' && (
              <div className="mt-3">
                <label htmlFor="push-test-email" className="mb-1 block text-xs font-semibold text-zinc-600">
                  E-mail konta testowego (musi mieć włączone powiadomienia w Yummy Club)
                </label>
                <input
                  id="push-test-email"
                  type="email"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="Wpisz adres e-mail..."
                  className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:border-sky-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Send Action */}
          {confirmingMass ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5">
              <div className="flex items-start gap-2 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
                <div>
                  <p className="font-bold">
                    Potwierdź masową wysyłkę do {targetCount} urządzeń
                  </p>
                  <p className="opacity-80">Powiadomienie wyświetli się od razu na telefonach klientów.</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setConfirmingMass(false)} disabled={sending}>
                  Anuluj
                </Button>
                <Button size="sm" onClick={() => void handleSend()} disabled={sending}>
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Tak, wyślij teraz
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending}
              className="h-11 w-full rounded-xl text-sm font-extrabold"
            >
              {sending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Wysyłanie…
                </>
              ) : audience === 'test' ? (
                <>
                  <Send className="size-4" aria-hidden="true" />
                  Wyślij test na to konto
                </>
              ) : (
                <>
                  <Users className="size-4" aria-hidden="true" />
                  {`Wyślij powiadomienie (${targetCount} urządzeń)`}
                </>
              )}
            </Button>
          )}
        </div>

        {/* Right Column: Live Mobile Preview + Last Result */}
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="rounded-2xl border border-zinc-200 bg-zinc-900 p-4 text-white sm:p-5">
            <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
              <Smartphone className="size-3.5" aria-hidden="true" />
              Podgląd na telefonie
            </p>

            <div className="rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/15 backdrop-blur-md">
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/club-icon-192.png"
                  alt="Ikona Yummy Club"
                  className="size-10 shrink-0 rounded-xl bg-white p-0.5 object-contain"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-white/60">
                    <span className="font-bold uppercase tracking-wide">Yummy Club</span>
                    <span>teraz</span>
                  </div>
                  <p className="mt-0.5 break-words text-sm font-extrabold leading-snug text-white">
                    {title.trim() || 'Tytuł powiadomienia'}
                  </p>
                  <p className="mt-1 break-words text-xs leading-relaxed text-white/80">
                    {body.trim() || 'Treść wiadomości pojawi się tutaj…'}
                  </p>
                  <p className="mt-2 truncate text-[10px] font-medium text-white/45">
                    {`yummyrybnik.pl${effectiveUrl}`}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {lastReport && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  Raport ostatniej wysyłki
                </div>
                <button
                  type="button"
                  onClick={() => setLastReport(null)}
                  aria-label="Zamknij raport"
                  title="Wyczyść raport"
                  className="grid size-7 place-items-center rounded-lg text-emerald-800/70 transition-colors hover:bg-emerald-200/60 hover:text-emerald-950"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 text-xs text-emerald-900/80">
                {lastReport.audience === 'test'
                  ? `Test na ${lastReport.testEmail}`
                  : lastReport.audience === 'club'
                    ? 'Wysłano do zalogowanych klubowiczów'
                    : 'Wysłano do wszystkich zapisanych'}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-white p-2.5">
                  <p className="text-[11px] text-zinc-500">Dostarczono (201)</p>
                  <p className="text-lg font-black tabular-nums text-emerald-700">
                    {lastReport.report.delivered} / {lastReport.report.targeted}
                  </p>
                </div>
                <div className="rounded-xl bg-white p-2.5">
                  <p className="text-[11px] text-zinc-500">Wygasłe usunięte / błędy</p>
                  <p className="text-lg font-black tabular-nums text-zinc-800">
                    {lastReport.report.expired} / {lastReport.report.failed}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Campaign History */}
      <section aria-labelledby="push-history-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="push-history-title" className="text-base font-black text-zinc-900">
            Ostatnie powiadomienia <span className="text-xs font-semibold text-zinc-400">(maks. 5)</span>
          </h3>
          <div className="flex items-center gap-2">
            {!data.historyTableReady && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                Historia zapisuje się tymczasowo w sesji
              </span>
            )}
            {historyRows.length > 0 && (
              <button
                type="button"
                onClick={() => void clearAllCampaigns()}
                disabled={clearingAll || Boolean(deletingId)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-bold text-zinc-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                {clearingAll ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Trash2 className="size-3.5" aria-hidden="true" />}
                Wyczyść wszystko
              </button>
            )}
          </div>
        </div>

        {historyRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/70 p-6 text-center text-xs text-zinc-500">
            Nie wysłano jeszcze żadnego powiadomienia z tego panelu.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            {historyRows.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-bold text-zinc-700">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                    <span
                      className={cn(
                        'rounded-md px-2 py-0.5 text-[11px] font-bold',
                        item.audience === 'test'
                          ? 'bg-sky-50 text-sky-700'
                          : 'bg-primary/10 text-primary',
                      )}
                    >
                      {item.audience === 'test'
                        ? `Test: ${item.test_email}`
                        : item.audience === 'club'
                          ? 'Klubowicze'
                          : 'Wszyscy'}
                    </span>
                    <span className="text-xs tabular-nums text-zinc-400">
                      {dateFormat.format(new Date(item.created_at))}
                      {item.sent_by_name ? ` · ${item.sent_by_name}` : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-extrabold text-zinc-900">{item.title}</p>
                  <p className="mt-0.5 text-xs text-zinc-600">{item.body}</p>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-2 sm:flex-col sm:items-end">
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-extrabold tabular-nums text-emerald-700">
                      Dostarczono: {item.delivered_count} / {item.targeted_count}
                    </span>
                    <span className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold tabular-nums',
                      (item.clicked_count ?? 0) > 0 ? 'bg-sky-50 text-sky-700' : 'bg-zinc-100 text-zinc-500',
                    )}>
                      Kliknięto: {item.clicked_count ?? 0}
                      {item.delivered_count > 0 ? ` (${Math.round(((item.clicked_count ?? 0) / item.delivered_count) * 100)}%)` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] text-zinc-400">
                    {item.expired_count > 0 && <span>wygasłych: {item.expired_count}</span>}
                    <button
                      type="button"
                      onClick={() => reuseCampaign(item)}
                      className="font-bold text-zinc-600 underline-offset-2 hover:text-zinc-900 hover:underline"
                    >
                      Użyj ponownie
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteCampaign(item.id)}
                      disabled={deletingId === item.id || clearingAll}
                      aria-label={`Usuń powiadomienie ${item.title}`}
                      className="inline-flex items-center gap-1 font-bold text-zinc-400 transition-colors hover:text-red-600 disabled:opacity-50"
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="size-3" aria-hidden="true" />
                      )}
                      Usuń
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
