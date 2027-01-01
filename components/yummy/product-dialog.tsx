'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Check, ChevronDown, Info, Minus, Plus, Star, UtensilsCrossed, X } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useCart } from '@/components/cart/cart-context'
import { categories, formatPrice, type Product, type Station } from '@/lib/menu'
import { availableModifiers, displayName, hasConfigurator, resolveSelection, type MenuSelection } from '@/lib/menu-config'
import { useRestaurantStatus } from '@/lib/use-restaurant-status'
import { stationOpen } from '@/lib/restaurant-status'
import { ProductBadge, SeasonalBadge, VegeLeafMark } from './product-card'
import { isVegeBadge } from '@/lib/menu-summary'
import { ModifierSections, VariantPicker, modifierGroupTitle } from './product-configurator'
import { AllergenIcon } from './allergen-icon'
import { allergenLabel, splitDescription } from '@/lib/allergens'
import { cn } from '@/lib/utils'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { showAddedToCartToast } from '@/lib/cart-toast'

export function ProductDialog() {
  const { activeProduct, openProduct } = useCart()
  const [lastProduct, setLastProduct] = useState<Product | null>(null)
  if (activeProduct && activeProduct !== lastProduct) setLastProduct(activeProduct)
  const open = Boolean(activeProduct)
  const shownProduct = activeProduct ?? lastProduct

  const handleOpenChange = (next: boolean) => {
    if (!next) openProduct(null)
  }
  useBackButtonClose(open, handleOpenChange)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        data-keep-size
        showCloseButton={false}
        overlayClassName="z-[60] bg-black/40 backdrop-blur-none supports-backdrop-filter:backdrop-blur-none duration-200 ease-out data-closed:duration-150 max-sm:bg-[#f5f2ee]"
        className="inset-0 z-[60] flex max-h-none w-full max-w-none translate-x-0 translate-y-0 transform-gpu flex-col gap-0 select-none overflow-hidden rounded-none border-0 bg-[#f5f2ee] p-0 ring-0 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] data-open:slide-in-from-bottom-6 data-open:zoom-in-100 data-closed:duration-150 data-closed:ease-in data-closed:slide-out-to-bottom-4 data-closed:zoom-out-100 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[min(740px,90svh)] sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:ring-1 sm:ring-black/5 sm:data-open:slide-in-from-bottom-0 sm:data-open:zoom-in-[0.97] sm:data-closed:slide-out-to-bottom-0 sm:data-closed:zoom-out-[0.97] md:h-[min(660px,88svh)] md:max-w-4xl"
      >
        <DialogClose className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 grid size-9 place-items-center rounded-full bg-card text-foreground shadow-sm ring-1 ring-black/8 transition-colors hover:bg-muted md:right-4 md:top-4">
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Zamknij</span>
        </DialogClose>
        {shownProduct && <ProductConfigurator key={shownProduct.id} product={shownProduct} />}
      </DialogContent>
    </Dialog>
  )
}

export type ProductDraftLine = {
  productId: string
  name: string
  image: string
  unitPrice: number
  quantity: number
  details: string[]
  category?: string
  selection?: MenuSelection
}

function ProductConfigurator({ product }: { product: Product }) {
  const { addLine, openProduct, setOpen } = useCart()
  return (
    <ProductDetails
      product={product}
      onAdd={(line) => {
        addLine(line)
        openProduct(null)
        showAddedToCartToast({
          name: line.name,
          quantity: line.quantity,
          details: line.details,
          onOpenCart: () => setOpen(true),
        })
      }}
    />
  )
}

function formatCategoryLabel(categoryId: string) {
  return categories.find((c) => c.id === categoryId)?.label ?? categoryId.replace(/[-_]+/g, ' ')
}

export function ProductDetails({
  product,
  onAdd,
  standalone = false,
}: {
  product: Product
  onAdd: (line: ProductDraftLine) => void
  standalone?: boolean
}) {
  const Title = standalone ? 'h2' : DialogTitle
  const Description = standalone ? 'p' : DialogDescription
  const configurable = hasConfigurator(product)
  const [sizeId, setSizeId] = useState(product.sizes?.[0]?.id)
  const [extras, setExtras] = useState<string[]>([])
  const [variantId, setVariantId] = useState(product.variants?.[0]?.id)
  const [modifiers, setModifiers] = useState<Record<string, string[]>>({})
  const [quantity, setQuantity] = useState(1)
  const [showFullDescription, setShowFullDescription] = useState(false)
  const [showIngredients, setShowIngredients] = useState(false)
  const [attentionId, setAttentionId] = useState<string | null>(null)

  const size = product.sizes?.find((s) => s.id === sizeId)
  const selectedExtras = product.extras?.filter((e) => extras.includes(e.id)) ?? []
  const { status } = useRestaurantStatus()
  const isStationOpen = standalone || !status ? undefined : (station: Station) => stationOpen(status, station)
  const activeModifiers = availableModifiers(product, modifiers, isStationOpen)
  const resolved = configurable ? resolveSelection(product, { variantId, modifiers: activeModifiers }) : null
  const missingRequired = product.modifierGroups?.find((group) => (activeModifiers[group.id]?.length ?? 0) < group.min)
  const unitPrice = resolved?.ok
    ? resolved.unitPrice
    : configurable
      ? (product.variants?.find((variant) => variant.id === variantId)?.price ?? product.price)
      : product.price + (size?.price ?? 0) + selectedExtras.reduce((s, e) => s + e.price, 0)

  const toggleExtra = (id: string) =>
    setExtras((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const variant = product.variants?.find((v) => v.id === variantId)
  const chosenModifierNames = (product.modifierGroups ?? []).flatMap((group) =>
    (activeModifiers[group.id] ?? []).map((id) => displayName(group.options.find((option) => option.id === id)?.name ?? '')),
  )
  const summary = (
    configurable
      ? [variant ? displayName(variant.name) : '', ...chosenModifierNames]
      : [size ? size.label : '', ...selectedExtras.map((e) => e.label)]
  ).filter(Boolean)

  // The CTA stays clickable while a required option is missing so tapping it guides to that group.
  const handleAdd = () => {
    if (missingRequired) {
      document.getElementById(`option-group-${missingRequired.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setAttentionId(missingRequired.id)
      window.setTimeout(() => setAttentionId(null), 2200)
      toast.error(modifierGroupTitle(missingRequired), {
        description: 'Ta opcja jest wymagana, żeby dodać produkt do koszyka.',
      })
      return
    }
    if (resolved && !resolved.ok) {
      toast.error(resolved.error)
      return
    }
    const details = resolved?.ok
      ? resolved.details
      : [
          ...(size ? [size.label] : product.variantLabel ? [product.variantLabel] : []),
          ...selectedExtras.map((e) => `+ ${e.label.toLowerCase()}`),
        ]
    onAdd({
      productId: product.id,
      name: product.name,
      image: product.image,
      unitPrice,
      quantity,
      details,
      category: product.category,
      ...(resolved?.ok ? { selection: resolved.selection } : {}),
    })
  }

  const split = splitDescription(product.description, product.name)
  const ingredients = product.ingredients && product.ingredients.length > 0 ? product.ingredients : split.ingredients
  const tagline = split.tagline
  const allergens = product.allergens ?? []
  const fromPrice = product.variants && product.variants.length > 1 ? Math.min(...product.variants.map((variant) => variant.price)) : null
  const hasOptions = configurable || Boolean(product.sizes) || Boolean(product.extras)

  return (
    <div className={cn('flex min-w-0 flex-col bg-[#f5f2ee]', !standalone && 'min-h-0 flex-1 md:flex-row')}>
      {!standalone && (
        <div className="relative hidden shrink-0 isolate overflow-hidden bg-[#f3ece2] md:block md:w-[41%]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_48%_at_50%_44%,#fffdf8_0%,#f5eee4_58%,#ece1d3_100%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[22%] left-1/2 h-10 w-[58%] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(138,106,79,0.22)_0%,transparent_100%)]"
          />
          {product.image ? (
            <div className="absolute inset-x-5 inset-y-7">
              <div className="relative size-full">
                <Image src={product.image} alt={product.name} fill sizes="400px" className="scale-110 object-contain mix-blend-multiply" />
              </div>
            </div>
          ) : (
            <div className="absolute inset-0 grid place-items-center text-[#bca68f]">
              <UtensilsCrossed className="size-20" strokeWidth={1.1} aria-hidden="true" />
            </div>
          )}
          {(product.seasonalLabel || (product.badge && !isVegeBadge(product.badge))) && (
            <div className="absolute left-5 top-5 z-10 flex max-w-[72%] flex-wrap items-center gap-1.5">
              {product.seasonalLabel && <SeasonalBadge label={product.seasonalLabel} className="shadow-sm" />}
              {product.badge && !isVegeBadge(product.badge) && <ProductBadge badge={product.badge} className="shadow-sm" />}
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-6">
            <p className="font-script text-2xl leading-tight text-primary">To jest Yummy!</p>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8a6a4f]">Good Burgers · Better Days</p>
          </div>
        </div>
      )}

      <div className={cn('flex min-w-0 flex-col', !standalone && 'min-h-0 flex-1')}>
        <div className={cn('min-w-0', !standalone && 'min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]')}>
          <div className={cn('relative shrink-0 isolate overflow-hidden bg-[#f3ece2]', standalone ? 'h-40 sm:h-44' : 'h-[min(31vh,244px)] min-h-[184px] md:hidden')}>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_66%_54%_at_50%_42%,#fffdf8_0%,#f5eee4_58%,#ece1d3_100%)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-5 left-1/2 h-8 w-48 -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(138,106,79,0.2)_0%,transparent_100%)]"
            />
            {product.image ? (
              <div className="absolute inset-0 flex items-center justify-center px-5 pb-4 pt-7">
                <div className="relative size-full">
                  <Image
                    src={product.image}
                    alt={product.name}
                    fill
                    sizes="(min-width: 640px) 576px, 100vw"
                    className="scale-105 object-contain mix-blend-multiply"
                  />
                </div>
              </div>
            ) : (
              <div className="absolute inset-0 grid place-items-center text-[#bca68f]">
                <UtensilsCrossed className="size-14" strokeWidth={1.2} aria-hidden="true" />
              </div>
            )}
            {(product.seasonalLabel || (product.badge && !isVegeBadge(product.badge))) && (
              <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5 pr-14">
                {product.seasonalLabel && <SeasonalBadge label={product.seasonalLabel} className="shadow-sm" />}
                {product.badge && !isVegeBadge(product.badge) && <ProductBadge badge={product.badge} className="shadow-sm" />}
              </div>
            )}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#f5f2ee] to-transparent" />
            <p aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-4 z-10 -rotate-6 font-script text-lg text-[#a8735b]">
              To jest Yummy!
            </p>
          </div>

          <div className="px-4 pb-4 pt-4 sm:px-5 md:px-6 md:pb-5 md:pt-7">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-primary/80">
                <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                {formatCategoryLabel(product.category)}
              </p>
              {product.rating && (
                <span className="inline-flex items-center gap-1 text-[11px]">
                  <Star className="size-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span className="font-semibold">{product.rating.toFixed(1).replace('.', ',')}</span>
                  {product.reviews && <span className="text-muted-foreground">({product.reviews})</span>}
                </span>
              )}
            </div>

            <div className={cn('flex items-start justify-between gap-3', !standalone && 'md:pr-11')}>
              <Title className="min-w-0 break-words text-[21px] font-black uppercase leading-[1.08] tracking-tight [hyphens:auto] sm:text-[23px] md:text-[26px]">
                {product.name}
                {isVegeBadge(product.badge) && <VegeLeafMark withLabel className="ml-2 -translate-y-0.5 align-middle" />}
              </Title>
              <p className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[15px] font-black tabular-nums leading-tight text-primary md:text-base">
                {fromPrice !== null && <span className="mr-1 text-[10px] font-bold uppercase tracking-wide">od</span>}
                {formatPrice(fromPrice ?? product.price)}
              </p>
            </div>

            {tagline ? (
              <div className="mt-2">
                <Description className={cn('text-[13px] leading-[1.5] text-foreground/70', !showFullDescription && 'line-clamp-3')}>
                  {tagline}
                </Description>
                {tagline.length > 130 && (
                  <button
                    type="button"
                    onClick={() => setShowFullDescription((value) => !value)}
                    className="mt-1 text-[12px] font-bold text-primary underline-offset-2 hover:underline"
                  >
                    {showFullDescription ? 'Zwiń opis' : 'Czytaj więcej'}
                  </button>
                )}
              </div>
            ) : (
              <Description className="sr-only">{product.description}</Description>
            )}

            <div className="mt-3 rounded-xl bg-card/75 ring-1 ring-border/80">
              <button
                type="button"
                aria-expanded={showIngredients}
                onClick={() => setShowIngredients((value) => !value)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[12px] font-bold transition-colors hover:bg-card/60"
              >
                <Info className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                Skład i alergeny
                <ChevronDown
                  className={cn(
                    'ml-auto size-3.5 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
                    showIngredients && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </button>
              <div
                className={cn(
                  'grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                  showIngredients ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                )}
              >
                <div className="min-h-0 overflow-hidden" {...(!showIngredients ? { inert: true, 'aria-hidden': true } : {})}>
                  <div className="space-y-2 px-3 pb-3 text-[12px] leading-relaxed text-muted-foreground">
                    {ingredients.length > 0 && (
                      <p>
                        <span className="font-semibold text-foreground">Skład: </span>
                        {ingredients.join(', ')}
                      </p>
                    )}
                    <AllergenStrip allergens={allergens} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {hasOptions ? (
            <div className="flex flex-col gap-2.5 px-3 pb-6 sm:px-5 md:px-6 md:pb-8">
              {configurable && (
                <>
                  <VariantPicker product={product} value={variantId} onChange={setVariantId} />
                  {product.modifierGroups && (
                    <ModifierSections
                      groups={product.modifierGroups}
                      value={modifiers}
                      onChange={setModifiers}
                      isStationOpen={isStationOpen}
                      attentionId={attentionId}
                    />
                  )}
                </>
              )}

              {!configurable && product.sizes && (
                <fieldset className="rounded-2xl bg-card p-2.5 ring-1 ring-border/90">
                  <legend className="sr-only">Rozmiar</legend>
                  <div className="flex items-center justify-between gap-2 px-1 pb-2">
                    <span className="text-[13.5px] font-bold">Rozmiar</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {product.sizes.map((s) => {
                      const selected = s.id === sizeId
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setSizeId(s.id)}
                          className={cn(
                            'flex flex-col items-center justify-center rounded-xl border-[1.5px] px-2 py-2 text-center text-[12px] font-semibold leading-tight transition-all',
                            selected ? 'border-primary bg-primary/[0.06]' : 'border-border/80 bg-card hover:border-foreground/25 hover:bg-muted/60',
                          )}
                        >
                          {s.label}
                          {s.price > 0 && <span className="mt-0.5 text-[11px] font-normal text-muted-foreground">+ {formatPrice(s.price)}</span>}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )}

              {!configurable && product.extras && (
                <fieldset className="rounded-2xl bg-card p-2.5 ring-1 ring-border/90">
                  <legend className="sr-only">Dodatki</legend>
                  <div className="flex items-center justify-between gap-2 px-1 pb-2">
                    <span className="text-[13.5px] font-bold">Dodatki</span>
                    <span className="text-[11px] font-medium text-muted-foreground">opcjonalne</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {product.extras.map((extra) => {
                      const checked = extras.includes(extra.id)
                      return (
                        <label
                          key={extra.id}
                          className={cn(
                            'flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] py-1.5 pl-2.5 pr-2 transition-all',
                            checked ? 'border-primary bg-primary/[0.06]' : 'border-border/80 bg-card hover:border-foreground/25 hover:bg-muted/60',
                          )}
                        >
                          <input type="checkbox" checked={checked} onChange={() => toggleExtra(extra.id)} className="peer sr-only" />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="line-clamp-2 text-[12px] font-medium leading-tight">{extra.label}</span>
                            <span className="text-[11px] text-muted-foreground">+ {formatPrice(extra.price)}</span>
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] transition-colors',
                              checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input/80 bg-card',
                            )}
                          >
                            {checked && <Check className="size-3" strokeWidth={3.5} />}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
              )}
            </div>
          ) : (
            <div className="pb-5" />
          )}
        </div>

        <footer
          className={cn(
            'shrink-0 border-t border-border/80 bg-card px-3 pt-2.5 sm:px-5 md:px-6',
            standalone ? 'sticky bottom-0 z-10 pb-2.5' : 'pb-[max(0.7rem,env(safe-area-inset-bottom))]',
          )}
        >
          {summary.length > 0 && (
            <p className="mb-2 line-clamp-1 text-[11px] leading-snug text-muted-foreground">
              <span className="font-bold text-foreground">Twój wybór: </span>
              {summary.join(' · ')}
            </p>
          )}
          <div className="flex items-center gap-2 sm:gap-3">
            <QuantityStepper value={quantity} onChange={setQuantity} label={product.name} size="sm" />
            <button
              type="button"
              onClick={handleAdd}
              className={cn(
                'flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-full pl-4 pr-1.5 text-[13.5px] font-bold text-primary-foreground shadow-lg shadow-primary/25 transition-[background-color,transform] hover:bg-primary/90 active:scale-[0.99] sm:h-[52px] sm:pl-5 sm:text-[15px]',
                missingRequired ? 'bg-primary/75' : 'bg-primary',
              )}
            >
              <span className="min-w-0 truncate">{missingRequired ? modifierGroupTitle(missingRequired) : 'Dodaj do koszyka'}</span>
              <span className="shrink-0 rounded-full bg-white/20 px-3 py-2 tabular-nums leading-none">{formatPrice(unitPrice * quantity)}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

function AllergenStrip({ allergens }: { allergens: string[] }) {
  if (allergens.length === 0) {
    return (
      <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
        <Info className="mt-px size-3 shrink-0" aria-hidden="true" />
        Informację o alergenach uzyskasz u obsługi.
      </p>
    )
  }
  return (
    <div>
      <h3 className="sr-only">Alergeny</h3>
      <ul aria-label="Alergeny" className="flex flex-wrap items-center gap-1">
        <li aria-hidden="true" className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Alergeny
        </li>
        {allergens.map((id) => (
          <li
            key={id}
            className="inline-flex h-6 items-center gap-1 rounded-full bg-amber-50 pl-1.5 pr-2 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200/80"
          >
            <AllergenIcon id={id} className="size-3" />
            {allergenLabel(id)}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function QuantityStepper({
  value,
  onChange,
  label,
  size = 'md',
  min = 1,
}: {
  value: number
  onChange: (v: number) => void
  label: string
  size?: 'sm' | 'md'
  min?: number
}) {
  const btn = size === 'sm' ? 'size-8' : 'size-9'
  return (
    <div className={cn('inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#f5f2ee] ring-1 ring-border', size === 'sm' ? 'p-1' : 'p-1.5')}>
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min && min > 0}
        className={cn('grid place-items-center rounded-full text-foreground transition-colors hover:bg-card disabled:opacity-35', btn)}
      >
        <Minus className="size-4" aria-hidden="true" />
        <span className="sr-only">Zmniejsz ilość: {label}</span>
      </button>
      <span className="w-6 text-center text-sm font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(20, value + 1))}
        className={cn('grid place-items-center rounded-full text-foreground transition-colors hover:bg-card', btn)}
      >
        <Plus className="size-4" aria-hidden="true" />
        <span className="sr-only">Zwiększ ilość: {label}</span>
      </button>
    </div>
  )
}
