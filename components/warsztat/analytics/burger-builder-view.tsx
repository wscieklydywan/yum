'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COSTS_KEY, LOW_MARGIN_PERCENT, jsonFetcher, marginPercent, sendJson, type CostsData, type Ingredient } from '@/lib/analytics'
import { HowTo, LoadState, Section, Stat, ViewHeader, formatMoney, formatPercent, ghostButton, inputClass, labelClass, primaryButton } from './analytics-parts'
import { unitCost } from './ingredient-units'

const BUILDER_KEY = '/api/workshop/burger-builder'

type Option = { id?: string; name: string; price: string; ingredient_id: string; quantity: string; custom_cost: string; active: boolean }
type Group = { id?: string; name: string; min_select: string; max_select: string; options: Option[] }
type Settings = { enabled: boolean; title: string; description: string; base_price: string; base_ingredient_cost: string }
type BuilderData = {
  settings: { enabled: boolean; title: string; description: string; base_price: number; base_ingredient_cost: number }
  groups: Array<{ id: string; name: string; min_select: number; max_select: number | null }>
  options: Array<{ id: string; group_id: string; name: string; price: number; ingredient_id: string | null; quantity: number | null; custom_cost: number | null; active: boolean }>
}

const HOW_TO: Array<[string, string]> = [
  ['Na czym polega', 'Klient składa własnego burgera: wybiera bułkę, mięso, ser, dodatki i sosy. Cena = cena bazowa + dopłaty za wybrane opcje.'],
  ['Grupy', 'Np. „Bułka” (min 1, max 1), „Dodatki” (min 0, max 5). Minimum 1 oznacza, że wybór jest obowiązkowy.'],
  ['Koszt opcji', 'Podepnij składnik bazowy i ilość (np. Wołowina 150 g) – koszt policzy się z ceny składnika. Albo wpisz koszt ręcznie.'],
  ['Włączenie', 'Konfigurator jest wyłączony, dopóki go nie włączysz. Ustaw wszystko spokojnie i sprawdź marżę przykładowego burgera.'],
]

const PRESET: Group[] = [
  { name: 'Bułka', min_select: '1', max_select: '1', options: [] },
  { name: 'Mięso', min_select: '1', max_select: '2', options: [] },
  { name: 'Ser', min_select: '0', max_select: '2', options: [] },
  { name: 'Dodatki', min_select: '0', max_select: '6', options: [] },
  { name: 'Sosy', min_select: '0', max_select: '2', options: [] },
]

const str = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
const num = (v: string) => Number(v.replace(',', '.')) || 0

function toForm(data: BuilderData): { settings: Settings; groups: Group[] } {
  return {
    settings: { ...data.settings, base_price: str(data.settings.base_price), base_ingredient_cost: str(data.settings.base_ingredient_cost) },
    groups: data.groups.map((g) => ({
      id: g.id, name: g.name, min_select: String(g.min_select), max_select: str(g.max_select),
      options: data.options.filter((o) => o.group_id === g.id).map((o) => ({ id: o.id, name: o.name, price: str(o.price), ingredient_id: o.ingredient_id ?? '', quantity: str(o.quantity), custom_cost: str(o.custom_cost), active: o.active })),
    })),
  }
}

export function BurgerBuilderView() {
  const builder = useSWR<BuilderData>(BUILDER_KEY, jsonFetcher, { revalidateOnFocus: false })
  const costs = useSWR<CostsData>(COSTS_KEY, jsonFetcher, { revalidateOnFocus: false })
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Konfigurator burgerów" description="Klient sam składa burgera z Twoich składników. Ustaw opcje, ceny i włącz, kiedy będziesz gotowy." />
      <HowTo items={HOW_TO} />
      <LoadState error={builder.error ?? costs.error} loading={(builder.isLoading && !builder.data) || (costs.isLoading && !costs.data)} />
      {builder.data && costs.data && <BuilderEditor initial={builder.data} costs={costs.data} onSaved={(d) => builder.mutate(d, { revalidate: false })} />}
    </div>
  )
}

function optionCost(option: Option, byId: Map<string, Ingredient>) {
  const ingredient = option.ingredient_id ? byId.get(option.ingredient_id) : undefined
  if (ingredient) return unitCost(ingredient) * num(option.quantity)
  return num(option.custom_cost)
}

function BuilderEditor({ initial, costs, onSaved }: { initial: BuilderData; costs: CostsData; onSaved: (data: BuilderData) => void }) {
  const [form, setForm] = useState(() => toForm(initial))
  const [saving, setSaving] = useState(false)
  const [sample, setSample] = useState<Set<number>>(new Set())
  const byId = new Map(costs.ingredients.map((i) => [i.id, i]))
  const target = costs.targetMarginPercent ?? LOW_MARGIN_PERCENT
  const { settings, groups } = form

  const setSettings = (patch: Partial<Settings>) => setForm((f) => ({ ...f, settings: { ...f.settings, ...patch } }))
  const setGroup = (gi: number, patch: Partial<Group>) => setForm((f) => ({ ...f, groups: f.groups.map((g, i) => (i === gi ? { ...g, ...patch } : g)) }))
  const setOption = (gi: number, oi: number, patch: Partial<Option>) => setForm((f) => ({ ...f, groups: f.groups.map((g, i) => (i === gi ? { ...g, options: g.options.map((o, j) => (j === oi ? { ...o, ...patch } : o)) } : g)) }))
  const moveGroup = (gi: number, dir: -1 | 1) => setForm((f) => {
    const next = [...f.groups]; const to = gi + dir
    if (to < 0 || to >= next.length) return f
    ;[next[gi], next[to]] = [next[to], next[gi]]
    return { ...f, groups: next }
  })

  // Sample burger: every option ticked below, plus base price/cost.
  const flat = groups.flatMap((g, gi) => g.options.map((o, oi) => ({ o, key: gi * 1000 + oi })))
  const picked = flat.filter((x) => sample.has(x.key) && x.o.active)
  const samplePrice = num(settings.base_price) + picked.reduce((s, x) => s + num(x.o.price), 0)
  const sampleCost = num(settings.base_ingredient_cost) + picked.reduce((s, x) => s + optionCost(x.o, byId), 0)
  const sampleMargin = marginPercent(samplePrice, sampleCost)
  const activeCount = flat.filter((x) => x.o.active && x.o.name.trim()).length

  async function save(enabled = settings.enabled) {
    setSaving(true)
    try {
      const payload = {
        settings: { ...settings, enabled },
        groups: groups.map((g) => ({ ...g, max_select: g.max_select.trim() === '' ? null : g.max_select })),
      }
      const data = await sendJson(BUILDER_KEY, 'PUT', payload) as BuilderData
      if (data?.settings) { onSaved(data); setForm(toForm(data)); setSample(new Set()) }
      toast.success(enabled !== initial.settings.enabled ? (enabled ? 'Konfigurator włączony.' : 'Konfigurator wyłączony.') : 'Zapisano konfigurator.')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Status" value={settings.enabled ? 'Włączony' : 'Wyłączony'} hint={settings.enabled ? 'klienci widzą konfigurator' : 'klienci go nie widzą'} tone={settings.enabled ? 'good' : undefined} />
        <Stat label="Grupy" value={String(groups.length)} hint="np. bułka, mięso, sosy" />
        <Stat label="Aktywne opcje" value={String(activeCount)} hint="do wyboru dla klienta" />
        <Stat label="Przykładowy burger" value={formatPercent(picked.length ? sampleMargin : null)} hint="marża zaznaczonych opcji" tone={picked.length ? (sampleMargin < target ? 'warn' : 'good') : undefined} />
      </div>

      <Section title="Ustawienia ogólne" description="Nazwa i opis, które zobaczy klient, oraz cena i koszt samej podstawy burgera.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className={cn(labelClass, 'col-span-2')}>Nazwa<input className={inputClass} value={settings.title} maxLength={80} onChange={(e) => setSettings({ title: e.target.value })} /></label>
          <label className={labelClass}>Cena bazowa (zł)<input className={inputClass} inputMode="decimal" value={settings.base_price} onChange={(e) => setSettings({ base_price: e.target.value })} placeholder="0" /></label>
          <label className={labelClass}>Koszt bazowy (zł)<input className={inputClass} inputMode="decimal" value={settings.base_ingredient_cost} onChange={(e) => setSettings({ base_ingredient_cost: e.target.value })} placeholder="np. papier, pudełko" /></label>
          <label className={cn(labelClass, 'col-span-2 sm:col-span-4')}>Opis dla klienta<textarea className={cn(inputClass, 'h-20 py-2')} value={settings.description} maxLength={300} onChange={(e) => setSettings({ description: e.target.value })} placeholder="Złóż burgera po swojemu – od bułki po sos." /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 p-3">
          <p className="min-w-0 flex-1 text-sm text-zinc-700">{settings.enabled ? 'Konfigurator jest włączony i widoczny dla klientów.' : 'Konfigurator jest wyłączony – możesz go spokojnie ustawiać.'}</p>
          <button type="button" className={settings.enabled ? ghostButton : primaryButton} disabled={saving} onClick={() => save(!settings.enabled)}>{settings.enabled ? 'Wyłącz' : 'Zapisz i włącz'}</button>
        </div>
      </Section>

      <Section title="Grupy i opcje" description="Zaznacz opcje kwadracikiem po lewej, żeby zobaczyć marżę przykładowego burgera.">
        {!groups.length && (
          <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-zinc-300 p-4">
            <p className="text-sm text-zinc-600">Brak grup. Zacznij od gotowego zestawu albo dodaj własną grupę.</p>
            <button type="button" className={ghostButton} onClick={() => setForm((f) => ({ ...f, groups: PRESET.map((g) => ({ ...g, options: [] })) }))}>Wstaw: Bułka, Mięso, Ser, Dodatki, Sosy</button>
          </div>
        )}
        <div className="flex flex-col gap-4">
          {groups.map((g, gi) => (
            <div key={g.id ?? `new-${gi}`} className="rounded-xl border border-zinc-200 p-3">
              <div className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_6rem_6rem_auto]">
                <label className={labelClass}>Grupa<input className={inputClass} value={g.name} maxLength={60} onChange={(e) => setGroup(gi, { name: e.target.value })} placeholder="np. Dodatki" /></label>
                <div className="flex items-end gap-1 sm:order-last">
                  <button type="button" className={ghostButton} aria-label="Przesuń w górę" onClick={() => moveGroup(gi, -1)} disabled={gi === 0}><ArrowUp className="size-3.5" aria-hidden="true" /></button>
                  <button type="button" className={ghostButton} aria-label="Przesuń w dół" onClick={() => moveGroup(gi, 1)} disabled={gi === groups.length - 1}><ArrowDown className="size-3.5" aria-hidden="true" /></button>
                  <button type="button" className={ghostButton} aria-label={`Usuń grupę ${g.name}`} onClick={() => setForm((f) => ({ ...f, groups: f.groups.filter((_, i) => i !== gi) }))}><Trash2 className="size-3.5" aria-hidden="true" /></button>
                </div>
                <label className={labelClass}>Min. wybór<input className={inputClass} inputMode="numeric" value={g.min_select} onChange={(e) => setGroup(gi, { min_select: e.target.value })} /></label>
                <label className={labelClass}>Max. wybór<input className={inputClass} inputMode="numeric" value={g.max_select} onChange={(e) => setGroup(gi, { max_select: e.target.value })} placeholder="bez limitu" /></label>
              </div>
              <ul className="mt-3 flex flex-col gap-2">
                {g.options.map((o, oi) => {
                  const key = gi * 1000 + oi
                  const cost = optionCost(o, byId)
                  const ingredient = o.ingredient_id ? byId.get(o.ingredient_id) : undefined
                  return (
                    <li key={o.id ?? `new-${oi}`} className={cn('grid grid-cols-2 gap-2 rounded-lg bg-zinc-50 p-2 sm:grid-cols-[auto_1.4fr_5.5rem_1.4fr_5.5rem_auto]', !o.active && 'opacity-60')}>
                      <label className="col-span-2 flex items-center gap-2 text-xs text-zinc-600 sm:col-span-1">
                        <input type="checkbox" className="size-4 accent-primary" checked={sample.has(key)} onChange={() => setSample((all) => { const n = new Set(all); if (n.has(key)) n.delete(key); else n.add(key); return n })} />
                        <span className="sm:sr-only">Do przykładowego burgera</span>
                      </label>
                      <label className={cn(labelClass, 'col-span-2 sm:col-span-1')}>Opcja<input className={cn(inputClass, 'h-9')} value={o.name} maxLength={80} onChange={(e) => setOption(gi, oi, { name: e.target.value })} placeholder="np. Bekon" /></label>
                      <label className={labelClass}>Dopłata zł<input className={cn(inputClass, 'h-9')} inputMode="decimal" value={o.price} onChange={(e) => setOption(gi, oi, { price: e.target.value })} placeholder="0" /></label>
                      <label className={labelClass}>Składnik
                        <select className={cn(inputClass, 'h-9')} value={o.ingredient_id} onChange={(e) => setOption(gi, oi, { ingredient_id: e.target.value })}>
                          <option value="">Koszt ręcznie</option>
                          {costs.ingredients.filter((i) => !i.bill_packaging).map((i) => <option key={i.id} value={i.id}>{`${i.name} (${i.unit})`}</option>)}
                        </select>
                      </label>
                      {o.ingredient_id
                        ? <label className={labelClass}>{`Ilość ${ingredient?.unit ?? ''}`}<input className={cn(inputClass, 'h-9')} inputMode="decimal" value={o.quantity} onChange={(e) => setOption(gi, oi, { quantity: e.target.value })} placeholder="150" /></label>
                        : <label className={labelClass}>Koszt zł<input className={cn(inputClass, 'h-9')} inputMode="decimal" value={o.custom_cost} onChange={(e) => setOption(gi, oi, { custom_cost: e.target.value })} placeholder="0" /></label>}
                      <div className="flex items-end gap-1">
                        <button type="button" className={cn(ghostButton, 'px-2')} onClick={() => setOption(gi, oi, { active: !o.active })}>{o.active ? 'Ukryj' : 'Pokaż'}</button>
                        <button type="button" className={ghostButton} aria-label={`Usuń ${o.name}`} onClick={() => setGroup(gi, { options: g.options.filter((_, j) => j !== oi) })}><Trash2 className="size-3.5" aria-hidden="true" /></button>
                      </div>
                      <p className="col-span-2 text-[11px] text-zinc-500 sm:col-span-6">{`Koszt ${formatMoney(cost)}${num(o.price) > 0 ? ` · zostaje ${formatMoney(num(o.price) - cost)} (${formatPercent(marginPercent(num(o.price), cost))})` : ''}`}</p>
                    </li>
                  )
                })}
              </ul>
              <button type="button" className={cn(ghostButton, 'mt-2')} onClick={() => setGroup(gi, { options: [...g.options, { name: '', price: '', ingredient_id: '', quantity: '', custom_cost: '', active: true }] })}><Plus className="size-3.5" aria-hidden="true" />Dodaj opcję</button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3">
          <button type="button" className={ghostButton} onClick={() => setForm((f) => ({ ...f, groups: [...f.groups, { name: '', min_select: '0', max_select: '', options: [] }] }))}><Plus className="size-3.5" aria-hidden="true" />Dodaj grupę</button>
          {picked.length > 0 && <span className="text-sm text-zinc-700">{`Przykład: cena ${formatMoney(samplePrice)}, surowce ${formatMoney(sampleCost)}, `}<b className={sampleMargin < target ? 'text-amber-600' : 'text-emerald-700'}>{`marża ${formatPercent(sampleMargin)}`}</b></span>}
          <button type="button" className={cn(primaryButton, 'ml-auto')} disabled={saving} onClick={() => save()}>Zapisz konfigurator</button>
        </div>
      </Section>
    </>
  )
}
