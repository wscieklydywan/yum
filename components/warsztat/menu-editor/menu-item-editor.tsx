'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, GalleryHorizontal, ImagePlus, LoaderCircle, Pencil, Pin, Plus, Settings2, Sparkles, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { mutate as globalMutate } from 'swr'
import { HOME_SLIDES_PUBLIC_KEY } from '@/lib/home-slides'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DEFAULT_SEASONAL_LABEL, type MenuCategory } from '@/lib/menu'

const seasonalSuggestions = ['Halloween', 'Jesień', 'Zima', 'Święta', 'Lato', 'Tylko teraz']
import { parseVat, VAT_LETTERS, vatLabel } from '@/lib/vat'
import { AllergenIngredientEditor } from './allergen-ingredient-editor'
import { MenuImageCropper } from './menu-image-cropper'
import { MenuProductPreview } from './menu-product-preview'
import { MenuVatPrinterNotice } from './menu-vat-printer-notice'
import { addButtonClass, cleanDecimal, dangerIconButtonClass, iconButtonClass, inputClass, labelClass } from './form-styles'
import { badgeOptions, draftToPayload, groupSummary, newModifier, stationLabels, toDraft, type DraftModifier, type DraftVariant, type MenuDraft, type MenuItem, type MenuStation, type MenuStructure } from './menu-types'
import { sendJson } from './use-menu-structure'

function AddToSliderButton({ productId }: { productId: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  async function add() {
    setState('busy')
    const response = await fetch('/api/workshop/home-slides/products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product_id: productId }) })
    const body = await response.json().catch(() => ({}))
    if (response.ok || response.status === 409) {
      setState('done')
      void globalMutate('/api/workshop/home-slides')
      void globalMutate(HOME_SLIDES_PUBLIC_KEY)
      toast.success(response.ok ? 'Dodano danie na slider strony głównej. Treść zmienisz w Marketing → Slider.' : body.error)
    } else {
      setState('idle')
      toast.error(body.error ?? 'Nie udało się dodać na slider.')
    }
  }
  return <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50 px-3 py-2.5">
    <span className="text-[11px] text-amber-900"><span className="block text-sm font-semibold">Pokaż na sliderze strony głównej</span>Duży slajd z przyciskiem „Zamów teraz”. Zniknie sam razem z daniem.</span>
    <Button type="button" size="sm" variant="outline" disabled={state !== 'idle'} onClick={() => void add()}>
      {state === 'busy' ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <GalleryHorizontal className="size-3.5" aria-hidden="true" />}
      {state === 'done' ? 'Na sliderze' : 'Dodaj na slider'}
    </Button>
  </div>
}

function Step({ number, title, hint, children }: { number: number; title: string; hint?: string; children: React.ReactNode }) {
  return <fieldset className="min-w-0 rounded-2xl border border-[#ece6df] bg-white p-3.5 sm:p-4">
    <legend className="sr-only">{title}</legend>
    <div className="mb-3 flex items-start gap-2.5">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-extrabold text-primary-foreground" aria-hidden="true">{number}</span>
      <div><p className="text-sm font-bold leading-6 text-[#262220]">{title}</p>{hint && <p className="text-[11px] text-[#8b827a]">{hint}</p>}</div>
    </div>
    {children}
  </fieldset>
}

function PriceInput({ label, value, onChange, prefix }: { label: string; value: string; onChange: (value: string) => void; prefix?: string }) {
  return <div className="relative w-28 shrink-0">
    {prefix && <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#8b827a]">{prefix}</span>}
    <input aria-label={label} inputMode="decimal" className={`${inputClass} ${prefix ? 'pl-6' : ''} pr-7`} placeholder="0" value={value} onChange={(event) => onChange(cleanDecimal(event.target.value))} />
    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#8b827a]">zł</span>
  </div>
}

function move<T>(items: T[], index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= items.length) return items
  const copy = [...items]
  ;[copy[index], copy[target]] = [copy[target], copy[index]]
  return copy
}

function VariantList({ items, onChange }: { items: DraftVariant[]; onChange: (items: DraftVariant[]) => void }) {
  return <div>
    {items.length > 0 && <ul className="flex flex-col gap-2">
      {items.map((item, index) => <li key={item.id ?? `new-${index}`} className="flex items-center gap-1.5">
        <input aria-label={`Wariant ${index + 1} – nazwa`} className={inputClass} placeholder="np. Double" value={item.name} maxLength={40} onChange={(event) => onChange(items.map((current, i) => i === index ? { ...current, name: event.target.value } : current))} />
        <PriceInput label={`Wariant ${index + 1} – cena`} value={item.price} onChange={(price) => onChange(items.map((current, i) => i === index ? { ...current, price } : current))} />
        <button type="button" aria-label="Przesuń wyżej" disabled={index === 0} onClick={() => onChange(move(items, index, -1))} className={`${iconButtonClass} hidden sm:flex`}><ArrowUp className="size-4" /></button>
        <button type="button" aria-label="Usuń wariant" onClick={() => onChange(items.filter((_, i) => i !== index))} className={dangerIconButtonClass}><X className="size-4" /></button>
      </li>)}
    </ul>}
    <button type="button" onClick={() => onChange([...items, { name: '', price: '' }])} className={addButtonClass}><Plus className="size-3.5" aria-hidden="true" />Dodaj rozmiar</button>
  </div>
}

function ModifierList({ items, structure, onChange, onManageGroups }: { items: DraftModifier[]; structure: MenuStructure; onChange: (items: DraftModifier[]) => void; onManageGroups: () => void }) {
  const available = structure.groups.filter((group) => !items.some((item) => item.group_id === group.id))
  const patch = (index: number, value: Partial<DraftModifier>) => onChange(items.map((current, i) => i === index ? { ...current, ...value } : current))

  return <div>
    {items.length === 0 && <p className="rounded-xl border border-dashed border-[#e0d8cf] bg-[#faf8f5] px-3 py-3 text-center text-xs text-[#8b827a]">Danie bez dodatków – klient od razu dodaje je do koszyka.</p>}
    {items.length > 0 && <ul className="flex flex-col gap-2">
      {items.map((item, index) => {
        const group = structure.groups.find((entry) => entry.id === item.group_id)
        const options = group?.options.filter((option) => option.active) ?? []
        const override = item.price_override.trim() ? Number(item.price_override) : null
        const single = group?.selection_mode === 'single'
        const rule = item.required
          ? single ? 'Klient musi wybrać 1' : `Klient musi wybrać min. ${Math.max(1, Number(item.min) || 1)}`
          : single ? 'Klient może wybrać 1 albo nic' : 'Klient może wybrać dowolnie albo nic'
        return <li key={item.group_id} className={`rounded-xl border bg-white p-3 ${item.required ? 'border-primary/40' : 'border-[#ece6df]'}`}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-[#262220]">
                <span className="truncate">{group?.name ?? item.group_id}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.required ? 'bg-primary text-primary-foreground' : 'bg-[#eae5de] text-[#5f5852]'}`}>{item.required ? 'Obowiązkowe' : 'Opcjonalne'}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#8b827a]">{group ? rule : 'Grupa nie istnieje'}{group && !group.active ? ' · grupa ukryta' : ''}</p>
            </div>
            <button type="button" aria-label="Przesuń wyżej" disabled={index === 0} onClick={() => onChange(move(items, index, -1))} className={iconButtonClass}><ArrowUp className="size-4" /></button>
            <button type="button" aria-label="Przesuń niżej" disabled={index === items.length - 1} onClick={() => onChange(move(items, index, 1))} className={iconButtonClass}><ArrowDown className="size-4" /></button>
            <button type="button" aria-label={`Odepnij ${group?.name ?? 'grupę'}`} onClick={() => onChange(items.filter((_, i) => i !== index))} className={dangerIconButtonClass}><X className="size-4" /></button>
          </div>
          {options.length > 0 && <ul aria-label={`Opcje w grupie ${group?.name ?? ''}`} className="mt-2 flex flex-wrap gap-1.5">
            {options.map((option) => {
              const price = override ?? option.price_delta
              return <li key={option.id} className="inline-flex h-7 items-center gap-1 rounded-full border border-[#e5ded6] bg-[#faf8f5] px-2.5 text-[11px] font-semibold text-[#4d4741]">
                <span aria-hidden="true" className={`size-2.5 border border-[#bdb4aa] ${single ? 'rounded-full' : 'rounded-[3px]'}`} />
                {option.name}<span className="text-[#8b827a]">{price > 0 ? `+${price.toFixed(2).replace('.', ',')} zł` : 'gratis'}</span>
              </li>
            })}
          </ul>}
          <div role="group" aria-label="Czy klient musi wybrać" className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg bg-[#eae5de] p-1">
            {[true, false].map((required) => <button key={String(required)} type="button" aria-pressed={item.required === required} onClick={() => patch(index, { required })} className={`h-8 rounded-md text-xs font-bold transition-colors ${item.required === required ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961]'}`}>{required ? 'Obowiązkowe' : 'Opcjonalne'}</button>)}
          </div>
          <details className="group mt-2">
            <summary className="cursor-pointer list-none text-[11px] font-semibold text-[#8b827a] hover:text-[#4d4741] [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">+ Więcej ustawień (ile sztuk, cena)</span><span className="hidden group-open:inline">− Mniej ustawień</span>
            </summary>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <div><label htmlFor={`min-${item.group_id}`} className={labelClass}>Wybierz co najmniej</label><input id={`min-${item.group_id}`} inputMode="numeric" disabled={!item.required} className={inputClass} value={item.required ? item.min : '0'} onChange={(event) => patch(index, { min: event.target.value.replace(/\D/g, '') })} /></div>
              <div><label htmlFor={`max-${item.group_id}`} className={labelClass}>Najwyżej</label><input id={`max-${item.group_id}`} inputMode="numeric" disabled={group?.selection_mode === 'single'} className={inputClass} placeholder={group?.selection_mode === 'single' ? '1' : group?.max_selections ? String(group.max_selections) : 'bez limitu'} value={group?.selection_mode === 'single' ? '1' : item.max} onChange={(event) => patch(index, { max: event.target.value.replace(/\D/g, '') })} /></div>
              <div><label htmlFor={`override-${item.group_id}`} className={labelClass}>Inna cena (zł)</label><input id={`override-${item.group_id}`} inputMode="decimal" className={inputClass} placeholder="jak w grupie" value={item.price_override} onChange={(event) => patch(index, { price_override: cleanDecimal(event.target.value) })} /></div>
            </div>
            <p className="mt-1.5 text-[10px] text-[#a39b92]">{'„Inna cena” zmienia cenę każdej opcji z tej grupy tylko w tym daniu. Puste = cena z grupy.'}</p>
          </details>
        </li>
      })}
    </ul>}
    {available.length > 0 && <div className="mt-3">
      <p className="mb-1.5 text-[11px] font-semibold text-[#8b827a]">Kliknij, żeby dodać do dania:</p>
      <div className="flex flex-wrap gap-1.5">
        {available.map((group) => <button key={group.id} type="button" title={groupSummary(group)} onClick={() => onChange([...items, newModifier(group)])} className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-[#cfc6bb] bg-white px-3 text-xs font-semibold text-[#4d4741] transition-colors hover:border-primary hover:text-primary">
          <Plus className="size-3.5" aria-hidden="true" />{group.name}
        </button>)}
      </div>
    </div>}
    <button type="button" onClick={onManageGroups} className={addButtonClass}><Settings2 className="size-3.5" aria-hidden="true" />Utwórz lub zmień listę dodatków</button>
  </div>
}

export function MenuItemEditor({ open, item, categories, structure, structureLoaded, onOpenChange, onSaved, onManageGroups }: {
  open: boolean
  item: MenuItem | null
  categories: MenuCategory[]
  structure: MenuStructure
  structureLoaded: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => Promise<unknown>
  onManageGroups: () => void
}) {
  const [draft, setDraft] = useState<MenuDraft>(() => toDraft(item, categories[0]?.id ?? '', structure))
  const [tab, setTab] = useState<'form' | 'preview'>('form')
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const initialized = useRef(false)

  useEffect(() => {
    if (!open) {
      initialized.current = false
      return
    }
    if (initialized.current || !structureLoaded) return
    initialized.current = true
    setDraft(toDraft(item, categories[0]?.id ?? '', structure))
    setTab('form')
    setCropSrc(null)
    setConfirmDelete(false)
  }, [open, item, categories, structure, structureLoaded])

  useEffect(() => () => { if (cropSrc) URL.revokeObjectURL(cropSrc) }, [cropSrc])

  const update = <K extends keyof MenuDraft>(key: K, value: MenuDraft[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const categoryLabel = categories.find((category) => category.id === draft.category_id)?.label ?? draft.category_id
  const hasVariants = draft.variants.length > 0

  function pickFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return void toast.error('Wybierz plik graficzny.')
    if (file.size > 25 * 1024 * 1024) return void toast.error('Zdjęcie jest za duże (maks. 25 MB).')
    setCropSrc(URL.createObjectURL(file))
  }

  async function uploadCropped(blob: Blob) {
    const form = new FormData()
    form.append('file', blob, 'menu.webp')
    const response = await fetch('/api/workshop/menu/image', { method: 'POST', body: form })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error ?? 'Nie udało się wgrać zdjęcia.')
    update('image', result.url)
    setCropSrc(null)
    toast.success(`Zdjęcie wgrane (${Math.round(blob.size / 1024)} KB, WebP)`)
  }

  async function run(action: () => Promise<unknown>, success: string) {
    setSaving(true)
    try {
      await action()
      await onSaved()
      toast.success(success)
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Operacja nie powiodła się.')
    } finally {
      setSaving(false)
    }
  }

  function save(event: React.FormEvent) {
    event.preventDefault()
    if (draft.variants.some((variant) => variant.name.trim() && !variant.price.trim())) return void toast.error('Uzupełnij cenę ka��dego wariantu.')
    void run(() => sendJson('/api/workshop/menu', draft.id ? 'PATCH' : 'POST', draftToPayload(draft)), draft.id ? 'Zapisano zmiany' : 'Dodano pozycję do menu')
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-2xl flex-col sm:max-w-2xl md:max-w-3xl lg:max-w-6xl gap-0 overflow-hidden rounded-3xl border-[#e8e1d9] bg-[#f6f3ef] p-0">
      <DialogHeader className="border-b border-[#e8e1d9] bg-white px-4 py-3.5 text-left sm:px-5">
        <DialogTitle className="text-base font-extrabold">{draft.id ? 'Edytuj pozycję' : 'Nowa pozycja menu'}</DialogTitle>
        <DialogDescription className="text-xs">Wymagane są tylko nazwa, kategoria, cena i VAT – resztę możesz pominąć. <span className="hidden lg:inline">Po prawej widzisz na żywo, jak danie zobaczy klient.</span><span className="lg:hidden">Przycisk „Podgląd” pokaże, jak danie zobaczy klient.</span></DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-1">
      <form id="menu-item-form" onSubmit={save} className="min-w-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">
        {!structureLoaded ? <p className="flex items-center gap-2 p-4 text-sm text-[#817970]"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Wczytywanie danych pozycji…</p>
          : tab === 'preview' ? <div className="lg:hidden"><MenuProductPreview draft={draft} groups={structure.groups} categoryLabel={categoryLabel} /></div> : null}
        {structureLoaded && <div className={`flex flex-col gap-3 ${tab === 'preview' ? 'hidden lg:flex' : ''}`}>
          <Step number={1} title="Nazwa, kategoria i cena" hint="To, co klient zobaczy w menu.">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label htmlFor="menu-name" className={labelClass}>Nazwa</label><input id="menu-name" required maxLength={40} className={inputClass} placeholder="np. Burger Classic" value={draft.name} onChange={(event) => update('name', event.target.value)} /></div>
              <div><label htmlFor="menu-category" className={labelClass}>Kategoria</label><select id="menu-category" required className={inputClass} value={draft.category_id} onChange={(event) => update('category_id', event.target.value)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></div>
              <div><label htmlFor="menu-price" className={labelClass}>Cena (zł)</label><input id="menu-price" required={!hasVariants} disabled={hasVariants} inputMode="decimal" className={inputClass} placeholder="29.90" value={hasVariants ? draft.variants[0]?.price ?? '' : draft.price} onChange={(event) => update('price', cleanDecimal(event.target.value))} />{hasVariants && <p className="mt-1 text-[10px] text-[#a39b92]">Danie ma rozmiary – ceny ustawiasz niżej</p>}</div>
              <div className="sm:col-span-2"><label htmlFor="menu-description" className={labelClass}>Opis</label><textarea id="menu-description" rows={3} maxLength={400} className={`${inputClass} h-auto resize-none py-2.5`} placeholder="Składniki, gramatura, alergeny…" value={draft.description} onChange={(event) => update('description', event.target.value)} /><p className="mt-1 text-right text-[10px] text-[#a39b92]">{draft.description.length}/400</p></div>
            </div>
          </Step>

          <Step number={2} title="Zdjęcie (opcjonalnie)" hint="Wybierz zdjęcie z urządzenia i dopasuj kadr. Resztą zajmie się system.">
            {cropSrc ? <MenuImageCropper src={cropSrc} onCancel={() => setCropSrc(null)} onConfirm={uploadCropped} /> : <div className="flex items-center gap-3">
              <div className="relative aspect-[4/3] w-32 shrink-0 overflow-hidden rounded-xl bg-[#f1ece6] sm:w-40">
                {draft.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={draft.image} alt="Zdjęcie pozycji" className="size-full object-cover" /> : <div className="flex size-full items-center justify-center text-[#b3aba2]"><ImagePlus className="size-6" aria-hidden="true" /></div>}
              </div>
              <div className="flex flex-col gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()}><ImagePlus className="size-3.5" aria-hidden="true" />{draft.image ? 'Zmień zdjęcie' : 'Wybierz zdjęcie'}</Button>
                {draft.image && <Button type="button" size="sm" variant="ghost" className="text-[#8b827a]" onClick={() => update('image', '')}>Usuń zdjęcie</Button>}
              </div>
              <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={pickFile} />
            </div>}
          </Step>

          <Step number={3} title="Rozmiary (opcjonalnie)" hint="Tylko jeśli danie ma kilka rozmiarów, np. Single / Double albo 6 szt. / 12 szt. Wpisz pełną cenę każdego rozmiaru.">
            <VariantList items={draft.variants} onChange={(items) => update('variants', items)} />
          </Step>

          <Step number={4} title="Co klient może dobrać (opcjonalnie)" hint="Np. sos albo dodatki. „Obowiązkowe” – klient nie doda dania do koszyka bez wyboru. „Opcjonalne” – może pominąć. Składniki, które klient może usunąć (np. „bez cebuli”), ustawiasz w kroku 5.">
            <ModifierList items={draft.modifiers} structure={structure} onChange={(items) => update('modifiers', items)} onManageGroups={onManageGroups} />
          </Step>

          <Step number={5} title="Skład i alergeny" hint="Zgodnie z przepisami UE klient musi wiedzieć, czy danie zawiera któryś z 14 głównych alergenów.">
            <AllergenIngredientEditor
              allergens={draft.allergens}
              ingredients={draft.ingredients}
              onAllergensChange={(next) => update('allergens', next)}
              onIngredientsChange={(next) => update('ingredients', next)}
            />
          </Step>

          <Step number={6} title="Sezonowe / limitowane (opcjonalnie)" hint="Np. menu na Halloween, jesień albo święta. Danie dostanie własny emblemat i może samo zniknąć po wybranej dacie.">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#faf8f5] px-3 py-2.5">
              <span className="flex items-center gap-2"><Sparkles className="size-4 shrink-0 text-amber-500" aria-hidden="true" /><span><span className="block text-sm font-semibold text-[#262220]">To danie sezonowe</span><span className="block text-[11px] text-[#8b827a]">Wyróżni się na stronie i w Yummy Club.</span></span></span>
              <input type="checkbox" checked={draft.seasonal} onChange={(event) => update('seasonal', event.target.checked)} className="size-5 accent-primary" />
            </label>
            {draft.seasonal && <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="menu-seasonal-label" className={labelClass}>Emblemat</label>
                <input id="menu-seasonal-label" maxLength={30} className={inputClass} placeholder={`np. Halloween (puste = „${DEFAULT_SEASONAL_LABEL}”)`} value={draft.seasonal_label} onChange={(event) => update('seasonal_label', event.target.value)} />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {seasonalSuggestions.map((label) => <button key={label} type="button" onClick={() => update('seasonal_label', label)} className="h-6 rounded-full border border-[#e5ded6] bg-white px-2 text-[10px] font-semibold text-[#5f5953] hover:border-amber-400 hover:text-amber-700">{label}</button>)}
                </div>
              </div>
              <div>
                <label htmlFor="menu-available-until" className={labelClass}>Dostępne do (opcjonalnie)</label>
                <div className="flex gap-1.5">
                  <input id="menu-available-until" type="datetime-local" className={inputClass} value={draft.available_until} onChange={(event) => update('available_until', event.target.value)} />
                  {draft.available_until && <button type="button" aria-label="Usuń datę końca" onClick={() => update('available_until', '')} className={dangerIconButtonClass}><X className="size-4" /></button>}
                </div>
                <p className="mt-1 text-[10px] text-[#a39b92]">{draft.available_until ? 'Po tej dacie danie automatycznie zniknie z menu i nie da się go zamówić.' : 'Bez daty – danie zostaje, dopóki ktoś go nie wyłączy.'}</p>
              </div>
            </div>}
            {draft.seasonal && draft.id && item?.seasonal && <AddToSliderButton productId={draft.id} />}
          </Step>

          <Step number={7} title="Pozostałe ustawienia">
            <label className="mb-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#faf8f5] px-3 py-2.5">
              <span className="flex items-center gap-2"><Pin className="size-4 shrink-0 text-primary" aria-hidden="true" /><span><span className="block text-sm font-semibold text-[#262220]">Przypnij na początku menu</span><span className="block text-[11px] text-[#8b827a]">Danie pokaże się jako pierwsze na stronie – przed resztą pozycji.</span></span></span>
              <input type="checkbox" checked={draft.pinned} onChange={(event) => update('pinned', event.target.checked)} className="size-5 accent-primary" />
            </label>
            <p className={labelClass}>Naklejka na karcie (opcjonalnie)</p>
            <div className="flex flex-wrap gap-1.5">
              {[null, ...badgeOptions].map((badge) => <button key={badge ?? 'none'} type="button" aria-pressed={draft.badge === badge} onClick={() => update('badge', badge)} className={`h-8 rounded-full border px-3 text-xs font-semibold transition-colors ${draft.badge === badge ? 'border-primary bg-primary text-primary-foreground' : 'border-[#e5ded6] bg-white text-[#5f5953] hover:border-[#cfc6bb]'}`}>{badge ?? 'Brak'}</button>)}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div><label htmlFor="menu-station" className={labelClass}>Kto przygotowuje</label><select id="menu-station" className={inputClass} value={draft.station} onChange={(event) => update('station', event.target.value as MenuStation)}>{(Object.keys(stationLabels) as MenuStation[]).map((station) => <option key={station} value={station}>{stationLabels[station]}</option>)}</select></div>
              <div><label htmlFor="menu-vat" className={labelClass}>Stawka VAT</label><select id="menu-vat" required className={inputClass} value={draft.vat} onChange={(event) => update('vat', parseVat(event.target.value) ?? '')}><option value="" disabled>Wybierz stawkę</option>{VAT_LETTERS.map((vat) => <option key={vat} value={vat}>{vatLabel(vat)}</option>)}</select></div>
            </div>
            <MenuVatPrinterNotice name={draft.name} vat={draft.vat} savedVat={parseVat(item?.vat)} />
            {!draft.vat && <p role="status" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{draft.id ? 'Ta pozycja nie ma jeszcze zweryfikowanej stawki VAT — paragon zostanie zablokowany, dopóki jej nie ustawisz.' : 'Wybierz stawkę VAT — trafi do każdego zamówienia i na paragon.'}</p>}
            <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#faf8f5] px-3 py-2.5">
              <span><span className="block text-sm font-semibold text-[#262220]">Widoczne dla klientów</span><span className="block text-[11px] text-[#8b827a]">Odznacz, jeśli danie chwilowo jest niedostępne.</span></span>
              <input type="checkbox" checked={draft.available} onChange={(event) => update('available', event.target.checked)} className="size-5 accent-primary" />
            </label>
          </Step>
        </div>}
      </form>
      {structureLoaded && <aside aria-label="Podgląd na żywo" className="hidden w-[380px] shrink-0 overflow-y-auto border-l border-[#e8e1d9] bg-[#efeae4] px-4 py-4 lg:block">
        <p className="mb-3 text-center text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#5f5852]">Tak zobaczy to klient</p>
        <MenuProductPreview draft={draft} groups={structure.groups} categoryLabel={categoryLabel} />
      </aside>}
      </div>

      <div className="flex items-center gap-2 border-t border-[#e8e1d9] bg-white px-3 py-3 sm:px-5">
        {draft.id && (confirmDelete
          ? <Button type="button" size="sm" variant="destructive" disabled={saving} onClick={() => void run(() => sendJson('/api/workshop/menu', 'DELETE', { id: draft.id }), 'Usunięto pozycję')}>Potwierdź usunięcie</Button>
          : <Button type="button" size="icon" variant="ghost" aria-label="Usuń pozycję" className="text-[#8b827a] hover:text-red-600" onClick={() => setConfirmDelete(true)}><Trash2 className="size-4" /></Button>)}
        <span className="ml-auto" />
        <Button type="button" size="sm" variant="outline" className="lg:hidden" onClick={() => setTab(tab === 'form' ? 'preview' : 'form')}>{tab === 'form' ? <><Eye className="size-3.5" aria-hidden="true" />Podgląd</> : <><Pencil className="size-3.5" aria-hidden="true" />Wróć do edycji</>}</Button>
        <Button type="submit" form="menu-item-form" size="sm" disabled={saving || Boolean(cropSrc) || !structureLoaded}>{saving && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}Zapisz</Button>
      </div>
    </DialogContent>
  </Dialog>
}
