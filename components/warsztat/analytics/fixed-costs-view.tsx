'use client'

import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FIXED_COSTS_KEY, FIXED_COST_CATEGORY_LABEL, fixedCostsForPeriod, sendJson, type FixedCost, type FixedCostCategory } from '@/lib/analytics'
import { HowTo, LoadState, Section, ViewHeader, formatMoney, formatPercent, ghostButton, inputClass, labelClass, primaryButton, useAnalytics } from './analytics-parts'
import { profitNumbers } from './profit-hero'
import { useFixedCosts } from './use-fixed-costs'

const HOW_TO: Array<[string, string]> = [
  ['Czy muszę to wypełniać?', 'Nie. Bez kosztów stałych panel działa jak dotąd i pokazuje zysk po surowcach i reklamach. Gdy coś tu wpiszesz, w „Zysk i sprzedaż” pojawi się też zysk „na czysto”.'],
  ['Co tu wpisać?', 'Opłaty, które płacisz co miesiąc niezależnie od liczby zamówień: pensje, czynsz, prąd i gaz, internet, kasa fiskalna, księgowa, abonamenty.'],
  ['Jak to jest liczone?', 'Wpisujesz kwotę na miesiąc. Przy raporcie z 7, 30 lub 90 dni rozkładamy ją na dni (miesiąc ≈ 30,4 dnia), żeby pasowała do okresu.'],
  ['Wyłączony koszt', 'Przełącznik „Liczę” pozwala chwilowo pominąć koszt bez usuwania go – np. pensję osoby na urlopie bezpłatnym.'],
]

const CATEGORIES = Object.keys(FIXED_COST_CATEGORY_LABEL) as FixedCostCategory[]
const emptyForm = { id: '', name: '', category: 'salaries' as FixedCostCategory, monthly_amount: '' }

export function FixedCostsView() {
  const { data, error, isLoading, mutate } = useFixedCosts()
  const report = useAnalytics(30)
  const costs = data?.costs ?? []
  const { monthly } = fixedCostsForPeriod(costs, 30)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Koszty stałe" description="Pensje, czynsz, prąd i inne opłaty miesięczne. Nieobowiązkowe – dodaj, jeśli chcesz widzieć zysk na czysto." />
      <HowTo items={HOW_TO} />
      <LoadState error={error} loading={isLoading && !data} />
      {data && (
        <>
          <Summary monthly={monthly} net30={report.data ? profitNumbers(report.data.summary).profit : null} sales30={report.data?.summary.net ?? null} />
          <CostForm key={costs.length} onSaved={() => mutate()} />
          <CostList costs={costs} onChanged={() => mutate()} />
        </>
      )}
    </div>
  )
}

function Summary({ monthly, net30, sales30 }: { monthly: number; net30: number | null; sales30: number | null }) {
  const clean = net30 === null ? null : net30 - monthly
  return (
    <section aria-labelledby="fixed-summary" className="rounded-2xl bg-zinc-900 p-4 text-white sm:p-6">
      <p id="fixed-summary" className="text-xs font-bold uppercase tracking-[0.16em] text-white/55">Koszty stałe · miesięcznie</p>
      <p className="mt-1.5 text-4xl font-black tabular-nums tracking-tight sm:text-5xl">{formatMoney(monthly)}</p>
      {monthly === 0 ? (
        <p className="mt-2 text-pretty text-sm text-white/70">Nic jeszcze nie wpisano. Zysk w panelu nie uwzględnia tych opłat.</p>
      ) : (
        <dl className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Cell label="Zysk po surowcach i reklamach" value={net30 === null ? '…' : formatMoney(net30)} hint="ostatnie 30 dni" />
          <Cell label="Koszty stałe" value={`− ${formatMoney(monthly)}`} hint={sales30 ? `${formatPercent((monthly / sales30) * 100)} sprzedaży` : 'na miesiąc'} />
          <Cell label="Zysk na czysto" value={clean === null ? '…' : formatMoney(clean)} hint={clean !== null && clean < 0 ? 'koszty stałe są większe niż zysk' : 'zostaje dla Ciebie'} tone={clean === null ? undefined : clean >= 0 ? 'good' : 'bad'} />
        </dl>
      )}
    </section>
  )
}

function Cell({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: 'good' | 'bad' }) {
  return (
    <div className={cn('min-w-0 rounded-xl p-3', tone === 'good' ? 'bg-emerald-400/10 ring-1 ring-emerald-400/30' : tone === 'bad' ? 'bg-red-400/10 ring-1 ring-red-400/30' : 'bg-white/5')}>
      <dt className="truncate text-[11px] font-semibold text-white/60">{label}</dt>
      <dd className={cn('mt-1 text-lg font-black tabular-nums sm:text-xl', tone === 'good' && 'text-emerald-300', tone === 'bad' && 'text-red-300')}>{value}</dd>
      <dd className="text-[11px] text-white/45">{hint}</dd>
    </div>
  )
}

function CostForm({ initial, onSaved, onCancel }: { initial?: FixedCost; onSaved: () => void; onCancel?: () => void }) {
  const [form, setForm] = useState(initial ? { id: initial.id, name: initial.name, category: initial.category, monthly_amount: String(initial.monthly_amount).replace('.', ',') } : emptyForm)
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await sendJson(FIXED_COSTS_KEY, 'POST', initial ? { ...form, active: initial.active } : form)
      toast.success(initial ? 'Zapisano zmiany.' : 'Dodano koszt.')
      if (!initial) setForm(emptyForm)
      onSaved()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nie udało się zapisać.')
    } finally {
      setSaving(false)
    }
  }

  const fields = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1.4fr_1fr_auto] sm:items-end">
      <label className={labelClass}>
        Nazwa
        <input className={inputClass} required maxLength={80} placeholder="np. Pensja kucharza" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <label className={labelClass}>
        Rodzaj
        <select className={inputClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as FixedCostCategory })}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{FIXED_COST_CATEGORY_LABEL[c]}</option>)}
        </select>
      </label>
      <label className={labelClass}>
        Kwota na miesiąc (zł)
        <input className={inputClass} required inputMode="decimal" placeholder="0,00" value={form.monthly_amount} onChange={(e) => setForm({ ...form, monthly_amount: e.target.value })} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className={cn(primaryButton, 'flex-1 sm:flex-none')} disabled={saving}>
          {initial ? 'Zapisz' : <><Plus className="size-4" aria-hidden="true" />Dodaj</>}
        </button>
        {onCancel && (
          <button type="button" className={cn(ghostButton, 'h-10')} onClick={onCancel}>
            <X className="size-4" aria-hidden="true" /><span className="sr-only">Anuluj edycję</span>
          </button>
        )}
      </div>
    </div>
  )

  if (initial) return <form onSubmit={submit} className="rounded-xl bg-zinc-50 p-3">{fields}</form>
  return (
    <Section title="Dodaj koszt" description="Kwota brutto, którą płacisz co miesiąc.">
      <form onSubmit={submit}>{fields}</form>
    </Section>
  )
}

function CostList({ costs, onChanged }: { costs: FixedCost[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<string | null>(null)

  const toggle = async (cost: FixedCost) => {
    try {
      await sendJson(FIXED_COSTS_KEY, 'POST', { id: cost.id, active: !cost.active })
      onChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nie udało się zapisać.')
    }
  }
  const remove = async (cost: FixedCost) => {
    if (!window.confirm(`Usunąć „${cost.name}”?`)) return
    try {
      await sendJson(`${FIXED_COSTS_KEY}?id=${encodeURIComponent(cost.id)}`, 'DELETE')
      toast.success('Usunięto.')
      onChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nie udało się usunąć.')
    }
  }

  return (
    <Section title="Twoje koszty stałe" description={costs.length ? 'Kliknij ołówek, żeby zmienić kwotę, np. po podwyżce czynszu.' : undefined}>
      {costs.length === 0 ? (
        <p className="text-sm text-zinc-500">Brak wpisów. To w porządku – koszty stałe są nieobowiązkowe.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-100">
          {costs.map((cost) => (
            <li key={cost.id} className="py-2.5 first:pt-0 last:pb-0">
              {editing === cost.id ? (
                <CostForm initial={cost} onSaved={() => { setEditing(null); onChanged() }} onCancel={() => setEditing(null)} />
              ) : (
                <div className="flex items-center gap-3">
                  <div className={cn('min-w-0 flex-1', !cost.active && 'opacity-50')}>
                    <p className="truncate text-sm font-bold text-zinc-900">{cost.name}</p>
                    <p className="text-[11px] text-zinc-500">{FIXED_COST_CATEGORY_LABEL[cost.category]}{!cost.active && ' · nie liczę'}</p>
                  </div>
                  <span className={cn('shrink-0 text-sm font-black tabular-nums text-zinc-900', !cost.active && 'text-zinc-400 line-through')}>{formatMoney(cost.monthly_amount)}</span>
                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-zinc-600">
                    <input type="checkbox" className="size-4 accent-primary" checked={cost.active} onChange={() => toggle(cost)} />
                    Liczę
                  </label>
                  <button type="button" className={cn(ghostButton, 'px-2')} onClick={() => setEditing(cost.id)}>
                    <Pencil className="size-3.5" aria-hidden="true" /><span className="sr-only">{`Edytuj ${cost.name}`}</span>
                  </button>
                  <button type="button" className={cn(ghostButton, 'px-2 text-red-600 hover:bg-red-50')} onClick={() => remove(cost)}>
                    <Trash2 className="size-3.5" aria-hidden="true" /><span className="sr-only">{`Usuń ${cost.name}`}</span>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
