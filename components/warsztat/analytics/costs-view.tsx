'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { Link2, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COSTS_KEY, LOW_MARGIN_PERCENT, jsonFetcher, marginPercent, sendJson, suggestedPrice, type CostsData, type Ingredient } from '@/lib/analytics'
import { PACKAGING, type PackagingKind } from '@/lib/packaging'
import { HowTo, LoadState, Section, Stat, ViewHeader, formatMoney, formatPercent, ghostButton, inputClass, labelClass, primaryButton } from './analytics-parts'
import { IngredientAssignPanel } from './ingredient-assign-panel'
import { BillPackagingSection } from './bill-packaging-section'
import { BUY_UNITS, parseAmount, priceLabel, toBuyUnit, unitCost, type BuyUnit } from './ingredient-units'

const HOW_TO: Array<[string, string]> = [
  ['Krok 1 – składniki bazowe', 'Wpisz raz, za ile kupujesz, np. 1 kg wołowiny za 50 zł albo 1 szt sałaty za 0,50 zł. Odpad = ile procent się marnuje (np. tłuszcz przy smażeniu).'],
  ['Krok 2a – przypisz do wielu', 'Przy składniku kliknij „Przypisz” i wpisz, ile go idzie do każdego produktu (np. 100 g mięsa). Możesz wpisać jedną ilość wszystkim burgerom naraz.'],
  ['Krok 2b – albo po produkcie', 'Kliknij produkt i wpisz, ile czego idzie na 1 sztukę. Każdy wariant (np. Single i Double) ma osobną recepturę i osobny koszt.'],
  ['Zmiana ceny', 'Gdy mięso podrożeje, zmień cenę tylko w składniku – koszt wszystkich burgerów przeliczy się sam.'],
  ['Opakowania w recepturze', 'Opakowanie, którego NIE doliczasz do rachunku (np. papier pod burgera), wpisz do receptury – to koszt produktu.'],
  ['Opakowania z rachunku', 'Pudełko lub torbę doliczaną na kasie dodaj jako opakowanie (jednostka „szt”), wpisz cenę zakupu i w polu „Na rachunku jako” wybierz które. Wtedy zobaczysz, ile na nich zarabiasz. Nie dodawaj ich do receptur.'],
  ['Brak składnika na liście?', 'W recepturze kliknij „Nowy składnik” – wpiszesz nazwę i cenę bez wychodzenia z receptury. Składniki są dowolne, wpisujesz własne.'],
  ['Zostaje', 'Ile procent ceny zostaje po zapłaceniu za surowce. Poniżej docelowej marży (ustawiasz w „Marże i ceny”) jest na pomarańczowo.'],
  ['szac.', 'Brak receptury – koszt zgadujemy jako procent ceny (food cost).'],
]

export function CostsView() {
  const { data, error, isLoading, mutate } = useSWR<CostsData>(COSTS_KEY, jsonFetcher, { revalidateOnFocus: false })
  const [selected, setSelected] = useState<{ productId: string; variantId: string | null } | null>(null)
  const [assigning, setAssigning] = useState<string | null>(null)
  const assignedIngredient = data?.ingredients.find((i) => i.id === assigning)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Koszty i receptury" description="Ile kosztuje zrobienie każdego produktu i ile na nim zostaje. Ceny w menu się tu nie zmieniają." />
      <HowTo items={HOW_TO} />
      <LoadState error={error} loading={isLoading && !data} />
      {data && (
        <>
          <Summary data={data} />
          <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[1fr_1.2fr]">
            <IngredientsPanel data={data} onSaved={() => mutate()} onAssign={(id) => { setSelected(null); setAssigning(id) }} />
            <ProductsPanel data={data} onEdit={(target) => { setAssigning(null); setSelected(target) }} />
          </div>
          {assignedIngredient && <IngredientAssignPanel key={assignedIngredient.id} data={data} ingredient={assignedIngredient} onClose={() => setAssigning(null)} onSaved={() => mutate()} />}
          {selected && <RecipeEditor key={`${selected.productId}-${selected.variantId}`} data={data} target={selected} onClose={() => setSelected(null)} onSaved={() => mutate()} />}
          <BillPackagingSection />
        </>
      )}
    </div>
  )
}

function Summary({ data }: { data: CostsData }) {
  const withRecipe = data.costs.filter((c) => c.has_recipe)
  const priced = withRecipe.map((c) => {
    const price = c.variant_id ? data.variants.find((v) => v.id === c.variant_id)?.price : data.products.find((p) => p.id === c.product_id)?.price
    return price ? marginPercent(price, c.cost ?? 0) : null
  }).filter((m): m is number => m !== null)
  const avg = priced.length ? priced.reduce((a, b) => a + b, 0) / priced.length : null
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      <Stat label="Wpisane składniki" value={String(data.ingredients.length)} hint="i opakowania" />
      <Stat label="Mają recepturę" value={`${withRecipe.length} z ${data.costs.length}`} hint="produktów i wariantów" />
      <Stat label="Średnio zostaje" hint="tylko produkty z recepturą" value={formatPercent(avg)} tone={avg !== null && avg < (data.targetMarginPercent ?? LOW_MARGIN_PERCENT) ? 'warn' : 'good'} />
      <Stat label="Gdy brak receptury" value={`${data.foodCostPercent}% ceny`} hint="tyle zakładamy na surowce" />
    </div>
  )
}

const emptyForm = { id: '', name: '', kind: 'ingredient', buy: 'kg' as BuyUnit, purchase_price: '', purchase_quantity: '', waste_percent: '', bill_packaging: '' }

function IngredientsPanel({ data, onSaved, onAssign }: { data: CostsData; onSaved: () => void; onAssign: (id: string) => void }) {
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: event.target.value }))
  const usage = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of data.recipes) counts.set(r.ingredient_id, (counts.get(r.ingredient_id) ?? 0) + 1)
    return counts
  }, [data.recipes])
  const buy = BUY_UNITS[form.buy]
  const previewPrice = parseAmount(form.purchase_price)
  const previewQuantity = parseAmount(form.purchase_quantity) * buy.factor
  const previewWaste = parseAmount(form.waste_percent || '0')
  const preview = previewPrice >= 0 && previewQuantity > 0 && previewWaste >= 0 && previewWaste < 100
    ? unitCost({ purchase_price: previewPrice, purchase_quantity: previewQuantity, waste_percent: previewWaste })
    : null

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const { buy: buyUnit, ...rest } = form
      await sendJson(COSTS_KEY, 'POST', { ...rest, id: form.id || undefined, unit: BUY_UNITS[buyUnit].base, purchase_quantity: parseAmount(form.purchase_quantity) * BUY_UNITS[buyUnit].factor })
      toast.success(form.id ? 'Zapisano składnik.' : 'Dodano składnik.')
      setForm(emptyForm)
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(ingredient: Ingredient) {
    if (!window.confirm(`Usunąć „${ingredient.name}”?`)) return
    try {
      await sendJson(`${COSTS_KEY}?ingredient=${ingredient.id}`, 'DELETE')
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <Section title="1. Składniki bazowe i opakowania" description="Wpisz raz, za ile kupujesz (np. 1 kg mięsa za 50 zł). Potem w recepturach podajesz tylko gramy – koszt liczy się sam.">
      <form onSubmit={save} className="grid grid-cols-2 gap-2 sm:grid-cols-6">
        <label className={cn(labelClass, 'col-span-2 sm:col-span-3')}>Nazwa<input className={inputClass} value={form.name} onChange={set('name')} required maxLength={120} placeholder="np. Wołowina mielona" /></label>
        <label className={cn(labelClass, 'sm:col-span-2')}>Rodzaj
          <select className={inputClass} value={form.kind} onChange={set('kind')}><option value="ingredient">Składnik</option><option value="packaging">Opakowanie</option></select>
        </label>
        <label className={labelClass}>Kupuję na
          <select className={inputClass} value={form.buy} onChange={set('buy')} disabled={Boolean(form.bill_packaging)}>
            <option value="kg">kg</option><option value="g">g</option><option value="l">l</option><option value="ml">ml</option><option value="szt">szt</option>
          </select>
        </label>
        <label className={cn(labelClass, 'sm:col-span-2')}>Zapłaciłem (zł)<input className={inputClass} inputMode="decimal" value={form.purchase_price} onChange={set('purchase_price')} required placeholder="50" /></label>
        <label className={cn(labelClass, 'sm:col-span-2')}>{`Za ile ${form.buy}`}<input className={inputClass} inputMode="decimal" value={form.purchase_quantity} onChange={set('purchase_quantity')} required placeholder={form.buy === 'kg' || form.buy === 'l' ? '1' : '100'} /></label>
        <label className={labelClass}>Marnuje się %<input className={inputClass} inputMode="decimal" value={form.waste_percent} onChange={set('waste_percent')} placeholder="0" /></label>
        <div className="col-span-2 flex items-end gap-2 sm:col-span-1">
          <button type="submit" className={cn(primaryButton, 'w-full')} disabled={saving}>{form.id ? 'Zapisz' : <><Plus className="size-4" aria-hidden="true" />Dodaj</>}</button>
        </div>
        {form.kind === 'packaging' && (
          <label className={cn(labelClass, 'col-span-2 sm:col-span-6')}>Na rachunku jako
            <select className={inputClass} value={form.bill_packaging} onChange={(e) => setForm((f) => ({ ...f, bill_packaging: e.target.value, buy: e.target.value ? 'szt' : f.buy }))}>
              <option value="">Nie doliczam do rachunku (wpiszę do receptury)</option>
              {(Object.keys(PACKAGING) as PackagingKind[]).map((k) => <option key={k} value={k}>{`${PACKAGING[k].name} (klient płaci ${formatMoney(PACKAGING[k].price)})`}</option>)}
            </select>
          </label>
        )}
        {preview !== null && (
          <p className="col-span-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900 sm:col-span-6">
            {buy.base === 'szt'
              ? `1 szt kosztuje ${formatMoney(preview)}.`
              : `1 ${buy.base} kosztuje ${formatMoney(preview)}, czyli 100 ${buy.base} w recepturze = ${formatMoney(preview * 100)}.`}
          </p>
        )}
        {form.id && <button type="button" className={cn(ghostButton, 'col-span-2 sm:col-span-6')} onClick={() => setForm(emptyForm)}>Anuluj edycję</button>}
      </form>
      <ul className="mt-4 flex max-h-96 flex-col divide-y divide-zinc-100 overflow-y-auto">
        {data.ingredients.map((i) => {
          const shown = toBuyUnit(i)
          const price = priceLabel(i)
          const used = usage.get(i.id) ?? 0
          return (
            <li key={i.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-zinc-800">{i.name}{i.kind === 'packaging' && <span className="ml-1.5 rounded bg-sky-50 px-1 py-0.5 text-[10px] font-bold text-sky-700">{i.bill_packaging ? `na rachunku: ${PACKAGING[i.bill_packaging].short}` : 'opakowanie'}</span>}</p>
                <p className="text-[11px] text-zinc-500">{`${formatMoney(price.value)}/${price.per} · ${used ? `w ${used} recepturach` : 'nieużywany'}`}</p>
              </div>
              {!i.bill_packaging && (
                <button type="button" className={cn(ghostButton, 'gap-1 px-2 text-xs')} onClick={() => onAssign(i.id)} aria-label={`Przypisz ${i.name} do produktów`}>
                  <Link2 className="size-3.5" aria-hidden="true" /><span className="hidden sm:inline">Przypisz</span>
                </button>
              )}
              <button type="button" className={ghostButton} aria-label={`Edytuj ${i.name}`} onClick={() => setForm({ id: i.id, name: i.name, kind: i.kind, buy: shown.buy, purchase_price: String(i.purchase_price), purchase_quantity: String(shown.quantity), waste_percent: String(i.waste_percent), bill_packaging: i.bill_packaging ?? '' })}><Pencil className="size-3.5" aria-hidden="true" /></button>
              <button type="button" className={ghostButton} aria-label={`Usuń ${i.name}`} onClick={() => remove(i)}><Trash2 className="size-3.5" aria-hidden="true" /></button>
            </li>
          )
        })}
        {!data.ingredients.length && <li className="py-4 text-center text-sm text-zinc-500">Dodaj pierwszy składnik, żeby zbudować recepturę.</li>}
      </ul>
    </Section>
  )
}

function ProductsPanel({ data, onEdit }: { data: CostsData; onEdit: (target: { productId: string; variantId: string | null }) => void }) {
  const [query, setQuery] = useState('')
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.costs.map((c) => {
      const product = data.products.find((p) => p.id === c.product_id)
      const price = c.variant_id ? data.variants.find((v) => v.id === c.variant_id)?.price ?? product?.price ?? 0 : product?.price ?? 0
      const cost = c.has_recipe ? c.cost ?? 0 : (price * data.foodCostPercent) / 100
      const inherited = Boolean(c.variant_id) && c.has_recipe && !data.recipes.some((r) => r.product_id === c.product_id && r.variant_id === c.variant_id)
      return { ...c, inherited, name: product?.name ?? c.product_id, category: product?.category, price, cost, margin: marginPercent(price, cost) }
    }).filter((r) => !q || r.name.toLowerCase().includes(q) || r.category?.toLowerCase().includes(q))
  }, [data, query])

  return (
    <Section title="2. Produkty – kliknij, żeby wpisać recepturę" description="Każdy wariant ma osobną linię i osobny koszt.">
      <label className="relative block">
        <span className="sr-only">Szukaj produktu</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
        <input className={cn(inputClass, 'pl-9')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj produktu lub kategorii" />
      </label>
      <ul className="mt-3 flex max-h-[30rem] flex-col divide-y divide-zinc-100 overflow-y-auto">
        {rows.map((r) => (
          <li key={`${r.product_id}-${r.variant_id}`}>
            <button type="button" onClick={() => onEdit({ productId: r.product_id, variantId: r.variant_id })} className="flex w-full items-center gap-3 py-2 text-left hover:bg-zinc-50">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-zinc-800">{r.name}{r.variant_name && <span className="font-normal text-zinc-500">{` · ${r.variant_name}`}</span>}</p>
                <p className="text-[11px] text-zinc-500">{`cena ${formatMoney(r.price)} · surowce ${formatMoney(r.cost)}${r.has_recipe ? (r.inherited ? ' (z receptury ogólnej)' : '') : ' (szac.)'}`}</p>
              </div>
              <span className={cn('shrink-0 rounded-lg px-2 py-1 text-xs font-bold tabular-nums', !r.has_recipe ? 'bg-zinc-100 text-zinc-500' : r.margin < (data.targetMarginPercent ?? LOW_MARGIN_PERCENT) ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>{formatPercent(r.margin)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function RecipeEditor({ data, target, onClose, onSaved }: { data: CostsData; target: { productId: string; variantId: string | null }; onClose: () => void; onSaved: () => void }) {
  const product = data.products.find((p) => p.id === target.productId)
  const variant = data.variants.find((v) => v.id === target.variantId)
  const price = variant?.price ?? product?.price ?? 0
  const own = data.recipes.filter((r) => r.product_id === target.productId && r.variant_id === target.variantId)
  const copiedFromBase = target.variantId !== null && own.length === 0 && data.recipes.some((r) => r.product_id === target.productId && r.variant_id === null)
  const [lines, setLines] = useState(() =>
    (copiedFromBase ? data.recipes.filter((r) => r.product_id === target.productId && r.variant_id === null) : own).map((r) => ({ ingredientId: r.ingredient_id, quantity: String(r.quantity) })),
  )
  const [saving, setSaving] = useState(false)
  const [created, setCreated] = useState<Ingredient[]>([])
  const byId = new Map([...created, ...data.ingredients].map((i) => [i.id, i]))
  const target_ = data.targetMarginPercent ?? LOW_MARGIN_PERCENT
  const suggestion = suggestedPrice(lines.reduce((sum, l) => { const i = byId.get(l.ingredientId); return sum + (i ? unitCost(i) * (Number(l.quantity.replace(',', '.')) || 0) : 0) }, 0), target_)
  const cost = lines.reduce((sum, l) => { const i = byId.get(l.ingredientId); return sum + (i ? unitCost(i) * (Number(l.quantity.replace(',', '.')) || 0) : 0) }, 0)
  const margin = marginPercent(price, cost)
  const unused = data.ingredients.filter((i) => !lines.some((l) => l.ingredientId === i.id))

  async function save() {
    setSaving(true)
    try {
      await sendJson(COSTS_KEY, 'PUT', { productId: target.productId, variantId: target.variantId, lines: lines.map((l) => ({ ingredientId: l.ingredientId, quantity: Number(l.quantity.replace(',', '.')) })) })
      toast.success('Zapisano recepturę.')
      onSaved()
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section title={`Receptura: ${product?.name ?? ''}${variant ? ` · ${variant.name}` : ''}`} description={variant ? `Ile czego idzie na 1 sztukę wariantu „${variant.name}”. Ta receptura dotyczy tylko tego wariantu.` : 'Ile czego idzie na 1 sztukę. Warianty bez własnej receptury użyją tej.'}>
      <div className="flex flex-col gap-2">
        {copiedFromBase && <p className="rounded-xl bg-sky-50 p-2.5 text-xs text-sky-900">Ten wariant nie miał własnej receptury, więc skopiowaliśmy ogólną. Popraw gramatury (np. więcej mięsa w Double) i kliknij „Zapisz recepturę”.</p>}
        {lines.map((line, index) => {
          const ingredient = byId.get(line.ingredientId)
          return (
            <div key={line.ingredientId} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-zinc-800">{ingredient?.name}</span>
              <label className="flex items-center gap-1 text-xs text-zinc-500">
                <span className="sr-only">{`Ilość ${ingredient?.name}`}</span>
                <input className={cn(inputClass, 'h-9 w-24 text-right')} inputMode="decimal" value={line.quantity} onChange={(e) => setLines((all) => all.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l)))} />
                {ingredient?.unit}
              </label>
              <span className="w-20 text-right text-xs tabular-nums text-zinc-500">{ingredient ? formatMoney(unitCost(ingredient) * (Number(line.quantity.replace(',', '.')) || 0)) : ''}</span>
              <button type="button" className={ghostButton} aria-label={`Usuń ${ingredient?.name}`} onClick={() => setLines((all) => all.filter((_, i) => i !== index))}><X className="size-3.5" aria-hidden="true" /></button>
            </div>
          )
        })}
        {unused.length > 0 && (
          <label className={labelClass}>Dodaj składnik
            <select className={inputClass} value="" onChange={(e) => e.target.value && setLines((all) => [...all, { ingredientId: e.target.value, quantity: '' }])}>
              <option value="">Wybierz…</option>
              {unused.map((i) => <option key={i.id} value={i.id}>{`${i.name} (${i.unit})`}</option>)}
            </select>
          </label>
        )}
        <QuickIngredient onCreated={(ingredient) => { setCreated((all) => [...all, ingredient]); setLines((all) => [...all, { ingredientId: ingredient.id, quantity: '' }]); onSaved() }} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-3 text-sm">
        <span>{`Cena: `}<b>{formatMoney(price)}</b></span>
        <span>{`Surowce: `}<b>{formatMoney(cost)}</b></span>
        <span className={margin < target_ ? 'font-bold text-amber-600' : 'font-bold text-emerald-700'}>{`Zostaje ${formatMoney(price - cost)} (${formatPercent(margin)})`}</span>
        {suggestion !== null && Math.abs(suggestion - price) >= 0.5 && <span className="text-xs text-zinc-500">{`Przy marży ${target_}% cena: ${formatMoney(suggestion)}`}</span>}
        <div className="ml-auto flex gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>Zamknij</button>
          <button type="button" className={primaryButton} onClick={save} disabled={saving}>Zapisz recepturę</button>
        </div>
      </div>
    </Section>
  )
}

/** Lets the owner type a brand-new ingredient straight from the recipe, without leaving it. */
function QuickIngredient({ onCreated }: { onCreated: (ingredient: Ingredient) => void }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ name: '', price: '', quantity: '1', buy: 'kg' as BuyUnit })
  const [saving, setSaving] = useState(false)
  if (!open) {
    return (
      <button type="button" className={cn(ghostButton, 'self-start')} onClick={() => setOpen(true)}>
        <Plus className="size-3.5" aria-hidden="true" />Nowy składnik (nie ma go na liście)
      </button>
    )
  }
  async function add() {
    const unit = BUY_UNITS[form.buy]
    const price = parseAmount(form.price)
    const quantity = parseAmount(form.quantity) * unit.factor
    if (!form.name.trim() || !(price >= 0) || !(quantity > 0)) { toast.error('Wpisz nazwę, cenę i ilość.'); return }
    setSaving(true)
    try {
      const res = await sendJson(COSTS_KEY, 'POST', { name: form.name.trim(), kind: 'ingredient', unit: unit.base, purchase_price: price, purchase_quantity: quantity, waste_percent: 0, bill_packaging: '' }) as { id?: string }
      if (!res?.id) throw new Error('Nie udało się dodać składnika.')
      onCreated({ id: res.id, name: form.name.trim(), kind: 'ingredient', unit: unit.base, purchase_price: price, purchase_quantity: quantity, waste_percent: 0, active: true, bill_packaging: null })
      toast.success('Dodano składnik – wpisz gramaturę.')
      setForm({ name: '', price: '', quantity: '1', buy: 'kg' })
      setOpen(false)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-zinc-300 p-2.5 sm:grid-cols-6">
      <label className={cn(labelClass, 'col-span-2 sm:col-span-2')}>Nazwa<input className={inputClass} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} maxLength={120} placeholder="np. Sałata lodowa" /></label>
      <label className={labelClass}>Zapłaciłem (zł)<input className={inputClass} inputMode="decimal" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} placeholder="50" /></label>
      <label className={labelClass}>Za ile<input className={inputClass} inputMode="decimal" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></label>
      <label className={labelClass}>Jedn.
        <select className={inputClass} value={form.buy} onChange={(e) => setForm((f) => ({ ...f, buy: e.target.value as BuyUnit }))}>
          <option value="kg">kg</option><option value="g">g</option><option value="l">l</option><option value="ml">ml</option><option value="szt">szt</option>
        </select>
      </label>
      <div className="flex items-end gap-1.5">
        <button type="button" className={cn(primaryButton, 'flex-1 px-2')} onClick={add} disabled={saving}>Dodaj</button>
        <button type="button" className={ghostButton} onClick={() => setOpen(false)} aria-label="Anuluj"><X className="size-3.5" aria-hidden="true" /></button>
      </div>
    </div>
  )
}
