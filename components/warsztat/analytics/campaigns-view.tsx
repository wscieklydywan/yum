'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CAMPAIGNS_KEY, PLATFORM_LABEL, STATUS_LABEL, jsonFetcher, ratio, sendJson, slugifyUtm, sumCampaignClicks, type Campaign, type CampaignsData, type Platform } from '@/lib/analytics'
import { SITE_URL } from '@/lib/seo'
import { DataTable, HowTo, LoadState, PeriodPicker, Section, Stat, ViewHeader, formatCount, formatMoney, formatPercent, formatRatio, ghostButton, inputClass, labelClass, primaryButton, useAnalytics } from './analytics-parts'

const UTM_SOURCE: Record<Platform, { source: string; medium: string }> = {
  meta: { source: 'facebook', medium: 'paid_social' }, google: { source: 'google', medium: 'cpc' }, tiktok: { source: 'tiktok', medium: 'paid_social' }, other: { source: 'other', medium: 'paid' },
}
function campaignUrl(campaign: Campaign) {
  const { source, medium } = UTM_SOURCE[campaign.platform]
  const params = new URLSearchParams({ utm_source: source, utm_medium: medium, utm_campaign: campaign.utm_campaign })
  return `${SITE_URL}/?${params.toString()}`
}
const today = () => new Date().toISOString().slice(0, 10)
const HOW_TO: Array<[string, string]> = [
  ['Jak to działa?', 'Dodaj kampanię, kliknij „Link” i wklej ten link w reklamie na Facebooku/Google. Gdy ktoś kliknie reklamę i potem zamówi (nawet po kilku dniach, po przejściu na inne strony albo odświeżeniu), zamówienie przypisze się do kampanii.'],
  ['Wydane', 'To, co wpisujesz codziennie z Menedżera reklam. Tylko te kwoty liczymy jako koszt. Budżet to tylko plan – nie wpływa na wyniki.'],
  ['Zwrot z reklamy', 'Sprzedaż z kampanii ÷ wydane. 3× = za każdą 1 zł reklamy klienci zapłacili 3 zł. Poniżej 2× zwykle się nie opłaca.'],
  ['Koszt 1 zamówienia', 'Wydane ÷ liczba zamówień z kampanii.'],
]
const emptyCampaign = { id: '', platform: 'meta', name: '', utm_campaign: '', status: 'active', budget: '', starts_on: '', ends_on: '' }

export function CampaignsView() {
  const [days, setDays] = useState(30)
  const campaigns = useSWR<CampaignsData>(CAMPAIGNS_KEY, jsonFetcher, { revalidateOnFocus: false })
  const report = useAnalytics(days)
  const refresh = () => { campaigns.mutate(); report.mutate() }
  const rows = report.data?.campaigns ?? []
  const trackedClicks = report.data ? sumCampaignClicks(campaigns.data?.dailyClicks, report.data.range.fromDay, report.data.range.toDay) : new Map<string, number>()
  const spend = rows.reduce((s, c) => s + c.spend, 0)
  const revenue = rows.reduce((s, c) => s + c.revenue, 0)
  const orders = rows.reduce((s, c) => s + c.orders, 0)
  const newCustomers = rows.reduce((s, c) => s + c.new_customers, 0)
  const profit = rows.reduce((s, c) => s + c.revenue - c.cogs - c.spend, 0)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Kampanie reklamowe" description="Ile wydałeś na reklamy i ile zamówień z nich przyszło." action={<PeriodPicker value={days} onChange={setDays} />} />
      <HowTo items={HOW_TO} />
      <LoadState error={campaigns.error ?? report.error} loading={(campaigns.isLoading && !campaigns.data) || (report.isLoading && !report.data)} />
      {report.data && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          <Stat label="Wydane na reklamy" value={formatMoney(spend)} hint="wpisane kwoty z tych dni" />
          <Stat label="Sprzedaż z reklam" value={formatMoney(revenue)} hint={`${formatCount(orders)} zamówień z linków`} />
          <Stat label="Zwrot z reklamy" value={formatRatio(ratio(revenue, spend))} hint="ile zł sprzedaży z 1 zł reklamy" tone={spend > 0 && revenue / spend < 2 ? 'warn' : undefined} />
          <Stat label="Koszt 1 zamówienia" value={ratio(spend, orders) === null ? '–' : formatMoney(spend / orders)} hint={newCustomers ? `${formatMoney(spend / newCustomers)} za 1 nowego klienta` : 'ile kosztowało zdobycie zamówienia'} />
          <Stat label="Zysk z reklam" value={formatMoney(profit)} hint="sprzedaż − surowce − wydane" tone={profit >= 0 ? 'good' : 'bad'} />
        </div>
      )}
      {report.data && (
        <Section title="Wyniki każdej kampanii" description="Liczą się tylko zamówienia, które przyszły z linku tej kampanii.">
          <DataTable empty="Dodaj kampanię poniżej i wklej jej link w reklamie."
            head={[{ label: 'Kampania' }, { label: 'Plan', align: 'right' }, { label: 'Wydane', align: 'right' }, { label: 'Kliknięcia', align: 'right' }, { label: 'Zamówienia', align: 'right' }, { label: 'Sprzedaż', align: 'right' }, { label: 'Zwrot', align: 'right' }, { label: 'Koszt 1 zam.', align: 'right' }]}
            rows={rows.map((c) => {
              const linkClicks = trackedClicks.get(c.id) ?? 0
              const clicksCell = c.clicks !== null
                ? <span key="cl">{formatCount(c.clicks)}{linkClicks > 0 && <span className="block text-[11px] font-normal text-zinc-400">{`${formatCount(linkClicks)} z linku`}</span>}</span>
                : <span key="cl">{formatCount(linkClicks)}{linkClicks > 0 && <span className="block text-[11px] font-normal text-zinc-400">z linku</span>}</span>
              return [
                <span key="n">{c.name}<span className="block text-[11px] font-normal text-zinc-400">{`${PLATFORM_LABEL[c.platform]} · ${STATUS_LABEL[c.status]}`}</span></span>,
                c.budget === null ? '–' : <span key="b">{formatMoney(c.budget)}<span className="block text-[11px] text-zinc-400">{`wydano ${formatPercent(ratio(c.spend * 100, c.budget))}`}</span></span>,
                formatMoney(c.spend), clicksCell, formatCount(c.orders), formatMoney(c.revenue), formatRatio(ratio(c.revenue, c.spend)),
                ratio(c.spend, c.orders) === null ? '–' : formatMoney(c.spend / c.orders),
              ]
            })} />
          {report.data.utmSources.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold text-zinc-500">Skąd przyszli klienci z linków (też spoza kampanii)</p>
              <DataTable empty="" head={[{ label: 'Skąd' }, { label: 'Zamówienia', align: 'right' }, { label: 'Sprzedaż', align: 'right' }]}
                rows={report.data.utmSources.map((u) => [`${u.source} / ${u.medium}`, formatCount(u.orders), formatMoney(u.revenue)])} />
            </div>
          )}
        </Section>
      )}
      <UtmGuide />
      {campaigns.data && (
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
          <CampaignForm campaigns={campaigns.data.campaigns} onSaved={refresh} />
          <SpendForm data={campaigns.data} onSaved={refresh} />
        </div>
      )}
    </div>
  )
}

const UTM_STEPS: Array<{ title: string; steps: string[] }> = [
  {
    title: 'Krok 1 – tutaj, w tym panelu',
    steps: [
      'Poniżej w „Nowa kampania” wpisz nazwę (np. „Burger tygodnia – listopad”), wybierz platformę i kliknij „Dodaj kampanię”.',
      'Kampania pojawi się na liście pod formularzem. Kliknij przy niej przycisk „Link” – link skopiuje się sam.',
      'Nie przepisuj linku ręcznie i nie zmieniaj w nim nic. Jedna kampania = jeden link.',
    ],
  },
  {
    title: 'Krok 2a – Facebook / Instagram (Menedżer reklam)',
    steps: [
      'Otwórz Menedżer reklam → wybierz kampanię → zestaw reklam → kliknij reklamę (ołówek „Edytuj”).',
      'Znajdź pole „Adres URL witryny” (sekcja „Miejsce docelowe”).',
      'Wklej tam skopiowany link (Ctrl+V / przytrzymaj palcem → Wklej). Kliknij „Opublikuj”.',
      'Pole „Parametry adresu URL” niżej zostaw puste – link ma już wszystko w sobie.',
    ],
  },
  {
    title: 'Krok 2b – Google Ads',
    steps: [
      'Otwórz Google Ads → Kampanie → Reklamy → najedź na reklamę i kliknij ołówek.',
      'W polu „Końcowy URL” wklej skopiowany link i zapisz.',
      'Jeśli masz włączone automatyczne tagowanie (gclid), to nie przeszkadza – nasz link nadal działa.',
    ],
  },
  {
    title: 'Krok 2c – TikTok, Instagram bio, plakat z QR, SMS',
    steps: [
      'Wszędzie tam, gdzie wpisujesz adres strony, wklej skopiowany link zamiast zwykłego adresu.',
      'Na plakat / ulotkę: zrób z linku kod QR (dowolny darmowy generator QR) – każdy, kto zeskanuje, liczy się do tej kampanii.',
    ],
  },
  {
    title: 'Krok 3 – sprawdź, czy działa',
    steps: [
      'Otwórz skopiowany link w telefonie. Jeśli widzisz swoją stronę, wszystko jest dobrze - wejście policzy się w kolumnie „Kliknięcia” (1 raz dziennie na urządzenie).',
      'Codziennie w „Ile wydano danego dnia” wpisz kwotę „Wydano” z Menedżera reklam / Google Ads. Bez tego zwrot z reklamy się nie policzy.',
    ],
  },
]

function UtmGuide() {
  return (
    <details className="group rounded-2xl border border-sky-200 bg-sky-50/60 p-4 open:bg-white">
      <summary className="cursor-pointer list-none text-sm font-bold text-sky-900 marker:hidden">
        <span className="mr-1.5 inline-block transition-transform group-open:rotate-90" aria-hidden="true">{'›'}</span>
        {'Skąd wziąć link do reklamy i gdzie go wkleić? (instrukcja krok po kroku)'}
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        <p className="text-xs leading-relaxed text-zinc-600">
          {'Link do reklamy to zwykły adres strony z dopiskiem, z której kampanii ktoś przyszedł. Dzięki temu widzimy, które zamówienie dała która reklama. Link robi się tutaj sam – nie musisz nic wymyślać.'}
        </p>
        {UTM_STEPS.map((block) => (
          <div key={block.title}>
            <p className="mb-1.5 text-xs font-bold text-zinc-800">{block.title}</p>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-xs leading-relaxed text-zinc-600">
              {block.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </div>
        ))}
        <div className="rounded-lg bg-zinc-50 p-2.5 text-[11px] leading-relaxed text-zinc-500">
          <p className="mb-1 font-bold text-zinc-700">Jak wygląda prawidłowy link:</p>
          <code className="block break-all text-zinc-700">{`${SITE_URL}/?utm_source=facebook&utm_medium=paid_social&utm_campaign=burger-tygodnia-listopad`}</code>
          <p className="mt-1">{'utm_source = skąd (facebook, google…), utm_medium = jaki rodzaj (płatna reklama), utm_campaign = kod Twojej kampanii z tej listy. Musi się zgadzać co do litery – dlatego zawsze kopiuj przyciskiem „Link”.'}</p>
        </div>
        <p className="text-xs leading-relaxed text-amber-800">
          {'Najczęstsze błędy: zwykły adres strony bez dopisku (zamówienie nie przypisze się do kampanii), ręcznie przepisany link z literówką, jeden link w kilku różnych kampaniach.'}
        </p>
      </div>
    </details>
  )
}

function CampaignForm({ campaigns, onSaved }: { campaigns: Campaign[]; onSaved: () => void }) {
  const [form, setForm] = useState(emptyCampaign)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const utm = slugifyUtm(form.utm_campaign || form.name)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      await sendJson(CAMPAIGNS_KEY, 'POST', { ...form, id: form.id || undefined })
      toast.success('Zapisano kampanię.')
      setForm(emptyCampaign)
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  function copyLink(campaign: Campaign) {
    const url = campaignUrl(campaign)
    navigator.clipboard.writeText(url).then(() => toast.success('Skopiowano link. Wklej go w reklamie w polu „Adres URL witryny”.'), () => toast.message(url))
  }

  async function removeCampaign(campaign: Campaign) {
    if (!window.confirm(`Usunąć kampanię „${campaign.name}” oraz powiązane z nią wpisy wydatków?`)) return
    try {
      await sendJson(`${CAMPAIGNS_KEY}?campaign=${encodeURIComponent(campaign.id)}`, 'DELETE')
      if (form.id === campaign.id) setForm(emptyCampaign)
      toast.success('Usunięto kampanię.')
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <Section title={form.id ? 'Edytuj kampanię' : 'Nowa kampania'} description="To tylko notatka dla nas – niczego nie uruchamia na Facebooku ani w Google.">
      <form onSubmit={save} className="grid grid-cols-2 gap-2">
        <label className={cn(labelClass, 'col-span-2')}>Nazwa<input className={inputClass} value={form.name} onChange={set('name')} required maxLength={120} placeholder="np. Burger tygodnia – listopad" /></label>
        <label className={labelClass}>Platforma
          <select className={inputClass} value={form.platform} onChange={set('platform')}>{Object.entries(PLATFORM_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label className={labelClass}>Status
          <select className={inputClass} value={form.status} onChange={set('status')}>{Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label className={labelClass}>Plan wydatków (zł)<input className={inputClass} inputMode="decimal" value={form.budget} onChange={set('budget')} placeholder="opcjonalnie" /></label>
        <label className={labelClass} title="Zostaw puste – zrobimy go z nazwy.">Kod w linku (zostaw puste)<input className={inputClass} value={form.utm_campaign} onChange={set('utm_campaign')} placeholder={utm || 'z nazwy'} /></label>
        <label className={labelClass}>Start<input type="date" className={inputClass} value={form.starts_on} onChange={set('starts_on')} /></label>
        <label className={labelClass}>Koniec<input type="date" className={inputClass} value={form.ends_on} onChange={set('ends_on')} /></label>
        <div className="col-span-2 flex gap-2">
          {form.id && <button type="button" className={ghostButton} onClick={() => setForm(emptyCampaign)}>Anuluj</button>}
          <button type="submit" className={cn(primaryButton, 'flex-1')} disabled={saving}><Plus className="size-4" aria-hidden="true" />{form.id ? 'Zapisz zmiany' : 'Dodaj kampanię'}</button>
        </div>
      </form>
      <ul className="mt-4 flex flex-col divide-y divide-zinc-100">
        {campaigns.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5 sm:flex-nowrap">
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-sm font-semibold text-zinc-800">{c.name}</p>
              <p className="truncate text-[11px] text-zinc-500">{`${PLATFORM_LABEL[c.platform]} · ${STATUS_LABEL[c.status]}`}</p>
              <p className="truncate font-mono text-[10px] text-zinc-400" title={campaignUrl(c)}>{campaignUrl(c)}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button type="button" className={ghostButton} onClick={() => copyLink(c)}><Copy className="size-3.5" aria-hidden="true" />Link</button>
              <button type="button" className={ghostButton} aria-label={`Edytuj ${c.name}`} onClick={() => setForm({ id: c.id, platform: c.platform, name: c.name, utm_campaign: c.utm_campaign, status: c.status, budget: c.budget === null ? '' : String(c.budget), starts_on: c.starts_on ?? '', ends_on: c.ends_on ?? '' })}><Pencil className="size-3.5" aria-hidden="true" /></button>
              <button type="button" className={cn(ghostButton, 'text-red-600 hover:bg-red-50')} aria-label={`Usuń ${c.name}`} onClick={() => void removeCampaign(c)}><Trash2 className="size-3.5" aria-hidden="true" /></button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function SpendForm({ data, onSaved }: { data: CampaignsData; onSaved: () => void }) {
  const [form, setForm] = useState({ campaignId: '', spentOn: today(), amount: '', impressions: '', clicks: '', conversions: '' })
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const names = new Map(data.campaigns.map((c) => [c.id, c.name]))

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      await sendJson(CAMPAIGNS_KEY, 'POST', { action: 'spend', ...form })
      toast.success('Zapisano wydatek.')
      setForm((f) => ({ ...f, amount: '', impressions: '', clicks: '', conversions: '' }))
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Usunąć ten wpis wydatku?')) return
    try {
      await sendJson(`${CAMPAIGNS_KEY}?spend=${id}`, 'DELETE')
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <Section title="Ile wydano danego dnia" description="Codziennie przepisz kwotę „Wydano” z Menedżera reklam / Google Ads. Wpis na ten sam dzień zastępuje poprzedni.">
      {data.campaigns.length === 0 ? <p className="text-sm text-zinc-500">Najpierw dodaj kampanię.</p> : (
        <form onSubmit={save} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className={cn(labelClass, 'col-span-2')}>Kampania
            <select className={inputClass} value={form.campaignId} onChange={set('campaignId')} required>
              <option value="">Wybierz…</option>
              {data.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className={labelClass}>Dzień<input type="date" className={inputClass} value={form.spentOn} onChange={set('spentOn')} required /></label>
          <label className={labelClass}>Wydano (zł)<input className={inputClass} inputMode="decimal" value={form.amount} onChange={set('amount')} required /></label>
          <label className={labelClass}>Wyświetlenia<input className={inputClass} inputMode="numeric" value={form.impressions} onChange={set('impressions')} /></label>
          <label className={labelClass}>Kliknięcia<input className={inputClass} inputMode="numeric" value={form.clicks} onChange={set('clicks')} /></label>
          <label className={labelClass}>Konwersje wg reklamy<input className={inputClass} inputMode="numeric" value={form.conversions} onChange={set('conversions')} /></label>
          <div className="col-span-2 flex items-end"><button type="submit" className={cn(primaryButton, 'w-full')} disabled={saving}>Zapisz wydatek</button></div>
        </form>
      )}
      <ul className="mt-4 flex max-h-72 flex-col divide-y divide-zinc-100 overflow-y-auto">
        {data.spend.map((s) => (
          <li key={s.id} className="flex items-center gap-2 py-2 text-sm">
            <span className="w-24 shrink-0 tabular-nums text-zinc-500">{s.spent_on}</span>
            <span className="min-w-0 flex-1 truncate text-zinc-800">{names.get(s.campaign_id)}</span>
            <span className="tabular-nums font-semibold">{formatMoney(s.amount)}</span>
            <button type="button" className={ghostButton} aria-label="Usuń wpis" onClick={() => remove(s.id)}><Trash2 className="size-3.5" aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </Section>
  )
}
