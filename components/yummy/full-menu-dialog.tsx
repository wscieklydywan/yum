'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mutate } from 'swr'
import { Leaf, Plus, Sparkles, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useCart } from '@/components/cart/cart-context'
import { formatPrice, type Category, type MenuCategory, type Product } from '@/lib/menu'
import { hasConfigurator } from '@/lib/menu-config'
import { groupMenuByCategory, isVegeBadge, splitBurgerSections, summarizeMenuProduct } from '@/lib/menu-summary'
import { bestPromotionFor, bundlePromotionFor, discountLabel } from '@/lib/promotions'
import { showAddedToCartToast } from '@/lib/cart-toast'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { useMenu, useMenuCategories } from '@/lib/use-menu'
import { usePromotions } from '@/lib/use-promotions'
import { isPartyBoxMenuProduct } from '@/lib/catering'
import { openBoxChoice } from '@/lib/reservation-events'
import { isViceProduct } from '@/lib/vice'
import { cn } from '@/lib/utils'
import { CategoryAvatar } from './category-avatar'
import { formatCategoryLabel } from './menu-category-bar'
import { VegeLeafMark } from './product-card'

function pluralPositions(count: number) {
  if (count === 1) return 'pozycja'
  const lastDigit = count % 10
  const lastTwo = count % 100
  return lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'pozycje' : 'pozycji'
}

function MenuCardDishRow({
  product,
  displayIndex,
  promotions,
  now,
  onOpen,
  onAdd,
}: {
  product: Product
  displayIndex: number
  promotions: ReturnType<typeof usePromotions>['promotions']
  now: Date | null
  onOpen: (product: Product) => void
  onAdd: (product: Product) => void
}) {
  const vice = isViceProduct(product)
  const { ingredientsText, sauceLabel } = summarizeMenuProduct(product)
  const promotion = now ? bestPromotionFor(promotions, { productId: product.id, category: product.category }, 'online', now) : null
  const bundle = now ? bundlePromotionFor(promotions, { productId: product.id, category: product.category }, 'online', now) : null
  const badgePromotion = bundle ?? promotion
  const hasPriceRange = new Set(product.variants?.map((variant) => variant.price)).size > 1
  const hasOptions = Boolean(product.sizes?.length || product.extras?.length || hasConfigurator(product))
  const promoPrice = promotion
    ? Math.round(product.price * (100 - Number(promotion.discount_percent))) / 100
    : null

  return (
    <li className="group relative flex items-start gap-3 py-3 md:border-b md:border-border/60">
      <span
        aria-hidden="true"
        className="mt-0.5 w-7 shrink-0 font-black tabular-nums leading-none text-sm text-primary sm:text-base"
      >
        {String(displayIndex + 1).padStart(2, '0')}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpen(product)}
            className={cn(
              'text-left text-[15px] font-extrabold leading-tight tracking-tight hover:text-primary focus-visible:outline-none focus-visible:underline',
              vice && 'text-primary',
            )}
          >
            {product.name}
          </button>
          {isVegeBadge(product.badge) && <VegeLeafMark />}
          {product.seasonalLabel && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-px text-[9px] font-extrabold uppercase text-white">
              <Sparkles className="size-2.5" aria-hidden="true" />
              {product.seasonalLabel}
            </span>
          )}
          {product.badge && !isVegeBadge(product.badge) && (
            <span className="rounded-full bg-primary/10 px-1.5 py-px text-[9px] font-extrabold uppercase text-primary">
              {product.badge}
            </span>
          )}
          {badgePromotion && (
            <span className="rounded-full bg-primary px-1.5 py-px text-[9px] font-black text-primary-foreground">
              {discountLabel(badgePromotion)}
            </span>
          )}
        </div>

        {sauceLabel && (
          <p className="mt-1">
            <span className="inline-flex rounded-full bg-primary/[0.08] px-2 py-0.5 text-[10px] font-bold text-primary">
              Sos: {sauceLabel}
            </span>
          </p>
        )}

        {ingredientsText && (
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            {ingredientsText}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-1">
        <div className="text-right tabular-nums">
          {hasPriceRange && <span className="mr-0.5 text-[11px] font-medium text-muted-foreground">od</span>}
          {promoPrice !== null ? (
            <div className="flex flex-col items-end">
              <span className="text-sm font-black text-primary">{formatPrice(promoPrice)}</span>
              <s className="text-[11px] text-muted-foreground">{formatPrice(product.price)}</s>
            </div>
          ) : (
            <span className="text-sm font-black">{formatPrice(product.price)}</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onAdd(product)}
          aria-label={hasOptions ? `Wybierz opcje: ${product.name}` : `Dodaj ${product.name} do koszyka`}
          className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
        >
          <Plus className="size-3.5" strokeWidth={2.75} aria-hidden="true" />
        </button>
      </div>
    </li>
  )
}

export function FullMenuDialog({
  open,
  onOpenChange,
  initialCategories,
  initialProducts,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialCategories?: MenuCategory[]
  initialProducts?: Product[]
}) {
  const { products, refresh } = useMenu({ realtime: true, fallbackData: initialProducts })
  const { categories } = useMenuCategories({ realtime: true, fallbackData: initialCategories })
  const { promotions, now } = usePromotions()
  const { activeProduct, openProduct, addLine, setOpen } = useCart()
  const [activeCategory, setActiveCategory] = useState<Category | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const pillBarRef = useRef<HTMLDivElement>(null)
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({})
  const scrollRafRef = useRef<number | null>(null)
  const programmaticScrollRef = useRef<{ targetTop: number; timer: number } | null>(null)

  const clearProgrammaticScroll = useCallback(() => {
    if (!programmaticScrollRef.current) return
    window.clearTimeout(programmaticScrollRef.current.timer)
    programmaticScrollRef.current = null
  }, [])

  const handleDialogOpenChange = useCallback(
    (next: boolean) => {
      if (!next && activeProduct) return
      onOpenChange(next)
    },
    [activeProduct, onOpenChange],
  )

  useBackButtonClose(open, handleDialogOpenChange)

  useEffect(() => {
    if (!open) {
      clearProgrammaticScroll()
      return
    }
    setActiveCategory(null)
    void refresh()
    void mutate('/api/menu/categories')
  }, [clearProgrammaticScroll, open, refresh])

  useEffect(() => {
    return () => {
      clearProgrammaticScroll()
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current)
      }
    }
  }, [clearProgrammaticScroll])

  const sections = useMemo(() => groupMenuByCategory(categories, products), [categories, products])
  const totalPositions = useMemo(
    () => sections.reduce((sum, section) => sum + section.items.length, 0),
    [sections],
  )
  const currentActive = activeCategory ?? sections[0]?.category.id ?? null

  useEffect(() => {
    if (!open || !currentActive) return
    const bar = pillBarRef.current
    const pill = bar?.querySelector<HTMLElement>(`[data-card-category="${CSS.escape(currentActive)}"]`)
    if (!bar || !pill) return
    const target = pill.offsetLeft - bar.clientWidth / 2 + pill.clientWidth / 2
    bar.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
  }, [currentActive, open])

  const updateActiveOnScroll = useCallback(() => {
    const container = scrollContainerRef.current
    if (!container || sections.length === 0) return

    // Do not overwrite the clicked pill while smooth scrolling across intermediate categories.
    const target = programmaticScrollRef.current
    if (target) {
      if (Math.abs(container.scrollTop - target.targetTop) <= 3) {
        clearProgrammaticScroll()
      }
      return
    }

    if (container.scrollTop <= 8) {
      const firstId = sections[0].category.id
      setActiveCategory((prev) => (prev === firstId ? prev : firstId))
      return
    }

    if (container.scrollTop + container.clientHeight >= container.scrollHeight - 16) {
      const lastId = sections[sections.length - 1].category.id
      setActiveCategory((prev) => (prev === lastId ? prev : lastId))
      return
    }

    const containerTop = container.getBoundingClientRect().top
    let nextId = sections[0].category.id
    for (const { category } of sections) {
      const el = sectionRefs.current[category.id]
      if (!el) continue
      if (el.getBoundingClientRect().top - containerTop <= 72) {
        nextId = category.id
      }
    }
    setActiveCategory((prev) => (prev === nextId ? prev : nextId))
  }, [clearProgrammaticScroll, sections])

  const handleScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null
      updateActiveOnScroll()
    })
  }, [updateActiveOnScroll])

  const jumpToCategory = (categoryId: Category) => {
    setActiveCategory(categoryId)
    clearProgrammaticScroll()
    const section = sectionRefs.current[categoryId]
    const container = scrollContainerRef.current
    if (!section || !container) return
    const containerTop = container.getBoundingClientRect().top
    const sectionTop = section.getBoundingClientRect().top
    const rawTarget = Math.max(0, container.scrollTop + (sectionTop - containerTop) - 16)
    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight)
    const targetTop = Math.min(maxScroll, rawTarget)
    if (Math.abs(container.scrollTop - targetTop) > 2) {
      const timer = window.setTimeout(() => {
        programmaticScrollRef.current = null
      }, 1500)
      programmaticScrollRef.current = { targetTop, timer }
      container.scrollTo({ top: targetTop, behavior: 'smooth' })
    }
  }

  const handleOpenProduct = (product: Product) => {
    if (isPartyBoxMenuProduct(product)) {
      openBoxChoice({ slug: 'party-box', product })
      return
    }
    openProduct(product)
  }

  const handleQuickAdd = (product: Product) => {
    if (isPartyBoxMenuProduct(product)) {
      openBoxChoice({ slug: 'party-box', product })
      return
    }
    const hasOptions = Boolean(product.sizes?.length || product.extras?.length || hasConfigurator(product))
    if (hasOptions) {
      openProduct(product)
      return
    }
    addLine({
      productId: product.id,
      name: product.name,
      image: product.image,
      unitPrice: product.price,
      quantity: 1,
      details: product.variantLabel ? [product.variantLabel] : [],
      category: product.category,
    })
    showAddedToCartToast({
      name: product.name,
      onOpenCart: () => {
        onOpenChange(false)
        setOpen(true)
      },
    })
  }

  return (
    <Dialog open={open} modal={!activeProduct} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="inset-0 top-0 left-0 flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[88dvh] sm:w-[calc(100%-3rem)] sm:max-w-5xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border/80 sm:shadow-2xl"
      >
        <div className="shrink-0 border-b border-border/70 bg-card/95 backdrop-blur-md">
          <div className="flex items-start justify-between gap-3 px-4 pb-2.5 pt-3.5 sm:px-6 sm:pt-5">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Aktualna karta menu
              </div>
              <DialogTitle className="mt-1 text-xl font-black tracking-tight sm:text-2xl">
                Karta menu - Yummy Rybnik
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                {`${totalPositions} ${pluralPositions(totalPositions)} w ${sections.length} kategoriach - numery odpowiadają pozycjom w aplikacji.`}
              </DialogDescription>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Zamknij kartę menu"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-muted/70 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          <div
            ref={pillBarRef}
            role="navigation"
            aria-label="Szybki skok do kategorii"
            className="flex gap-1.5 overflow-x-auto px-4 pb-3 pt-0.5 [scrollbar-width:none] sm:gap-2 sm:px-6 [&::-webkit-scrollbar]:hidden"
          >
            {sections.map(({ category }, catIdx) => {
              const selected = currentActive === category.id
              return (
                <button
                  key={category.id}
                  type="button"
                  data-card-category={category.id}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => jumpToCategory(category.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border py-1 pl-1 pr-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                      : 'border-border/80 bg-background text-foreground/85 hover:border-primary/35',
                  )}
                >
                  <CategoryAvatar category={category} active={selected} size="sm" tone="solid" />
                  <span className={cn('tabular-nums opacity-70', selected && 'opacity-90')}>{catIdx + 1}.</span>
                  <span>{formatCategoryLabel(category.label)}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onWheel={clearProgrammaticScroll}
          onTouchStart={clearProgrammaticScroll}
          className="relative flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-7"
        >
          {sections.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              Brak aktywnych pozycji w karcie menu.
            </p>
          ) : (
            <div className="mx-auto flex max-w-4xl flex-col gap-8">
              {sections.map(({ category, items }, catIdx) => {
                const subSections = category.id === 'burgery' ? splitBurgerSections(items) : null
                const indexById = new Map(items.map((item, idx) => [item.id, idx]))

                return (
                  <section
                    key={category.id}
                    ref={(el) => { sectionRefs.current[category.id] = el }}
                    aria-labelledby={`menu-card-cat-${category.id}`}
                    className="scroll-mt-4"
                  >
                    <header className="flex items-center justify-between gap-3 border-b-2 border-primary/20 pb-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CategoryAvatar category={category} active={false} size="sm" tone="soft" />
                        <h3 id={`menu-card-cat-${category.id}`} className="truncate text-lg font-black tracking-tight sm:text-xl">
                          <span className="mr-1.5 tabular-nums text-primary">{`${String(catIdx + 1).padStart(2, '0')}.`}</span>
                          {formatCategoryLabel(category.label)}
                        </h3>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground tabular-nums">
                        {`${items.length} ${pluralPositions(items.length)}`}
                      </span>
                    </header>

                    {subSections && subSections.length > 1 ? (
                      <div className="mt-4 flex flex-col gap-5">
                        {subSections.map((sub) => (
                          <div key={sub.id}>
                            <div className="flex items-baseline justify-between gap-2 pb-1">
                              <div className="flex items-center gap-1.5">
                                {sub.id === 'vege' && <Leaf className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />}
                                <h4 className="text-xs font-black uppercase tracking-[0.12em] text-foreground/80">
                                  {sub.label}
                                </h4>
                                {sub.subtitle && (
                                  <span className="text-[11px] font-medium text-muted-foreground">{sub.subtitle}</span>
                                )}
                              </div>
                              <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                                {`${sub.items.length} ${pluralPositions(sub.items.length)}`}
                              </span>
                            </div>
                            <ol className="grid grid-cols-1 divide-y divide-border/60 md:grid-cols-2 md:gap-x-8 md:divide-y-0">
                              {sub.items.map((product, idx) => (
                                <MenuCardDishRow
                                  key={product.id}
                                  product={product}
                                  displayIndex={indexById.get(product.id) ?? idx}
                                  promotions={promotions}
                                  now={now}
                                  onOpen={handleOpenProduct}
                                  onAdd={handleQuickAdd}
                                />
                              ))}
                            </ol>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <ol className="mt-1 grid grid-cols-1 divide-y divide-border/60 md:grid-cols-2 md:gap-x-8 md:divide-y-0">
                        {items.map((product, index) => (
                          <MenuCardDishRow
                            key={product.id}
                            product={product}
                            displayIndex={index}
                            promotions={promotions}
                            now={now}
                            onOpen={handleOpenProduct}
                            onAdd={handleQuickAdd}
                          />
                        ))}
                      </ol>
                    )}
                  </section>
                )
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
