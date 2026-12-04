'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Copy, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ADVENT_COLORS, type AdventColor, type AdventKind } from '@/lib/advent'
import type { StaffProduct } from '@/lib/use-menu'
import type { MenuCategory } from '@/lib/menu'
import { inputClass, labelClass } from '../menu-editor/form-styles'

export type DayItemDeal = 'free' | 'price' | 'percent'
export type DayItemDraft = { product_id: string | null; category: string | null; name: string; quantity: number; deal: DayItemDeal; value: string }

const DEAL_OPTIONS: { id: DayItemDeal; label: string }[] = [
  { id: 'free', label: 'Gratis' },
  { id: 'price', label: 'Za kwotę' },
  { id: 'percent', label: 'Rabat %' },
]

const dealValue = (item: DayItemDraft) => Number(item.value.replace(',', '.'))

function itemLabel(item: DayItemDraft) {
  const target = item.category ? `${item.name.toLowerCase()} do wyboru` : item.name
  if (item.deal === 'price') return `${target} za ${item.value || 0} zł`
  if (item.deal === 'percent') return `${target} -${item.value || 0}%`
  return item.name
}

export type DayDraft = {
  kind: AdventKind
  title: string
  description: string
  stars: string
  items: DayItemDraft[]
  discount_type: 'percent' | 'amount'
  discount_value: string
  color: AdventColor
}

export const TILE_SWATCH: Record<AdventColor, string> = {
  red: 'bg-[linear-gradient(180deg,#d6322c,#8e1410)]',
  green: 'bg-[linear-gradient(180deg,#2f9a62,#105033)]',
  gold: 'bg-[linear-gradient(180deg,#ffe08a,#d49a2a)]',
}

export const ADVENT_KINDS: { id: AdventKind; label: string }[] = [
  { id: 'stars', label: 'Stars' },
  { id: 'food', label: 'Jedzenie (kod)' },
  { id: 'discount', label: 'Rabat (kod)' },
  { id: 'none', label: 'Tylko życzenia' },
]

const digits = (value: string) => value.replace(/\D/g, '')

/** Krótki opis problemu z dniem (do podświetlenia w kalendarzu) albo null, gdy dzień jest gotowy. */
export function dayIssue(day: DayDraft, productIds: Set<string>): string | null {
  if (!day.title.trim()) return 'Brak nazwy nagrody'
  if (day.kind === 'stars' && !(Number(day.stars) >= 1)) return 'Podaj liczbę Stars'
  if (day.kind === 'discount' && !(Number(day.discount_value.replace(',', '.')) > 0)) return 'Podaj wartość rabatu'
  if (day.kind === 'food') {
    if (day.items.length === 0) return 'Wybierz pozycję z menu'
    if (day.items.some((item) => !item.category && (!item.product_id || !productIds.has(item.product_id)))) return 'Pozycja spoza menu'
    if (day.items.some((item) => item.category && item.deal === 'free')) return 'Cała kategoria może być tylko za kwotę albo z rabatem %'
    if (day.items.some((item) => item.deal === 'price' && !(dealValue(item) >= 0 && item.value.trim()))) return 'Podaj cenę promocyjną'
    if (day.items.some((item) => item.deal === 'percent' && !(dealValue(item) > 0 && dealValue(item) <= 100))) return 'Rabat od 1 do 100%'
  }
  return null
}

export function suggestedTitle(day: DayDraft) {
  if (day.kind === 'stars') return `${Number(day.stars) || 0} Stars na start dnia`
  if (day.kind === 'discount') return `${day.discount_value || 0}${day.discount_type === 'percent' ? '%' : ' zł'} rabatu na zamówienie`
  if (day.kind === 'food' && day.items.length) {
    const free = day.items.filter((item) => item.deal === 'free')
    const deals = day.items.filter((item) => item.deal !== 'free').map(itemLabel)
    const label = [free.length ? `${free.map(itemLabel).join(' + ')} gratis` : '', ...deals].filter(Boolean).join(' + ')
    return label.charAt(0).toUpperCase() + label.slice(1)
  }
  return ''
}

function MenuPicker({
  products,
  categories,
  onPick,
  onPickCategory,
}: {
  products: StaffProduct[]
  categories: MenuCategory[]
  onPick: (product: StaffProduct) => void
  onPickCategory: (category: { id: string; label: string }) => void
}) {
  const [query, setQuery] = useState('')
  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const labels = new Map(categories.map((category) => [category.id, category.label]))
    const order = new Map(categories.map((category, index) => [category.id, index]))
    const byCategory = new Map<string, StaffProduct[]>()
    for (const product of products) {
      if (needle && !product.name.toLowerCase().includes(needle)) continue
      const list = byCategory.get(product.category) ?? []
      list.push(product)
      byCategory.set(product.category, list)
    }
    return [...byCategory.entries()]
      .sort(([a], [b]) => (order.get(a) ?? 999) - (order.get(b) ?? 999))
      .map(([id, list]) => ({ id, label: labels.get(id) ?? id, products: list }))
  }, [products, categories, query])

  return (
    <div className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 p-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
        <input type="search" aria-label="Szukaj w menu" placeholder="Szukaj w menu…" value={query} onChange={(event) => setQuery(event.target.value)} className={cn(inputClass, 'pl-8')} />
      </div>
      <div className="mt-2 max-h-56 overflow-y-auto overscroll-contain pr-1">
        {groups.length === 0 && <p className="p-3 text-center text-xs text-zinc-500">Brak pozycji pasujących do wyszukiwania.</p>}
        {groups.map((group) => (
          <div key={group.id} className="mb-2 last:mb-0">
            <div className="sticky top-0 flex items-center justify-between gap-2 bg-zinc-50 px-1 py-1">
              <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">{group.label}</p>
              <button type="button" onClick={() => onPickCategory({ id: group.id, label: group.label })} className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-primary hover:bg-white">
                <Plus className="size-3" aria-hidden="true" />Cała kategoria
              </button>
            </div>
            <ul className="flex flex-col gap-0.5">
              {group.products.map((product) => (
                <li key={product.id}>
                  <button type="button" onClick={() => onPick(product)} className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-zinc-900 hover:bg-white">
                    <span className="min-w-0 truncate font-semibold">{product.name}</span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-zinc-500">
                      {product.disabled && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">niedostępne</span>}
                      {product.price.toFixed(2).replace('.', ',')} zł
                      <Plus className="size-3.5 text-primary" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

export function AdventDayEditor({
  index,
  day,
  dateLabel,
  opens,
  products,
  categories,
  menuLoading,
  onChange,
  onCopyPrevious,
}: {
  index: number
  day: DayDraft
  dateLabel: string
  opens?: number
  products: StaffProduct[]
  categories: MenuCategory[]
  menuLoading: boolean
  onChange: (patch: Partial<DayDraft>) => void
  onCopyPrevious?: () => void
}) {
  const [picking, setPicking] = useState(false)
  const productIds = useMemo(() => new Set(products.map((product) => product.id)), [products])
  const id = (name: string) => `adv-${name}-${index}`
  const suggestion = suggestedTitle(day)

  function addProduct(product: StaffProduct) {
    if (!day.items.some((item) => item.product_id === product.id)) {
      onChange({ items: [...day.items, { product_id: product.id, category: null, name: product.name, quantity: 1, deal: 'free' as const, value: '' }].slice(0, 10) })
    }
    setPicking(false)
  }

  function addCategory(category: { id: string; label: string }) {
    if (!day.items.some((item) => item.category === category.id)) {
      const name = category.label.charAt(0) + category.label.slice(1).toLowerCase()
      onChange({ items: [...day.items, { product_id: null, category: category.id, name, quantity: 1, deal: 'percent' as const, value: '50' }].slice(0, 10) })
    }
    setPicking(false)
  }

  const updateItem = (itemIndex: number, patch: Partial<DayItemDraft>) =>
    onChange({ items: day.items.map((item, i) => (i === itemIndex ? { ...item, ...patch } : item)) })

  const removeItem = (itemIndex: number) => onChange({ items: day.items.filter((_, i) => i !== itemIndex) })

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1">
        {ADVENT_KINDS.map((kind) => (
          <button
            key={kind.id}
            type="button"
            aria-pressed={day.kind === kind.id}
            onClick={() => onChange({ kind: kind.id })}
            className={cn('rounded-lg px-2.5 py-1 text-xs font-bold transition-colors', day.kind === kind.id ? 'bg-primary text-primary-foreground' : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900')}
          >
            {kind.label}
          </button>
        ))}
        {onCopyPrevious && (
          <button type="button" onClick={onCopyPrevious} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-primary hover:bg-primary/10">
            <Copy className="size-3.5" aria-hidden="true" />Jak dzień wcześniej
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span id={id('color')} className="text-xs font-bold text-zinc-600">Kolor kafelka</span>
        <div role="radiogroup" aria-labelledby={id('color')} className="flex items-center gap-1.5">
          {ADVENT_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              role="radio"
              aria-checked={day.color === color.id}
              onClick={() => onChange({ color: color.id })}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border py-1 pl-1 pr-2.5 text-xs font-bold transition-colors',
                day.color === color.id ? 'border-primary bg-primary/5 text-zinc-900 ring-2 ring-primary/20' : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300',
              )}
            >
              <span className={cn('size-5 rounded-md shadow-inner', TILE_SWATCH[color.id])} aria-hidden="true" />
              {color.label}
            </button>
          ))}
        </div>
      </div>

      {day.kind === 'food' && (
        <div className="flex flex-col gap-2">
          <p className={labelClass}>Pozycje z menu</p>
          <p className="-mt-1 text-[11px] font-semibold text-zinc-500">Kod z kalendarza jest jednorazowy i obejmuje 1 sztukę. Gratis dodaje 1 sztukę do zamówienia. Za kwotę i Rabat % obniżają cenę 1 sztuki – kilka pozycji z ceną lub rabatem to warianty do wyboru (np. 2 smaki Bubble Tea: klient bierze jeden).</p>
          {day.items.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {day.items.map((item, itemIndex) => {
                const missing = !item.category && (!item.product_id || !productIds.has(item.product_id))
                return (
                  <li key={`${item.product_id ?? item.category ?? item.name}-${itemIndex}`} className={cn('flex flex-col gap-1.5 rounded-xl border px-2.5 py-1.5', missing && !menuLoading ? 'border-amber-300 bg-amber-50' : 'border-zinc-200 bg-white')}>
                  <div className="flex items-center gap-2">
                    {missing && !menuLoading ? <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-hidden="true" /> : <UtensilsCrossed className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-zinc-900">{item.category ? `Cała kategoria: ${item.name}` : item.name}</span>
                      <span className="block text-[11px] font-semibold text-zinc-500">{item.deal === 'free' ? '1 szt. gratis' : item.category ? '1 szt. z kategorii – klient wybiera' : '1 szt.'}</span>
                      {missing && !menuLoading && <span className="block text-[11px] font-semibold text-amber-700">Nie ma tego w menu – usuń i wybierz z listy</span>}
                    </span>
                    <span className="flex items-center gap-1">
                      <button type="button" aria-label={`Usuń ${item.name}`} onClick={() => removeItem(itemIndex)} className="grid size-7 place-items-center rounded-lg text-zinc-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-3.5" aria-hidden="true" /></button>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pl-6">
                    <div role="radiogroup" aria-label={`Rodzaj nagrody: ${item.name}`} className="flex rounded-lg bg-zinc-100 p-0.5">
                      {DEAL_OPTIONS.filter((option) => !item.category || option.id !== 'free').map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={item.deal === option.id}
                          onClick={() => updateItem(itemIndex, { deal: option.id, value: option.id === 'percent' ? item.value || '50' : option.id === 'price' ? item.value || '' : '' })}
                          className={cn('rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors', item.deal === option.id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800')}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                    {item.deal !== 'free' && (
                      <label className="flex items-center gap-1 text-xs font-bold text-zinc-600">
                        <span className="sr-only">{item.deal === 'price' ? 'Cena za sztukę' : 'Rabat w procentach'}</span>
                        <input
                          inputMode="decimal"
                          value={item.value}
                          placeholder={item.deal === 'price' ? 'np. 8' : 'np. 50'}
                          onChange={(event) => updateItem(itemIndex, { value: event.target.value.replace(/[^0-9.,]/g, '').slice(0, 6) })}
                          className={cn(inputClass, 'h-7 w-16 px-2 py-0 text-sm')}
                        />
                        {item.deal === 'price' ? 'zł / szt.' : '% taniej'}
                      </label>
                    )}
                  </div>
                  </li>
                )
              })}
            </ul>
          )}
          {picking || day.items.length === 0 ? (
            menuLoading ? <p className="text-xs text-zinc-500">Wczytywanie menu…</p> : <MenuPicker products={products} categories={categories} onPick={addProduct} onPickCategory={addCategory} />
          ) : (
            day.items.length < 10 && (
              <button type="button" onClick={() => setPicking(true)} className="inline-flex items-center gap-1.5 self-start rounded-lg border border-dashed border-primary/50 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/5">
                <Plus className="size-3.5" aria-hidden="true" />Dodaj pozycję z menu
              </button>
            )
          )}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <div className={day.kind === 'none' ? 'sm:col-span-2' : undefined}>
          <label htmlFor={id('title')} className={labelClass}>Nazwa nagrody (widzi klient)</label>
          <input id={id('title')} value={day.title} maxLength={80} placeholder={suggestion || 'np. Wesołych Świąt!'} onChange={(event) => onChange({ title: event.target.value })} className={inputClass} />
          {suggestion && day.title.trim() !== suggestion && (
            <button type="button" onClick={() => onChange({ title: suggestion })} className="mt-1 text-left text-[11px] font-bold text-primary hover:underline">
              Użyj: „{suggestion}”
            </button>
          )}
        </div>
        {day.kind === 'stars' && (
          <div>
            <label htmlFor={id('stars')} className={labelClass}>Ile Stars</label>
            <input id={id('stars')} inputMode="numeric" value={day.stars} onChange={(event) => onChange({ stars: digits(event.target.value) })} className={inputClass} />
          </div>
        )}
        {day.kind === 'discount' && (
          <div>
            <label htmlFor={id('discount')} className={labelClass}>Rabat</label>
            <div className="flex gap-1.5">
              <input id={id('discount')} inputMode="decimal" value={day.discount_value} onChange={(event) => onChange({ discount_value: event.target.value.replace(/[^0-9.,]/g, '') })} className={inputClass} />
              <select aria-label="Rodzaj rabatu" value={day.discount_type} onChange={(event) => onChange({ discount_type: event.target.value as DayDraft['discount_type'] })} className={cn(inputClass, 'w-20 shrink-0')}>
                <option value="percent">%</option>
                <option value="amount">zł</option>
              </select>
            </div>
          </div>
        )}
        <div className="sm:col-span-2">
          <label htmlFor={id('desc')} className={labelClass}>Opis (opcjonalnie)</label>
          <input id={id('desc')} value={day.description} maxLength={200} placeholder={day.kind === 'stars' ? 'Stars trafiły od razu na Twoje konto.' : day.kind === 'none' ? 'Życzenia od zespołu' : 'Pokaż kod przy ladzie albo wpisz go w zamówieniu.'} onChange={(event) => onChange({ description: event.target.value })} className={inputClass} />
        </div>
      </div>

      <p className="text-[11px] font-semibold text-zinc-500">
        Dzień {index + 1} · {dateLabel}
        {opens ? ` · otwarte ${opens} razy` : ''}
      </p>
    </div>
  )
}
