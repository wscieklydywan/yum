'use client'

import { useMemo, useRef, useState } from 'react'
import { mutate } from 'swr'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { ArrowRight, Leaf, PackageCheck, Search, Sparkles, X } from 'lucide-react'
import { openClubCatering } from '@/lib/club-events'
import type { Category, Product } from '@/lib/menu'
import { useMenu, useMenuCategories } from '@/lib/use-menu'
import { cn } from '@/lib/utils'
import { FullMenuDialog } from '@/components/yummy/full-menu-dialog'
import { MenuCardTrigger } from '@/components/yummy/menu-card-trigger'
import { MenuCategoryBar, formatCategoryLabel } from '@/components/yummy/menu-category-bar'
import { MenuItemsGrid } from '@/components/yummy/menu-items-grid'
import { MenuListRowsSkeleton } from '@/components/yummy/product-card-skeleton'
import { splitBurgerSections } from '@/lib/menu-summary'
import { ClubSectionHeader } from './club-section-header'

function pluralItems(count: number) {
  if (count === 1) return 'pozycja'
  const lastDigit = count % 10
  const lastTwo = count % 100
  return lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'pozycje' : 'pozycji'
}

export function ClubOrderMenu() {
  const [selected, setSelected] = useState<Category | null>(null)
  const [query, setQuery] = useState('')
  const [fullMenuOpen, setFullMenuOpen] = useState(false)
  const { products, isLoading: productsLoading, error: productsError } = useMenu({ realtime: true })
  const { categories: allCategories, isLoading: categoriesLoading, error: categoriesError } = useMenuCategories({ realtime: true })
  const loadError = productsError || categoriesError
  const categories = useMemo(
    () => allCategories.filter((category) => products.some((product) => product.category === category.id)),
    [allCategories, products],
  )
  const active = selected ?? categories[0]?.id ?? ''
  const searchTerm = query.trim().toLocaleLowerCase('pl-PL')
  const categoryItems = useMemo(() => {
    const inCategory = products.filter((product) => product.category === active)
    return [...inCategory.filter((product) => product.pinned), ...inCategory.filter((product) => !product.pinned)]
  }, [active, products])
  const promotedItems = useMemo(
    () => (!searchTerm && active && active === categories[0]?.id
      ? products.filter((product) => product.pinned && product.category !== active)
      : []),
    [active, categories, products, searchTerm],
  )
  const isBurgery = !searchTerm && active === 'burgery'
  const burgerSections = useMemo(
    () => (isBurgery ? splitBurgerSections(categoryItems) : null),
    [categoryItems, isBurgery],
  )
  const burgerIndexById = useMemo(
    () => new Map(categoryItems.map((product, idx) => [product.id, idx])),
    [categoryItems],
  )
  const visible = useMemo(
    () => (searchTerm
      ? products.filter((product) => `${product.name} ${product.description}`.toLocaleLowerCase('pl-PL').includes(searchTerm))
      : categoryItems),
    [categoryItems, products, searchTerm],
  )
  const isLoading = productsLoading || categoriesLoading
  const activeLabel = categories.find((category) => category.id === active)?.label
  const heading = searchTerm
    ? `Wyniki dla „${query.trim()}”`
    : activeLabel
      ? formatCategoryLabel(activeLabel)
      : 'Menu'
  const barAnchorRef = useRef<HTMLDivElement>(null)

  const scrollToListStart = () => {
    const anchor = barAnchorRef.current
    const bar = anchor?.nextElementSibling
    if (!anchor || !(bar instanceof HTMLElement)) return
    const stickyTop = Number.parseFloat(getComputedStyle(bar).top) || 0
    const anchorTop = anchor.getBoundingClientRect().top
    if (anchorTop >= stickyTop - 1) return
    window.scrollTo({ top: window.scrollY + anchorTop - stickyTop, behavior: 'instant' })
  }

  const selectCategory = (id: Category) => {
    setSelected(id)
    setQuery('')
    scrollToListStart()
  }

  const displayNumberFor = (productId: string, fallbackIndex: number) =>
    isBurgery ? (burgerIndexById.get(productId) ?? fallbackIndex) : fallbackIndex

  const renderClubItems = (items: Product[], keySuffix: string, numbered: boolean) => (
    <MenuItemsGrid
      items={items}
      keySuffix={`club-${keySuffix}`}
      numbered={numbered}
      getDisplayIndex={displayNumberFor}
    />
  )

  return (
    <section aria-labelledby="club-order-title" className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <div id="club-order-menu-anchor" className="scroll-mt-[calc(6rem+env(safe-area-inset-top))] sm:scroll-mt-[calc(6.5rem+env(safe-area-inset-top))]">
        <ClubSectionHeader
          id="club-order-title"
          eyebrow="Świeżo z naszej kuchni"
          title="Na co masz ochotę?"
          description="Wybierz coś pysznego i zbieraj Stars za zamówienia."
        />
      </div>

      <div className="-mx-1 flex flex-col gap-4 sm:mx-0 sm:gap-5">
        <div ref={barAnchorRef} aria-hidden="true" />
        {categoriesLoading ? (
          <div className="-mx-3 flex gap-2 overflow-hidden border-b border-border/60 px-3 py-2.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0" aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-9 w-28 shrink-0 rounded-full" />
            ))}
          </div>
        ) : (
          <MenuCategoryBar
            categories={categories}
            active={searchTerm ? null : active || null}
            stickyClassName="sticky top-[calc(5.5rem+env(safe-area-inset-top))] z-30 -mx-3 sm:top-[calc(6rem+env(safe-area-inset-top))] sm:-mx-6 lg:mx-0 lg:rounded-b-2xl"
            onSelect={selectCategory}
          />
        )}

        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="flex items-baseline justify-between gap-3 md:justify-start md:pt-2">
            <h2 className="min-w-0 break-words text-xl font-black tracking-tight sm:text-2xl">{heading}</h2>
            <span className={cn('shrink-0 text-xs font-semibold text-muted-foreground sm:text-sm', isLoading && 'invisible')} aria-live="polite">
              {`${visible.length} ${pluralItems(visible.length)}`}
            </span>
          </div>

          <div className="flex flex-col gap-2 md:w-80">
            <label className="relative block w-full">
              <span className="sr-only">Szukaj w menu</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Szukaj w menu…"
                className="h-10 w-full rounded-full bg-card pl-10 pr-10 text-sm outline-none ring-1 ring-border transition-shadow placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" aria-hidden="true" />
                  <span className="sr-only">Wyczyść wyszukiwanie</span>
                </button>
              )}
            </label>
            <MenuCardTrigger totalCount={products.length} onClick={() => setFullMenuOpen(true)} className="self-start md:self-end" />
          </div>
        </div>

      {loadError ? (
        <Alert variant="destructive" className="rounded-2xl p-5">
          <AlertTitle>Nie udało się wczytać menu</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>Sprawdź połączenie i spróbuj ponownie. Twoje produkty w koszyku są bez zmian.</p>
            <Button variant="outline" size="lg" onClick={() => { void mutate('/api/menu/catalog'); void mutate('/api/menu/categories') }} className="min-h-11 rounded-full">Spróbuj ponownie</Button>
          </AlertDescription>
        </Alert>
      ) : isLoading ? (
        <MenuListRowsSkeleton count={8} className="lg:rounded-3xl" />
      ) : (
        <div className="flex flex-col gap-6 lg:gap-8">
          {promotedItems.length > 0 && (
            <div className="flex flex-col gap-2.5 lg:gap-4">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 shrink-0 text-amber-500" aria-hidden="true" />
                  <h3 className="text-sm font-black uppercase tracking-[0.12em] text-foreground/85 sm:text-base">
                    Polecane
                  </h3>
                  <span className="text-xs font-medium text-muted-foreground">wyróżnione z menu</span>
                </div>
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {`${promotedItems.length} ${pluralItems(promotedItems.length)}`}
                </span>
              </div>
              {renderClubItems(promotedItems, `${active}-promoted`, false)}
            </div>
          )}
          {burgerSections && burgerSections.length > 1 ? (
            burgerSections.map((section) => (
              <div key={section.id} className="flex flex-col gap-2.5 lg:gap-4">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <div className="flex items-center gap-2">
                    {section.id === 'vege' && <Leaf className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />}
                    <h3 className="text-sm font-black uppercase tracking-[0.12em] text-foreground/85 sm:text-base">
                      {section.label}
                    </h3>
                    {section.subtitle && (
                      <span className="text-xs font-medium text-muted-foreground">{section.subtitle}</span>
                    )}
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                    {`${section.items.length} ${pluralItems(section.items.length)}`}
                  </span>
                </div>
                {renderClubItems(section.items, `${active}-${section.id}`, true)}
              </div>
            ))
          ) : visible.length ? (
            renderClubItems(visible, `${active}-${searchTerm}`, !searchTerm)
          ) : (
            <Empty className="rounded-3xl border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon"><Search aria-hidden="true" /></EmptyMedia>
                <EmptyTitle>{searchTerm ? 'Nie znaleźliśmy takiej pozycji' : 'Tutaj jeszcze coś się gotuje'}</EmptyTitle>
                <EmptyDescription>{searchTerm ? 'Spróbuj innej nazwy lub wróć do wszystkich kategorii.' : 'W tej kategorii nie ma teraz dostępnych pozycji. Zajrzyj do pozostałych.'}</EmptyDescription>
              </EmptyHeader>
              {searchTerm && <EmptyContent><Button variant="outline" size="lg" onClick={() => setQuery('')} className="min-h-11 rounded-full">Wróć do menu</Button></EmptyContent>}
            </Empty>
          )}
        </div>
      )}
      </div>

      <div className="mt-2 flex flex-col gap-3 rounded-3xl bg-card p-4 ring-1 ring-border/70 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <PackageCheck className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight sm:text-base">Impreza, urodziny albo spotkanie?</p>
            <p className="text-xs text-muted-foreground">Zamów Party Box na dziś lub zarezerwuj catering na inny termin.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={openClubCatering}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 sm:text-sm"
        >
          <span>Zobacz catering</span>
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <FullMenuDialog
        open={fullMenuOpen}
        onOpenChange={setFullMenuOpen}
        initialCategories={categories}
        initialProducts={products}
      />
    </section>
  )
}
