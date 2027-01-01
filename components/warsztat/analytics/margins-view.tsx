'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { RotateCcw, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COSTS_KEY, LOW_MARGIN_PERCENT, jsonFetcher, marginPercent, sendJson, suggestedPrice, type CostsData } from '@/lib/analytics'
import { HowTo, LoadState, Section, Stat, ViewHeader, formatMoney, formatPercent, ghostButton, inputClass, labelClass, primaryButton } from './analytics-parts'

const MARGINS_KEY = '/api/workshop/margins'

const HOW_TO: Array<[string, string]> = [
  ['Marża', 'Ile procent ceny zostaje po zapłaceniu za surowce i opakowania z receptury. Np. burger za 30 zł z surowcami za 9 zł ma marżę 70%.'],
  ['Cena albo marża', 'Przy każdym produkcie wpisz nową cenę – od razu zobaczysz marżę. Albo wpisz marżę – od razu zobaczysz cenę. Działa w obie strony.'],
  ['Zapis', 'Zmienione pozycje są podświetlone. Kliknij „Zapisz ceny”, żeby trafiły do menu. Bez kliknięcia nic się nie zmienia.'],
  ['Bez receptury', 'Produkty bez receptury liczymy szacunkowo (koszt = ustawiony % ceny). Wpisz recepturę w „Koszty i receptury”, żeby marża była dokładna.'],
]

type Row = { key: string; productId: string; variantId: string | null; name: string; category: string | null; price: number; cost: number; exact: boolean; margin: number }
type Draft = { price: string; margin: string }

const toNumber = (value: string) => Number(value.replace(',', '.').trim())
const round2 = (value: number) => Math.round(value * 100) / 100
const fmt = (value: number) => (Number.isFinite(value) ? String(round2(value)).replace('.', ',') : '')

export function MarginsView() {
  const { data, error, isLoading, mutate } = useSWR<CostsData>(COSTS_KEY, jsonFetcher, { revalidateOnFocus: false })
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Marże i ceny" description="Ile zarabiasz na każdym produkcie. Zmień cenę i zobacz marżę albo wpisz marżę i zobacz cenę." />
      <HowTo items={HOW_TO} />
      <LoadState error={error} loading={isLoading && !data} />
      {data && <MarginsContent key={`${data.targetMarginPercent}-${data.foodCostPercent}`} data={data} onSaved={() => mutate()} />}
    </div>
  )
}

function MarginsContent({ data, onSaved }: { data: CostsData; onSaved: () => void }) {
  const [target, setTarget] = useState(String(data.targetMarginPercent ?? LOW_MARGIN_PERCENT))
  const [foodCost, setFoodCost] = useState(String(data.foodCostPercent))
  const [query, setQuery] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [drafts, setDrafts] = useState<Map<string, Draft>>(new Map())
  const [saving, setSaving] = useState(false)

  const targetValue = toNumber(target)
  const effectiveTarget = targetValue >= 0 && targetValue <= 95 ? targetValue : data.targetMarginPercent

  const rows = useMemo<Row[]>(() => data.costs.map((c) => {
    const product = data.products.find((p) => p.id === c.product_id)
    const price = c.variant_id ? data.variants.find((v) => v.id === c.variant_id)?.price ?? product?.price ?? 0 : product?.price ?? 0
    const cost = c.has_recipe ? c.cost ?? 0 : (price * data.foodCostPercent) / 100
    return {
      key: `${c.product_id}:${c.variant_id ?? ''}`, productId: c.product_id, variantId: c.variant_id,
      name: `${product?.name ?? c.product_id}${c.variant_name ? ` · ${c.variant_name}` : ''}`, category: product?.category ?? null,
      price, cost, exact: c.has_recipe, margin: marginPercent(price, cost),
    }
  }), [data])

  const exact = rows.filter((r) => r.exact && r.price > 0)
  const avg = exact.length ? exact.reduce((s, r) => s + r.margin, 0) / exact.length : null
  const revenue = exact.reduce((s, r) => s + r.price, 0)
  const weighted = revenue > 0 ? (exact.reduce((s, r) => s + (r.price - r.cost), 0) / revenue) * 100 : null
  const below = exact.filter((r) => r.margin < effectiveTarget)

  const q = query.trim().toLowerCase()
  const shown = rows
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.category?.toLowerCase().includes(q))
    .filter((r) => !onlyLow || (r.exact && r.margin < effectiveTarget))
    .sort((a, b) => Number(b.exact) - Number(a.exact) || a.margin - b.margin)

  const changed = rows.flatMap((r) => {
    const d = drafts.get(r.key)
    if (!d) return []
    const price = round2(toNumber(d.price))
    return price > 0 && Math.abs(price - r.price) >= 0.01 ? [{ row: r, price }] : []
  })
  const invalid = [...drafts.values()].some((d) => !(toNumber(d.price) > 0))

  function setDraft(key: string, draft: Draft | null) {
    setDrafts((all) => {
      const next = new Map(all)
      if (draft) next.set(key, draft)
      else next.delete(key)
      return next
    })
  }

  function onPrice(r: Row, value: string) {
    const price = toNumber(value)
    const cost = r.exact ? r.cost : (price * data.foodCostPercent) / 100
    setDraft(r.key, { price: value, margin: price > 0 ? fmt(marginPercent(price, cost)) : '' })
  }

  function onMargin(r: Row, value: string) {
    const margin = toNumber(value)
    if (!r.exact || !(margin >= 0 && margin < 100)) return setDraft(r.key, { price: drafts.get(r.key)?.price ?? fmt(r.price), margin: value })
    setDraft(r.key, { price: fmt(suggestedPrice(r.cost, margin, 'none') ?? r.price), margin: value })
  }

  function fillTarget() {
    setDrafts((all) => {
      const next = new Map(all)
      for (const r of shown) {
        if (!r.exact || r.margin >= effectiveTarget) continue
        const price = suggestedPrice(r.cost, effectiveTarget)
        if (price !== null) next.set(r.key, { price: fmt(price), margin: fmt(marginPercent(price, r.cost)) })
      }
      return next
    })
  }

  async function saveSettings() {
    try {
      await sendJson(MARGINS_KEY, 'PUT', { targetMarginPercent: target, foodCostPercent: foodCost })
      toast.success('Zapisano ustawienia marży.')
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  async function savePrices() {
    if (!changed.length || invalid) return
    if (!window.confirm(`Zmienić ceny ${changed.length} pozycji w menu?`)) return
    setSaving(true)
    try {
      await sendJson(MARGINS_KEY, 'POST', { prices: changed.map(({ row, price }) => ({ productId: row.productId, variantId: row.variantId, price })) })
      toast.success('Ceny w menu zmienione.')
      setDrafts(new Map())
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Średnia marża" value={formatPercent(avg)} hint="średnia z produktów z recepturą" tone={avg !== null && avg < effectiveTarget ? 'warn' : 'good'} />
        <Stat label="Marża ważona ceną" value={formatPercent(weighted)} hint="droższe produkty liczą się bardziej" />
        <Stat label="Docelowa marża" value={`${effectiveTarget}%`} hint="cel dla całego menu" />
        <Stat label="Poniżej celu" value={`${below.length} z ${exact.length}`} hint="produktów z recepturą" tone={below.length ? 'warn' : 'good'} />
      </div>

      <Section title="Ogólne ustawienia marży" description="Cel dla całego menu. Produkty poniżej celu są na pomarańczowo.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <label className={labelClass}>Docelowa marża (%)<input className={inputClass} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          <label className={labelClass}>Koszt surowca bez receptury (% ceny)<input className={inputClass} inputMode="decimal" value={foodCost} onChange={(e) => setFoodCost(e.target.value)} /></label>
          <div className="col-span-2 flex items-end sm:col-span-1"><button type="button" className={cn(primaryButton, 'w-full')} onClick={saveSettings}>Zapisz</button></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[55, 60, 65, 70, 75].map((p) => (
            <button key={p} type="button" className={cn(ghostButton, String(p) === target && 'border-primary text-primary')} onClick={() => setTarget(String(p))}>{`${p}%`}</button>
          ))}
        </div>
      </Section>

      <Section title="Ceny i marża produktów" description="Wpisz cenę albo marżę – druga wartość przeliczy się sama. Od najniższej marży.">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative block flex-1">
            <span className="sr-only">Szukaj produktu</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
            <input className={cn(inputClass, 'pl-9')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj produktu lub kategorii" />
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-zinc-600">
            <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} className="size-4 accent-primary" />Tylko poniżej celu
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={ghostButton} onClick={fillTarget}>{`Wpisz ceny pod ${effectiveTarget}% (poniżej celu)`}</button>
          {drafts.size > 0 && <button type="button" className={ghostButton} onClick={() => setDrafts(new Map())}>Cofnij zmiany</button>}
          <button type="button" className={cn(primaryButton, 'ml-auto')} onClick={savePrices} disabled={!changed.length || invalid || saving}>{`Zapisz ceny (${changed.length})`}</button>
        </div>

        <ul className="mt-3 flex max-h-[36rem] flex-col divide-y divide-zinc-100 overflow-y-auto">
          {shown.map((r) => {
            const d = drafts.get(r.key)
            const draftPrice = d ? toNumber(d.price) : r.price
            const draftCost = r.exact ? r.cost : (draftPrice * data.foodCostPercent) / 100
            const draftMargin = draftPrice > 0 ? marginPercent(draftPrice, draftCost) : null
            const isChanged = !!d && draftPrice > 0 && Math.abs(round2(draftPrice) - r.price) >= 0.01
            return (
              <li key={r.key} className={cn('flex flex-col gap-2 py-2.5', isChanged && '-mx-2 rounded-xl bg-primary/5 px-2')}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-800">{r.name}</p>
                    <p className="text-[11px] text-zinc-500">
                      {`surowce ${formatMoney(r.exact ? r.cost : draftCost)}${r.exact ? '' : ' (szac.)'} · zostaje ${draftPrice > 0 ? formatMoney(draftPrice - draftCost) : '–'}`}
                      {isChanged && ` · było ${formatMoney(r.price)} / ${formatPercent(r.margin)}`}
                    </p>
                  </div>
                  <span className={cn('shrink-0 rounded-lg px-2 py-1 text-xs font-bold tabular-nums', !r.exact ? 'bg-zinc-100 text-zinc-500' : draftMargin !== null && draftMargin < effectiveTarget ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>{formatPercent(draftMargin)}</span>
                </div>
                <div className="flex items-end gap-2">
                  <label className={cn(labelClass, 'flex-1')}>
                    Cena (zł)
                    <input className={cn(inputClass, 'h-9 tabular-nums')} inputMode="decimal" value={d?.price ?? fmt(r.price)} onChange={(e) => onPrice(r, e.target.value)} />
                  </label>
                  <label className={cn(labelClass, 'flex-1')}>
                    {r.exact ? 'Marża (%)' : 'Marża (szac.)'}
                    <input className={cn(inputClass, 'h-9 tabular-nums', !r.exact && 'bg-zinc-50 text-zinc-500')} inputMode="decimal" readOnly={!r.exact} title={r.exact ? undefined : 'Dodaj recepturę, żeby wpisywać marżę'} value={d?.margin ?? fmt(r.margin)} onChange={(e) => onMargin(r, e.target.value)} />
                  </label>
                  {d && (
                    <button type="button" aria-label={`Cofnij zmianę ${r.name}`} className={cn(ghostButton, 'size-9 shrink-0 px-0')} onClick={() => setDraft(r.key, null)}>
                      <RotateCcw className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
          {!shown.length && <li className="py-4 text-center text-sm text-zinc-500">Brak produktów do pokazania.</li>}
        </ul>
      </Section>

    </>
  )
}
