'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Eye,
  GalleryHorizontal,
  ImagePlus,
  Leaf,
  LoaderCircle,
  Pencil,
  Pin,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { mutate as globalMutate } from 'swr'
import { HOME_SLIDES_PUBLIC_KEY } from '@/lib/home-slides'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { MENU_DESCRIPTION_MAX, MENU_INGREDIENTS_MAX, parseIngredientsInput } from '@/lib/allergens'
import { DEFAULT_SEASONAL_LABEL, formatPrice, type MenuCategory } from '@/lib/menu'
import { isVegeBadge } from '@/lib/menu-summary'
import { parseVat, VAT_LETTERS, VAT_RATES, vatLabel } from '@/lib/vat'
import { cn } from '@/lib/utils'
import { AllergenIngredientEditor } from './allergen-ingredient-editor'
import { MenuImageCropper } from './menu-image-cropper'
import { MenuProductPreview, type PreviewMode } from './menu-product-preview'
import { MenuVatPrinterNotice } from './menu-vat-printer-notice'
import { addButtonClass, cleanDecimal, dangerIconButtonClass, iconButtonClass, inputClass, labelClass } from './form-styles'
import {
  badgeOptions,
  draftToPayload,
  groupSummary,
  newModifier,
  stationLabels,
  toDraft,
  type DraftModifier,
  type MenuDraft,
  type MenuItem,
  type MenuStation,
  type MenuStructure,
  type SelectionMode,
} from './menu-types'
import { MENU_STRUCTURE_KEY, sendJson } from './use-menu-structure'

type WizardStep = 1 | 2 | 3

const seasonalSuggestions = ['Halloween', 'Jesień', 'Zima', 'Święta', 'Lato', 'Tylko teraz']

const variantPresets: { label: string; names: [string, string] }[] = [
  { label: 'Single / Double', names: ['Single', 'Double'] },
  { label: 'Mały / Duży', names: ['Mały', 'Duży'] },
  { label: '6 szt. / 12 szt.', names: ['6 szt.', '12 szt.'] },
]

type QuickGroupBehavior = 'multi_optional' | 'single_optional' | 'single_required'

const behaviorChoices: { id: QuickGroupBehavior; title: string; hint: string; mode: SelectionMode; required: boolean }[] = [
  { id: 'multi_optional', title: 'Może dobrać kilka', hint: 'np. dodatki do burgera', mode: 'multiple', required: false },
  { id: 'single_optional', title: 'Wybiera jedną', hint: 'np. zestaw z napojem', mode: 'single', required: false },
  { id: 'single_required', title: 'MUSI wybrać jedną', hint: 'np. sos do boxa', mode: 'single', required: true },
]

function move<T>(items: T[], index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= items.length) return items
  const copy = [...items]
  ;[copy[index], copy[target]] = [copy[target], copy[index]]
  return copy
}

function SectionBox({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#ece6df] bg-white p-3.5 sm:p-4">
      <div className="mb-3">
        <h3 className="text-sm font-bold text-[#262220]">{title}</h3>
        {hint && <p className="mt-0.5 text-[11px] leading-relaxed text-[#8b827a]">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function AddToSliderButton({ productId }: { productId: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  async function add() {
    setState('busy')
    const response = await fetch('/api/workshop/home-slides/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: productId }),
    })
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
  return (
    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50 px-3 py-2">
      <span className="text-[11px] text-amber-900">
        <span className="block text-xs font-bold">Pokaż na sliderze strony głównej</span>
        Duży baner z przyciskiem „Zamów teraz”.
      </span>
      <Button type="button" size="sm" variant="outline" disabled={state !== 'idle'} onClick={() => void add()}>
        {state === 'busy' ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <GalleryHorizontal className="size-3.5" aria-hidden="true" />}
        {state === 'done' ? 'Na sliderze' : 'Dodaj na slider'}
      </Button>
    </div>
  )
}

function QuickGroupCreator({
  defaultStation,
  onCreated,
  onCancel,
}: {
  defaultStation: MenuStation
  onCreated: (groupId: string, required: boolean) => Promise<void>
  onCancel: () => void
}) {
  const [behavior, setBehavior] = useState<QuickGroupBehavior>('multi_optional')
  const [name, setName] = useState('')
  const [options, setOptions] = useState<{ name: string; price: string }[]>([
    { name: '', price: '' },
    { name: '', price: '' },
  ])
  const [saving, setSaving] = useState(false)

  const selectedBehavior = behaviorChoices.find((b) => b.id === behavior) ?? behaviorChoices[0]

  async function handleCreate() {
    const trimmedName = name.trim()
    const cleanOptions = options
      .map((entry) => ({ name: entry.name.trim(), price_delta: Number(entry.price) || 0, active: true, stations: null }))
      .filter((entry) => entry.name.length > 0)

    if (!trimmedName) return void toast.error('Wpisz nazwę listy (np. Sosy).')
    if (cleanOptions.length === 0) return void toast.error('Dodaj przynajmniej jedną opcję do wyboru.')

    setSaving(true)
    try {
      const result = (await sendJson('/api/workshop/menu/groups', 'POST', {
        name: trimmedName,
        selection_mode: selectedBehavior.mode,
        min_selections: selectedBehavior.required ? 1 : 0,
        max_selections: selectedBehavior.mode === 'single' ? 1 : null,
        station: defaultStation,
        active: true,
        options: cleanOptions,
      })) as { id: string }
      await onCreated(result.id, selectedBehavior.required)
      toast.success(`Utworzono „${trimmedName}” i przypięto do dania`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Nie udało się utworzyć listy.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border border-primary/40 bg-[#faf8f5] p-3">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <p className="text-xs font-extrabold text-[#262220]">Nowa lista dodatków (zapisze się też na przyszłość)</p>
        <button type="button" onClick={onCancel} className={iconButtonClass} aria-label="Anuluj">
          <X className="size-4" />
        </button>
      </div>

      <div className="space-y-2.5">
        <div className="grid gap-1.5 sm:grid-cols-3">
          {behaviorChoices.map((choice) => {
            const active = choice.id === behavior
            return (
              <button
                key={choice.id}
                type="button"
                onClick={() => setBehavior(choice.id)}
                className={cn(
                  'rounded-lg border px-2.5 py-2 text-left transition-colors',
                  active ? 'border-primary bg-white ring-1 ring-primary/30' : 'border-[#e5ded6] bg-white hover:border-[#cfc6bb]',
                )}
              >
                <span className={cn('block text-[11px] font-bold', active ? 'text-primary' : 'text-[#262220]')}>{choice.title}</span>
                <span className="block text-[10px] text-[#756c63]">{choice.hint}</span>
              </button>
            )
          })}
        </div>

        <input
          aria-label="Nazwa grupy dodatków"
          maxLength={60}
          className={inputClass}
          placeholder="Nagłówek grupy, np. Sosy do boxa"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />

        <div className="space-y-1.5">
          {options.map((option, index) => (
            <div key={index} className="flex items-center gap-1.5">
              <input
                aria-label={`Opcja ${index + 1}`}
                maxLength={40}
                className={inputClass}
                placeholder={index === 0 ? 'np. Czosnkowy' : index === 1 ? 'np. Ostry' : 'Kolejna opcja…'}
                value={option.name}
                onChange={(event) =>
                  setOptions((prev) => prev.map((entry, i) => (i === index ? { ...entry, name: event.target.value } : entry)))
                }
              />
              <div className="relative w-24 shrink-0">
                <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#8b827a]">+</span>
                <input
                  aria-label={`Dopłata ${index + 1}`}
                  inputMode="decimal"
                  className={`${inputClass} pl-5 pr-6`}
                  placeholder="0"
                  value={option.price}
                  onChange={(event) =>
                    setOptions((prev) => prev.map((entry, i) => (i === index ? { ...entry, price: cleanDecimal(event.target.value) } : entry)))
                  }
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#8b827a]">zł</span>
              </div>
              {options.length > 1 && (
                <button
                  type="button"
                  aria-label="Usuń opcję"
                  onClick={() => setOptions((prev) => prev.filter((_, i) => i !== index))}
                  className={dangerIconButtonClass}
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setOptions((prev) => [...prev, { name: '', price: '' }])}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-[#cfc6bb] bg-white px-3 text-xs font-semibold text-[#4d4741] hover:border-primary hover:text-primary"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Kolejna opcja
          </button>
          <Button type="button" size="sm" disabled={saving} onClick={() => void handleCreate()}>
            {saving && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
            Zapisz i dodaj
          </Button>
        </div>
      </div>
    </div>
  )
}

export function MenuItemEditor({
  open,
  item,
  categories,
  structure,
  structureLoaded,
  onOpenChange,
  onSaved,
  onManageGroups,
}: {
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
  const [ingredientsText, setIngredientsText] = useState(() => (item?.ingredients ?? []).join(', '))
  const [step, setStep] = useState<WizardStep>(1)
  const [previewMode, setPreviewMode] = useState<PreviewMode>('modal')
  const [mobileView, setMobileView] = useState<'form' | 'preview'>('form')
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showExtras, setShowExtras] = useState(false)
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLFormElement>(null)
  const initialized = useRef(false)

  useEffect(() => {
    if (!open) {
      initialized.current = false
      return
    }
    if (initialized.current || !structureLoaded) return
    initialized.current = true
    const nextDraft = toDraft(item, categories[0]?.id ?? '', structure)
    setDraft(nextDraft)
    setIngredientsText(nextDraft.ingredients.join(', '))
    setStep(1)
    setPreviewMode('modal')
    setMobileView('form')
    setCropSrc(null)
    setConfirmDelete(false)
    setShowExtras(Boolean(nextDraft.badge || nextDraft.seasonal || nextDraft.pinned))
    setCreateGroupOpen(false)
  }, [open, item, categories, structure, structureLoaded])

  useEffect(() => () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc)
  }, [cropSrc])

  const update = <K extends keyof MenuDraft>(key: K, value: MenuDraft[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const categoryLabel = categories.find((category) => category.id === draft.category_id)?.label ?? draft.category_id
  const hasVariants = draft.variants.length > 0
  const validVariantCount = draft.variants.filter((v) => v.name.trim()).length

  const goToStep = (next: WizardStep) => {
    setStep(next)
    setMobileView('form')
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }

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
    if (!draft.name.trim()) {
      goToStep(1)
      window.setTimeout(() => document.getElementById('menu-name')?.focus(), 50)
      return void toast.error('Podaj nazwę dania.')
    }
    if (!draft.category_id) {
      goToStep(1)
      return void toast.error('Wybierz kategorię.')
    }
    if (!hasVariants && (!draft.price.trim() || Number.isNaN(Number(draft.price)) || Number(draft.price) < 0)) {
      goToStep(1)
      window.setTimeout(() => document.getElementById('menu-price')?.focus(), 50)
      return void toast.error('Podaj poprawną cenę pozycji.')
    }
    if (draft.variants.some((variant) => variant.name.trim() && !variant.price.trim())) {
      goToStep(2)
      return void toast.error('Uzupełnij cenę każdego rozmiaru.')
    }
    if (!draft.vat) {
      goToStep(3)
      window.setTimeout(() => document.getElementById('menu-vat')?.focus(), 50)
      return void toast.error('Wybierz stawkę VAT przed zapisaniem.')
    }
    void run(() => sendJson('/api/workshop/menu', draft.id ? 'PATCH' : 'POST', draftToPayload(draft)), draft.id ? 'Zapisano zmiany' : 'Dodano pozycję do menu')
  }

  const patchModifier = (index: number, value: Partial<DraftModifier>) =>
    update('modifiers', draft.modifiers.map((current, i) => (i === index ? { ...current, ...value } : current)))

  const applyVariantPreset = (names: [string, string]) => {
    update('variants', [
      { name: names[0], price: draft.price.trim() },
      { name: names[1], price: '' },
    ])
  }

  const availableGroups = structure.groups.filter((group) => !draft.modifiers.some((m) => m.group_id === group.id))

  const steps: { id: WizardStep; label: string; count?: number; done?: boolean }[] = [
    { id: 1, label: 'Podstawowe', done: Boolean(draft.name.trim() && (hasVariants || draft.price.trim())) },
    { id: 2, label: 'Rozmiary i dodatki', count: validVariantCount + draft.modifiers.length },
    { id: 3, label: 'Alergeny i VAT', done: Boolean(draft.vat) },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92dvh] w-[calc(100vw-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl border-[#e8e1d9] bg-[#f6f3ef] p-0 sm:h-[min(86dvh,780px)] sm:max-w-2xl md:max-w-3xl lg:max-w-6xl">
        <DialogHeader className="shrink-0 border-b border-[#e8e1d9] bg-white px-4 py-3 text-left sm:px-5">
          <div className="flex items-center justify-between gap-2 pr-8">
            <div className="min-w-0">
              <DialogTitle className="truncate text-base font-extrabold">{draft.id ? 'Edytuj pozycję' : 'Nowa pozycja menu'}</DialogTitle>
              <DialogDescription className="text-xs">
                <span className="hidden lg:inline">Po prawej widzisz na żywo okno produktu dokładnie tak, jak zobaczy je klient.</span>
                <span className="lg:hidden">Przełącz na „Podgląd”, żeby zobaczyć okno produktu.</span>
              </DialogDescription>
            </div>
            {structureLoaded && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 lg:hidden"
                onClick={() => setMobileView((v) => (v === 'form' ? 'preview' : 'form'))}
              >
                {mobileView === 'form' ? (
                  <>
                    <Eye className="size-3.5" aria-hidden="true" />
                    Podgląd
                  </>
                ) : (
                  <>
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edytuj
                  </>
                )}
              </Button>
            )}
          </div>

          {structureLoaded && (
            <nav aria-label="Kroki formularza" className="mt-2.5 grid grid-cols-3 gap-1.5">
              {steps.map((entry) => {
                const active = step === entry.id && mobileView === 'form'
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => goToStep(entry.id)}
                    className={cn(
                      'flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-bold transition-colors sm:px-3',
                      active
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-[#e8e1d9] bg-[#faf8f5] text-[#4d4741] hover:border-[#cfc6bb] hover:bg-white',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-extrabold',
                        active ? 'bg-white/20 text-white' : entry.done ? 'bg-emerald-100 text-emerald-700' : 'bg-[#eae5de] text-[#6d655c]',
                      )}
                    >
                      {!active && entry.done ? <Check className="size-3" strokeWidth={3} aria-hidden="true" /> : entry.id}
                    </span>
                    <span className="truncate">{entry.label}</span>
                    {entry.count !== undefined && entry.count > 0 && (
                      <span
                        className={cn(
                          'hidden rounded-full px-1.5 py-px text-[10px] font-extrabold sm:inline',
                          active ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary',
                        )}
                      >
                        {entry.count}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>
          )}
        </DialogHeader>

        <div className="flex min-h-0 flex-1">
          <form ref={scrollRef} id="menu-item-form" noValidate onSubmit={save} className="min-w-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">
            <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={pickFile} />

            {!structureLoaded ? (
              <p className="flex items-center gap-2 p-4 text-sm text-[#817970]">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Wczytywanie danych pozycji…
              </p>
            ) : mobileView === 'preview' ? (
              <div className="lg:hidden">
                <MenuProductPreview draft={draft} groups={structure.groups} categoryLabel={categoryLabel} mode={previewMode} onModeChange={setPreviewMode} />
              </div>
            ) : null}

            {structureLoaded && (
              <div className={cn('flex flex-col gap-3', mobileView === 'preview' && 'hidden lg:flex')}>
                {step === 1 && (
                  <>
                    <SectionBox title="Nazwa, kategoria i cena">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label htmlFor="menu-name" className={labelClass}>
                            Nazwa
                          </label>
                          <input
                            id="menu-name"
                            maxLength={40}
                            className={inputClass}
                            placeholder="np. Burger Classic"
                            value={draft.name}
                            onChange={(event) => update('name', event.target.value)}
                          />
                        </div>
                        <div>
                          <label htmlFor="menu-category" className={labelClass}>
                            Kategoria
                          </label>
                          <select
                            id="menu-category"
                            className={inputClass}
                            value={draft.category_id}
                            onChange={(event) => update('category_id', event.target.value)}
                          >
                            {categories.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="menu-price" className={labelClass}>
                            Cena (zł)
                          </label>
                          <input
                            id="menu-price"
                            disabled={hasVariants}
                            inputMode="decimal"
                            className={inputClass}
                            placeholder="29.90"
                            value={hasVariants ? (draft.variants[0]?.price ?? '') : draft.price}
                            onChange={(event) => update('price', cleanDecimal(event.target.value))}
                          />
                          {hasVariants && (
                            <button type="button" onClick={() => goToStep(2)} className="mt-1 text-[11px] font-semibold text-primary hover:underline">
                              Ceny ustawione w rozmiarach → Edytuj
                            </button>
                          )}
                        </div>
                        <div className="sm:col-span-2">
                          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#e5ded6] bg-[#faf8f5] px-3 py-2 transition-colors hover:border-emerald-400">
                            <span className="flex items-center gap-2 text-xs font-semibold text-[#262220]">
                              <span className="grid size-6 place-items-center rounded-full bg-emerald-600/15 text-emerald-700">
                                <Leaf className="size-3.5" aria-hidden="true" />
                              </span>
                              <span>
                                Danie Vege (bez mięsa)
                                <span className="block text-[10px] font-normal text-[#7a736c]">
                                  Pokaże zielony listek przy nazwie i trafi do sekcji Vege.
                                </span>
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              checked={isVegeBadge(draft.badge)}
                              onChange={(event) => update('badge', event.target.checked ? 'Vege' : null)}
                              className="size-5 accent-emerald-600"
                            />
                          </label>
                        </div>
                      </div>
                    </SectionBox>

                    <SectionBox
                      title="Skład i opis (krótko i konkretnie)"
                      hint="Limity znaków pilnują, żeby opisy wyglądały spójnie na karcie i po kliknięciu."
                    >
                      <div className="space-y-3">
                        <div>
                          <div className="mb-1 flex items-baseline justify-between gap-2">
                            <label htmlFor="menu-card-ingredients" className={`${labelClass} mb-0`}>
                              Skład na stronie (lista i karta menu)
                            </label>
                            <span
                              className={cn(
                                'text-[10px] font-semibold tabular-nums',
                                ingredientsText.length >= MENU_INGREDIENTS_MAX - 10 ? 'text-amber-700' : 'text-[#8b827a]',
                              )}
                            >
                              {ingredientsText.length}/{MENU_INGREDIENTS_MAX}
                            </span>
                          </div>
                          <textarea
                            id="menu-card-ingredients"
                            rows={2}
                            maxLength={MENU_INGREDIENTS_MAX}
                            className={`${inputClass} h-auto resize-none py-2`}
                            placeholder="np. Wołowina 100%, cheddar, bekon, pikle, sos burgerowy"
                            value={ingredientsText}
                            onChange={(event) => {
                              const nextText = event.target.value.slice(0, MENU_INGREDIENTS_MAX)
                              setIngredientsText(nextText)
                              update('ingredients', parseIngredientsInput(nextText))
                            }}
                          />
                          <p className="mt-1 text-[10px] leading-snug text-[#8b827a]">
                            Wpisz składniki po przecinku (bez gramatur). Puste = pokażemy skrócony opis poniżej.
                          </p>
                        </div>

                        <div>
                          <div className="mb-1 flex items-baseline justify-between gap-2">
                            <label htmlFor="menu-description" className={`${labelClass} mb-0`}>
                              Opis po otwarciu dania
                            </label>
                            <span
                              className={cn(
                                'text-[10px] font-semibold tabular-nums',
                                draft.description.length >= MENU_DESCRIPTION_MAX - 15 ? 'text-amber-700' : 'text-[#8b827a]',
                              )}
                            >
                              {draft.description.length}/{MENU_DESCRIPTION_MAX}
                            </span>
                          </div>
                          <textarea
                            id="menu-description"
                            rows={2}
                            maxLength={MENU_DESCRIPTION_MAX}
                            className={`${inputClass} h-auto resize-none py-2`}
                            placeholder="Krótki, apetyczny opis widoczny po kliknięciu w pozycję…"
                            value={draft.description}
                            onChange={(event) => update('description', event.target.value.slice(0, MENU_DESCRIPTION_MAX))}
                          />
                        </div>
                      </div>
                    </SectionBox>

                    <SectionBox title="Zdjęcie (opcjonalnie)" hint="Wybierz zdjęcie z urządzenia i dopasuj kadr.">
                      {cropSrc ? (
                        <MenuImageCropper src={cropSrc} onCancel={() => setCropSrc(null)} onConfirm={uploadCropped} />
                      ) : (
                        <div className="flex items-center gap-3">
                          <div className="relative aspect-[4/3] w-32 shrink-0 overflow-hidden rounded-xl bg-[#f1ece6] sm:w-36">
                            {draft.image ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src={draft.image} alt="Zdjęcie pozycji" className="size-full object-cover" />
                            ) : (
                              <div className="flex size-full items-center justify-center text-[#b3aba2]">
                                <ImagePlus className="size-6" aria-hidden="true" />
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-2">
                            <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()}>
                              <ImagePlus className="size-3.5" aria-hidden="true" />
                              {draft.image ? 'Zmień zdjęcie' : 'Wybierz zdjęcie'}
                            </Button>
                            {draft.image && (
                              <Button type="button" size="sm" variant="ghost" className="text-[#8b827a]" onClick={() => update('image', '')}>
                                Usuń zdjęcie
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </SectionBox>

                    <div className="rounded-2xl border border-[#ece6df] bg-white">
                      <button
                        type="button"
                        aria-expanded={showExtras}
                        onClick={() => setShowExtras((v) => !v)}
                        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-bold text-[#4d4741]"
                      >
                        <span className="flex items-center gap-2">
                          <Sparkles className="size-4 text-amber-500" aria-hidden="true" />
                          Naklejka, sezonowe lub przypięcie (opcjonalnie)
                        </span>
                        <ChevronDown className={cn('size-4 text-[#8b827a] transition-transform', showExtras && 'rotate-180')} aria-hidden="true" />
                      </button>
                      {showExtras && (
                        <div className="space-y-3 border-t border-[#efe9e2] px-4 pb-4 pt-3">
                          <div>
                            <label htmlFor="menu-badge" className={labelClass}>
                              Naklejka na karcie
                            </label>
                            <input
                              id="menu-badge"
                              maxLength={24}
                              className={`${inputClass} placeholder:text-xs`}
                              placeholder="np. Wege, Hit"
                              value={draft.badge ?? ''}
                              onChange={(event) => update('badge', event.target.value.length > 0 ? event.target.value : null)}
                            />
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {[null, ...badgeOptions].map((badge) => {
                                const active = (draft.badge?.trim() || null) === badge
                                return (
                                  <button
                                    key={badge ?? 'none'}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => update('badge', badge)}
                                    className={cn(
                                      'h-7 rounded-full border px-2.5 text-[11px] font-semibold transition-colors',
                                      active
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-[#e5ded6] bg-[#faf8f5] text-[#5f5953] hover:bg-white',
                                    )}
                                  >
                                    {badge ?? 'Brak'}
                                  </button>
                                )
                              })}
                            </div>
                          </div>

                          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#faf8f5] px-3 py-2.5">
                            <span className="flex items-center gap-2 text-xs font-semibold text-[#262220]">
                              <Pin className="size-4 text-primary" aria-hidden="true" />
                              Przypnij na początku menu
                            </span>
                            <input type="checkbox" checked={draft.pinned} onChange={(event) => update('pinned', event.target.checked)} className="size-5 accent-primary" />
                          </label>

                          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#faf8f5] px-3 py-2.5">
                            <span className="flex items-center gap-2 text-xs font-semibold text-[#262220]">
                              <Sparkles className="size-4 text-amber-500" aria-hidden="true" />
                              Danie sezonowe / limitowane
                            </span>
                            <input type="checkbox" checked={draft.seasonal} onChange={(event) => update('seasonal', event.target.checked)} className="size-5 accent-primary" />
                          </label>

                          {draft.seasonal && (
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label htmlFor="menu-seasonal-label" className={labelClass}>
                                  Emblemat
                                </label>
                                <input
                                  id="menu-seasonal-label"
                                  maxLength={30}
                                  className={inputClass}
                                  placeholder={`np. Święta (puste = „${DEFAULT_SEASONAL_LABEL}”)`}
                                  value={draft.seasonal_label}
                                  onChange={(event) => update('seasonal_label', event.target.value)}
                                />
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {seasonalSuggestions.map((label) => (
                                    <button
                                      key={label}
                                      type="button"
                                      onClick={() => update('seasonal_label', label)}
                                      className="h-6 rounded-full border border-[#e5ded6] bg-white px-2 text-[10px] font-semibold text-[#5f5953] hover:border-amber-400"
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <label htmlFor="menu-available-until" className={labelClass}>
                                  Dostępne do (opcjonalnie)
                                </label>
                                <div className="flex gap-1.5">
                                  <input
                                    id="menu-available-until"
                                    type="datetime-local"
                                    className={inputClass}
                                    value={draft.available_until}
                                    onChange={(event) => update('available_until', event.target.value)}
                                  />
                                  {draft.available_until && (
                                    <button type="button" aria-label="Usuń datę końca" onClick={() => update('available_until', '')} className={dangerIconButtonClass}>
                                      <X className="size-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              {draft.id && item?.seasonal && (
                                <div className="sm:col-span-2">
                                  <AddToSliderButton productId={draft.id} />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <SectionBox title="Rozmiary (opcjonalnie)" hint="Jeśli danie ma różne ceny, np. Single / Double albo 6 szt. / 12 szt.">
                      {draft.variants.length === 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {variantPresets.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => applyVariantPreset(preset.names)}
                              className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-[#cfc6bb] bg-[#faf8f5] px-3 text-xs font-semibold text-[#262220] hover:border-primary hover:text-primary"
                            >
                              <Plus className="size-3.5" aria-hidden="true" />
                              {preset.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => update('variants', [{ name: '', price: draft.price.trim() }])}
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-[#cfc6bb] bg-white px-3 text-xs font-semibold text-[#5f5852] hover:border-primary hover:text-primary"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Własny rozmiar
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {draft.variants.map((variant, index) => (
                            <div key={variant.id ?? `v-${index}`} className="flex items-center gap-1.5">
                              <input
                                aria-label={`Wariant ${index + 1} – nazwa`}
                                className={inputClass}
                                placeholder="np. Double"
                                maxLength={40}
                                value={variant.name}
                                onChange={(event) =>
                                  update(
                                    'variants',
                                    draft.variants.map((entry, i) => (i === index ? { ...entry, name: event.target.value } : entry)),
                                  )
                                }
                              />
                              <div className="relative w-24 shrink-0">
                                <input
                                  aria-label={`Wariant ${index + 1} – cena`}
                                  inputMode="decimal"
                                  className={`${inputClass} pr-7`}
                                  placeholder="0"
                                  value={variant.price}
                                  onChange={(event) =>
                                    update(
                                      'variants',
                                      draft.variants.map((entry, i) => (i === index ? { ...entry, price: cleanDecimal(event.target.value) } : entry)),
                                    )
                                  }
                                />
                                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#8b827a]">zł</span>
                              </div>
                              <button
                                type="button"
                                aria-label="Usuń rozmiar"
                                onClick={() => update('variants', draft.variants.filter((_, i) => i !== index))}
                                className={dangerIconButtonClass}
                              >
                                <X className="size-4" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => update('variants', [...draft.variants, { name: '', price: '' }])}
                            className={addButtonClass}
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Dodaj rozmiar
                          </button>
                        </div>
                      )}
                    </SectionBox>

                    <SectionBox title="Dodatki, sosy i zestawy (opcjonalnie)" hint="Wybierz gotowe listy poniżej albo utwórz nową bez zamykania okna.">
                      {draft.modifiers.length > 0 && (
                        <ul className="mb-3 flex flex-col gap-2">
                          {draft.modifiers.map((itemMod, index) => {
                            const group = structure.groups.find((g) => g.id === itemMod.group_id)
                            const options = group?.options.filter((o) => o.active) ?? []
                            const override = itemMod.price_override.trim() ? Number(itemMod.price_override) : null
                            return (
                              <li key={itemMod.group_id} className={cn('rounded-xl border p-3', itemMod.required ? 'border-primary/40 bg-primary/[0.02]' : 'border-[#ece6df] bg-[#faf8f5]')}>
                                <div className="flex items-center gap-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-[#262220]">
                                      <span className="truncate">{group?.name ?? itemMod.group_id}</span>
                                      <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold', itemMod.required ? 'bg-primary text-primary-foreground' : 'bg-[#eae5de] text-[#5f5852]')}>
                                        {itemMod.required ? 'Wymagane' : 'Opcjonalne'}
                                      </span>
                                    </p>
                                  </div>
                                  <button type="button" aria-label="Przesuń wyżej" disabled={index === 0} onClick={() => update('modifiers', move(draft.modifiers, index, -1))} className={iconButtonClass}>
                                    <ArrowUp className="size-3.5" />
                                  </button>
                                  <button type="button" aria-label="Przesuń niżej" disabled={index === draft.modifiers.length - 1} onClick={() => update('modifiers', move(draft.modifiers, index, 1))} className={iconButtonClass}>
                                    <ArrowDown className="size-3.5" />
                                  </button>
                                  <button type="button" aria-label="Odepnij grupę" onClick={() => update('modifiers', draft.modifiers.filter((_, i) => i !== index))} className={dangerIconButtonClass}>
                                    <X className="size-4" />
                                  </button>
                                </div>

                                {options.length > 0 && (
                                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#6f6861]">
                                    {options
                                      .slice(0, 6)
                                      .map((o) => {
                                        const price = override ?? o.price_delta
                                        return price > 0 ? `${o.name} (+${formatPrice(price)})` : o.name
                                      })
                                      .join(' · ')}
                                    {options.length > 6 ? ` · +${options.length - 6} więcej` : ''}
                                  </p>
                                )}

                                <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg bg-[#eae5de] p-1">
                                  <button
                                    type="button"
                                    onClick={() => patchModifier(index, { required: false })}
                                    className={cn('h-8 rounded-md text-xs font-bold transition-colors', !itemMod.required ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961]')}
                                  >
                                    Klient może pominąć
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => patchModifier(index, { required: true })}
                                    className={cn('h-8 rounded-md text-xs font-bold transition-colors', itemMod.required ? 'bg-white text-primary shadow-sm' : 'text-[#706961]')}
                                  >
                                    Klient MUSI wybrać
                                  </button>
                                </div>

                                <details className="mt-2">
                                  <summary className="cursor-pointer list-none text-[11px] font-semibold text-[#8b827a] hover:text-[#4d4741] [&::-webkit-details-marker]:hidden">
                                    + Limity sztuk / inna cena w tym daniu
                                  </summary>
                                  <div className="mt-2 grid grid-cols-3 gap-2">
                                    <div>
                                      <label htmlFor={`min-${itemMod.group_id}`} className={labelClass}>Min. sztuk</label>
                                      <input id={`min-${itemMod.group_id}`} inputMode="numeric" disabled={!itemMod.required} className={inputClass} value={itemMod.required ? itemMod.min : '0'} onChange={(event) => patchModifier(index, { min: event.target.value.replace(/\D/g, '') })} />
                                    </div>
                                    <div>
                                      <label htmlFor={`max-${itemMod.group_id}`} className={labelClass}>Maks. sztuk</label>
                                      <input id={`max-${itemMod.group_id}`} inputMode="numeric" disabled={group?.selection_mode === 'single'} className={inputClass} placeholder={group?.selection_mode === 'single' ? '1' : group?.max_selections ? String(group.max_selections) : 'bez limitu'} value={group?.selection_mode === 'single' ? '1' : itemMod.max} onChange={(event) => patchModifier(index, { max: event.target.value.replace(/\D/g, '') })} />
                                    </div>
                                    <div>
                                      <label htmlFor={`override-${itemMod.group_id}`} className={labelClass}>Inna cena (zł)</label>
                                      <input id={`override-${itemMod.group_id}`} inputMode="decimal" className={inputClass} placeholder="z grupy" value={itemMod.price_override} onChange={(event) => patchModifier(index, { price_override: cleanDecimal(event.target.value) })} />
                                    </div>
                                  </div>
                                </details>
                              </li>
                            )
                          })}
                        </ul>
                      )}

                      {availableGroups.length > 0 && (
                        <div className="mb-3">
                          <p className="mb-1.5 text-[11px] font-semibold text-[#756c63]">Kliknij, żeby dodać do dania:</p>
                          <div className="flex flex-wrap gap-1.5">
                            {availableGroups.map((group) => (
                              <button
                                key={group.id}
                                type="button"
                                title={groupSummary(group)}
                                onClick={() => update('modifiers', [...draft.modifiers, newModifier(group)])}
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-[#cfc6bb] bg-[#faf8f5] px-3 text-xs font-semibold text-[#262220] transition-colors hover:border-primary hover:text-primary"
                              >
                                <Plus className="size-3.5" aria-hidden="true" />
                                {group.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {createGroupOpen ? (
                        <QuickGroupCreator
                          defaultStation={draft.station}
                          onCancel={() => setCreateGroupOpen(false)}
                          onCreated={async (groupId, required) => {
                            await globalMutate(MENU_STRUCTURE_KEY)
                            update('modifiers', [...draft.modifiers, { group_id: groupId, required, min: required ? '1' : '0', max: '', price_override: '' }])
                            setCreateGroupOpen(false)
                          }}
                        />
                      ) : (
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button type="button" onClick={() => setCreateGroupOpen(true)} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-bold text-primary hover:bg-primary/15">
                            <Plus className="size-3.5" aria-hidden="true" />
                            Utwórz nową listę dodatków
                          </button>
                          <button type="button" onClick={onManageGroups} className="inline-flex h-8 items-center gap-1 text-xs font-semibold text-[#756c63] hover:text-[#262220]">
                            <Settings2 className="size-3.5" aria-hidden="true" />
                            Edytuj istniejące listy
                          </button>
                        </div>
                      )}
                    </SectionBox>

                    <SectionBox
                      title="Skład zestawu / boxa (opcjonalnie)"
                      hint="Rozbij zestaw na osobne pozycje na kuchnię i bar. Elementy o innej stawce VAT (np. napój 23%) otrzymają osobną linię na paragonie."
                    >
                      {draft.components.length > 0 && (
                        <div className="mb-3 space-y-2">
                          {draft.components.map((comp, index) => {
                            const mainVat = draft.vat || 'B'
                            const differentVat = comp.vat !== mainVat
                            return (
                              <div key={index} className={cn('rounded-xl border p-2.5', differentVat ? 'border-amber-300 bg-amber-50/40' : 'border-[#ece6df] bg-[#faf8f5]')}>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    aria-label={`Składnik ${index + 1} - nazwa`}
                                    maxLength={40}
                                    className={inputClass}
                                    placeholder={index === 0 ? 'np. Burger Święta u Bacy' : index === 1 ? 'np. Ziołowe ziemniaczki' : 'np. Xmas Soda'}
                                    value={comp.name}
                                    onChange={(event) =>
                                      update(
                                        'components',
                                        draft.components.map((entry, i) => (i === index ? { ...entry, name: event.target.value } : entry)),
                                      )
                                    }
                                  />
                                  <button
                                    type="button"
                                    aria-label={`Usuń składnik ${comp.name || index + 1}`}
                                    onClick={() => update('components', draft.components.filter((_, i) => i !== index))}
                                    className={dangerIconButtonClass}
                                  >
                                    <X className="size-4" />
                                  </button>
                                </div>
                                <div className="mt-2 grid grid-cols-3 gap-1.5">
                                  <select
                                    aria-label={`Składnik ${index + 1} - stanowisko`}
                                    value={comp.station}
                                    onChange={(event) =>
                                      update(
                                        'components',
                                        draft.components.map((entry, i) => (i === index ? { ...entry, station: event.target.value as MenuStation } : entry)),
                                      )
                                    }
                                    className={inputClass}
                                  >
                                    {(Object.keys(stationLabels) as MenuStation[]).map((station) => (
                                      <option key={station} value={station}>{stationLabels[station]}</option>
                                    ))}
                                  </select>
                                  <select
                                    aria-label={`Składnik ${index + 1} - VAT`}
                                    value={comp.vat}
                                    onChange={(event) =>
                                      update(
                                        'components',
                                        draft.components.map((entry, i) => (i === index ? { ...entry, vat: event.target.value as typeof comp.vat } : entry)),
                                      )
                                    }
                                    className={inputClass}
                                  >
                                    {VAT_LETTERS.map((letter) => (
                                      <option key={letter} value={letter}>VAT {letter} ({VAT_RATES[letter]}%)</option>
                                    ))}
                                  </select>
                                  <div className="relative">
                                    <input
                                      aria-label={`Składnik ${index + 1} - cena na paragonie`}
                                      inputMode="decimal"
                                      disabled={!differentVat}
                                      placeholder={differentVat ? 'cena zł' : 'w cenie'}
                                      value={differentVat ? comp.price : ''}
                                      onChange={(event) =>
                                        update(
                                          'components',
                                          draft.components.map((entry, i) => (i === index ? { ...entry, price: cleanDecimal(event.target.value) } : entry)),
                                        )
                                      }
                                      className={cn(inputClass, 'pr-6', !differentVat && 'bg-[#f1ece6] text-[#8b827a]')}
                                    />
                                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#8b827a]">zł</span>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                          {(() => {
                            const mainVat = draft.vat || 'B'
                            const basePrice = Number(draft.variants[0]?.price || draft.price) || 0
                            const splitSum = draft.components.reduce((sum, entry) => {
                              if (entry.vat === mainVat) return sum
                              const val = Number(entry.price)
                              return sum + (Number.isFinite(val) && val > 0 ? val : 5)
                            }, 0)
                            if (splitSum <= 0 || basePrice <= 0) return null
                            const rest = Math.max(0.01, Math.round((basePrice - splitSum) * 100) / 100)
                            return (
                              <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                                Na paragonie: reszta zestawu (VAT {mainVat} {VAT_RATES[mainVat]}%) = <strong className="tabular-nums">{rest.toFixed(2).replace('.', ',')} zł</strong>, a pozycje z innym VAT drukują się osobno.
                              </p>
                            )
                          })()}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          update('components', [
                            ...draft.components,
                            { name: '', station: draft.station, vat: (draft.vat || 'B'), price: '' },
                          ])
                        }
                        className={addButtonClass}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Dodaj składnik zestawu
                      </button>
                    </SectionBox>
                  </>
                )}

                {step === 3 && (
                  <>
                    <SectionBox title="Alergeny UE" hint="Informacja o alergenach widoczna w rozwijanej sekcji pod opisem.">
                      <AllergenIngredientEditor
                        allergens={draft.allergens}
                        ingredients={draft.ingredients}
                        onAllergensChange={(next) => update('allergens', next)}
                        onIngredientsChange={(next) => update('ingredients', next)}
                        showIngredients={false}
                      />
                    </SectionBox>

                    <SectionBox title="Kasa, VAT i widoczność">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="menu-station" className={labelClass}>
                            Kto przygotowuje
                          </label>
                          <select
                            id="menu-station"
                            className={inputClass}
                            value={draft.station}
                            onChange={(event) => update('station', event.target.value as MenuStation)}
                          >
                            {(Object.keys(stationLabels) as MenuStation[]).map((station) => (
                              <option key={station} value={station}>
                                {stationLabels[station]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="menu-vat" className={labelClass}>
                            Stawka VAT
                          </label>
                          <select
                            id="menu-vat"
                            className={cn(inputClass, !draft.vat && 'border-amber-400 bg-amber-50/40')}
                            value={draft.vat}
                            onChange={(event) => update('vat', parseVat(event.target.value) ?? '')}
                          >
                            <option value="" disabled>
                              Wybierz stawkę
                            </option>
                            {VAT_LETTERS.map((vat) => (
                              <option key={vat} value={vat}>
                                {vatLabel(vat)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <MenuVatPrinterNotice name={draft.name} vat={draft.vat} savedVat={parseVat(item?.vat)} />

                      {!draft.vat && (
                        <p role="status" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                          {draft.id
                            ? 'Ta pozycja nie ma jeszcze zweryfikowanej stawki VAT - paragon zostanie zablokowany, dopóki jej nie ustawisz.'
                            : 'Wybierz stawkę VAT - trafi do każdego zamówienia i na paragon.'}
                        </p>
                      )}

                      <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#faf8f5] px-3 py-2.5">
                        <span>
                          <span className="block text-sm font-semibold text-[#262220]">Widoczne dla klientów</span>
                          <span className="block text-[11px] text-[#8b827a]">Odznacz, jeśli danie chwilowo jest niedostępne.</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={draft.available}
                          onChange={(event) => update('available', event.target.checked)}
                          className="size-5 accent-primary"
                        />
                      </label>
                    </SectionBox>
                  </>
                )}
              </div>
            )}
          </form>

          {structureLoaded && (
            <aside aria-label="Podgląd na żywo" className="hidden w-[440px] shrink-0 overflow-y-auto border-l border-[#e8e1d9] bg-[#efeae4] px-4 py-4 lg:block">
              <MenuProductPreview draft={draft} groups={structure.groups} categoryLabel={categoryLabel} mode={previewMode} onModeChange={setPreviewMode} />
            </aside>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-[#e8e1d9] bg-white px-3 py-3 sm:px-5">
          {draft.id &&
            (confirmDelete ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={saving}
                onClick={() => void run(() => sendJson('/api/workshop/menu', 'DELETE', { id: draft.id }), 'Usunięto pozycję')}
              >
                Potwierdź usunięcie
              </Button>
            ) : (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Usuń pozycję"
                className="text-[#8b827a] hover:text-red-600"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="size-4" />
              </Button>
            ))}

          <span className="ml-auto" />

          {step > 1 && mobileView === 'form' && (
            <Button type="button" size="sm" variant="ghost" onClick={() => goToStep((step - 1) as WizardStep)}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Wstecz
            </Button>
          )}

          {step < 3 && mobileView === 'form' && (
            <Button type="button" size="sm" variant="outline" onClick={() => goToStep((step + 1) as WizardStep)}>
              Dalej
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          )}

          <Button type="submit" form="menu-item-form" size="sm" disabled={saving || Boolean(cropSrc) || !structureLoaded}>
            {saving && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
            Zapisz
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
