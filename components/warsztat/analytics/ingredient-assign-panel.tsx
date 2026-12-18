'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COSTS_KEY, sendJson, type CostsData, type Ingredient } from '@/lib/analytics'
import { Section, formatMoney, ghostButton, inputClass, labelClass, primaryButton } from './analytics-parts'
import { parseAmount, unitCost } from './ingredient-units'

type Target = { key: string; productId: string; variantId: string | null; name: string; variantName: string | null; category: string | null; initial: string }

export function IngredientAssignPanel({ data, ingredient, onClose, onSaved }: { data: CostsData; ingredient: Ingredient; onClose: () => void; onSaved: () => void }) {
  const targets = useMemo<Target[]>(() => {
    const quantityFor = (productId: string, variantId: string | null) =>
      data.recipes.find((r) => r.ingredient_id === ingredient.id && r.product_id === productId && r.variant_id === variantId)?.quantity
    return data.products.flatMap((product) => {
      const ownVariants = data.variants.filter((v) => v.product_id === product.id && data.recipes.some((r) => r.product_id === product.id && r.variant_id === v.id))
      return [{ id: null as string | null, name: null as string | null }, ...ownVariants.map((v) => ({ id: v.id as string | null, name: v.name as string | null }))].map((variant) => {
        const quantity = quantityFor(product.id, variant.id)
        return { key: `${product.id}|${variant.id ?? ''}`, productId: product.id, variantId: variant.id, name: product.name, variantName: variant.name, category: product.category, initial: quantity ? String(quantity) : '' }
      })
    })
  }, [data, ingredient.id])

  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(targets.map((t) => [t.key, t.initial])))
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [bulk, setBulk] = useState('')
  const [saving, setSaving] = useState(false)

  const categories = [...new Set(targets.map((t) => t.category).filter((c): c is string => Boolean(c)))]
  const q = query.trim().toLowerCase()
  const visible = targets.filter((t) => (!category || t.category === category) && (!q || t.name.toLowerCase().includes(q) || t.variantName?.toLowerCase().includes(q)))
  const changed = targets.filter((t) => (values[t.key] ?? '') !== t.initial)
  const usedCount = targets.filter((t) => parseAmount(values[t.key] ?? '') > 0).length
  const perUnit = unitCost(ingredient)

  function fillVisible(value: string) {
    setValues((all) => ({ ...all, ...Object.fromEntries(visible.map((t) => [t.key, value])) }))
  }

  async function save() {
    if (changed.some((t) => values[t.key] && !(parseAmount(values[t.key]) >= 0))) return toast.error('Wpisz poprawne ilości.')
    setSaving(true)
    try {
      await sendJson(COSTS_KEY, 'PATCH', {
        ingredientId: ingredient.id,
        targets: changed.map((t) => ({ productId: t.productId, variantId: t.variantId, quantity: values[t.key] ? parseAmount(values[t.key]) : 0 })),
      })
      toast.success(`Zapisano – „${ingredient.name}” jest w ${usedCount} pozycjach.`)
      onSaved()
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section
      title={`Gdzie jest „${ingredient.name}”`}
      description={`Wpisz, ile ${ingredient.unit} idzie do każdego produktu. Puste pole = produkt go nie zawiera. Koszt 1 ${ingredient.unit}: ${formatMoney(perUnit)}.`}
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="relative block">
            <span className="sr-only">Szukaj produktu</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
            <input className={cn(inputClass, 'pl-9')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj produktu" />
          </label>
          <label className={labelClass}>
            <span className="sr-only">Kategoria</span>
            <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Wszystkie kategorie</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-zinc-50 p-2.5">
          <label className={cn(labelClass, 'min-w-32 flex-1')}>{`Wpisz wszystkim widocznym (${visible.length})`}
            <input className={inputClass} inputMode="decimal" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={ingredient.unit === 'szt' ? '1' : '100'} />
          </label>
          <button type="button" className={primaryButton} disabled={!bulk || !(parseAmount(bulk) > 0)} onClick={() => fillVisible(bulk)}>{`Wstaw ${bulk || '…'} ${ingredient.unit}`}</button>
          <button type="button" className={ghostButton} onClick={() => fillVisible('')}>Wyczyść widoczne</button>
        </div>

        <ul className="flex max-h-[28rem] flex-col divide-y divide-zinc-100 overflow-y-auto">
          {visible.map((t) => {
            const amount = parseAmount(values[t.key] ?? '')
            return (
              <li key={t.key} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-zinc-800">{t.name}{t.variantName && <span className="font-normal text-zinc-500">{` · ${t.variantName}`}</span>}</p>
                  <p className="truncate text-[11px] text-zinc-500">{t.category ?? 'Bez kategorii'}{t.variantName ? ' · własna receptura wariantu' : ''}</p>
                </div>
                <label className="flex items-center gap-1 text-xs text-zinc-500">
                  <span className="sr-only">{`Ilość w ${t.name}${t.variantName ? ` ${t.variantName}` : ''}`}</span>
                  <input className={cn(inputClass, 'h-9 w-20 text-right', amount > 0 && 'border-emerald-300 bg-emerald-50/50')} inputMode="decimal" value={values[t.key] ?? ''} onChange={(e) => setValues((all) => ({ ...all, [t.key]: e.target.value }))} placeholder="–" />
                  <span className="w-6">{ingredient.unit}</span>
                </label>
                <span className="w-16 text-right text-xs tabular-nums text-zinc-500">{amount > 0 ? formatMoney(perUnit * amount) : ''}</span>
              </li>
            )
          })}
          {!visible.length && <li className="py-4 text-center text-sm text-zinc-500">Brak produktów dla tego filtra.</li>}
        </ul>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-3 text-sm">
        <span>{`Używany w `}<b>{usedCount}</b>{` pozycjach`}</span>
        {changed.length > 0 && <span className="text-zinc-500">{`${changed.length} zmian do zapisania`}</span>}
        <div className="ml-auto flex gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>Zamknij</button>
          <button type="button" className={primaryButton} onClick={save} disabled={saving || !changed.length}>Zapisz przypisania</button>
        </div>
      </div>
    </Section>
  )
}
