'use client'

import { useMemo, useRef, useState } from 'react'
import { Leaf, Search, Sparkles, X } from 'lucide-react'
import type { Category, MenuCategory, Product } from '@/lib/menu'
import { useMenu, useMenuCategories } from '@/lib/use-menu'
import { FullMenuDialog } from './full-menu-dialog'
import { MenuCardTrigger } from './menu-card-trigger'
import { MenuItemsGrid } from './menu-items-grid'
import { MenuListRowsSkeleton } from './product-card-skeleton'
import { SectionHeading } from './section-heading'
import { MenuCategoryBar, formatCategoryLabel } from './menu-category-bar'
import { cn } from '@/lib/utils'
import { splitBurgerSections } from '@/lib/menu-summary'

function countLabel(count: number) {
  if (count === 1) return '1 pozycja'
  const lastDigit = count % 10
  const lastTwo = count % 100
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${count} pozycje`
  return `${count} pozycji`
}

export function MenuSection({ initialCategories, initialProducts }: { initialCategories?: MenuCategory[]; initialProducts?: Product[] }) {
  const [selected, setSelected] = useState<Category | null>(null)
  const [query, setQuery] = useState('')
  const [fullMenuOpen, setFullMenuOpen] = useState(false)
  const { products, isLoading: productsLoading } = useMenu({ realtime: true, fallbackData: initialProducts })
  const { categories: allCategories, isLoading: categoriesLoading } = useMenuCategories({ realtime: true, fallbackData: initialCategories })
  const isLoading = productsLoading || categoriesLoading
  // Until products arrive keep the server categories, so the bar and heading don't jump from "Menu" to the real label.
  const categories = useMemo(
    () => (productsLoading ? allCategories : allCategories.filter((category) => products.some((product) => product.category === category.id))),
    [allCategories, products, productsLoading],
  )
  const active = selected ?? categories[0]?.id ?? null
  const searching = query.trim().length > 0

  const categoryItems = useMemo(() => {
    const inCategory = products.filter((p) => p.category === active)
    return [...inCategory.filter((p) => p.pinned), ...inCategory.filter((p) => !p.pinned)]
  }, [active, products])

  const promotedItems = useMemo(
    () => (!searching && active && active === categories[0]?.id
      ? products.filter((p) => p.pinned && p.category !== active)
      : []),
    [active, categories, products, searching],
  )

  const isBurgery = !searching && active === 'burgery'
  const burgerSections = useMemo(
    () => (isBurgery ? splitBurgerSections(categoryItems) : null),
    [categoryItems, isBurgery],
  )
  const burgerIndexById = useMemo(
    () => new Map(categoryItems.map((product, idx) => [product.id, idx])),
    [categoryItems],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) {
      return products.filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
    }
    return categoryItems
  }, [categoryItems, query, products])

  const activeLabel = categories.find((category) => category.id === active)?.label
  const heading = searching ? `Wyniki dla „${query.trim()}”` : activeLabel ? formatCategoryLabel(activeLabel) : 'Menu'
  const resultsKey = `${active}-${query}`
  const barAnchorRef = useRef<HTMLDivElement>(null)

  // When the category bar is pinned, jump back so the new list starts right under it.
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

  const renderCategoryItems = (items: Product[], keySuffix: string, numbered: boolean) => (
    <MenuItemsGrid
      items={items}
      keySuffix={keySuffix}
      numbered={numbered}
      getDisplayIndex={displayNumberFor}
    />
  )

  return (
    <section id="menu" aria-label="Menu Yummy" className="mx-auto max-w-7xl px-3 pb-8 pt-2 sm:px-6 sm:pb-12 md:pb-16 md:pt-12 lg:px-8">
      <div className="hidden md:mb-8 md:block">
        <SectionHeading
          id="menu-title"
          eyebrow="Głodny?"
          title="Nasze menu"
          description="Burgery. Zestawy. Frytki. I wiele więcej - wszystko przygotowywane na bieżąco."
        />
      </div>

      <div ref={barAnchorRef} aria-hidden="true" />
      <MenuCategoryBar
        categories={categories}
        active={searching ? null : active}
        onSelect={selectCategory}
      />

      <div className="mt-4 flex flex-col gap-3 sm:mt-6 md:flex-row md:items-start md:justify-between">
        <div className="flex items-baseline justify-between gap-3 md:justify-start md:pt-2">
          <h3 className="text-xl font-black tracking-tight sm:text-2xl">{heading}</h3>
          <p className={cn('shrink-0 text-xs font-semibold text-muted-foreground sm:text-sm', isLoading && 'invisible')} aria-live="polite">
            {countLabel(visible.length)}
          </p>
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
            {searching && (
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

      {isLoading ? (
        <MenuListRowsSkeleton count={8} className="mt-4 lg:mt-6 lg:rounded-3xl" />
      ) : (
        <>
          {promotedItems.length > 0 && (
            <div className="mt-4 flex flex-col gap-2.5 lg:mt-6 lg:gap-4">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 shrink-0 text-amber-500" aria-hidden="true" />
                  <h4 className="text-sm font-black uppercase tracking-[0.12em] text-foreground/85 sm:text-base">
                    Polecane
                  </h4>
                  <span className="text-xs font-medium text-muted-foreground">wyróżnione z menu</span>
                </div>
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {countLabel(promotedItems.length)}
                </span>
              </div>
              {renderCategoryItems(promotedItems, `${resultsKey}-promoted`, false)}
            </div>
          )}
          {burgerSections && burgerSections.length > 1 ? (
            <div className="mt-4 flex flex-col gap-6 lg:mt-6 lg:gap-8">
              {burgerSections.map((section) => (
                <div key={section.id} className="flex flex-col gap-2.5 lg:gap-4">
                  <div className="flex items-baseline justify-between gap-2 px-0.5">
                    <div className="flex items-center gap-2">
                      {section.id === 'vege' && <Leaf className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />}
                      <h4 className="text-sm font-black uppercase tracking-[0.12em] text-foreground/85 sm:text-base">
                        {section.label}
                      </h4>
                      {section.subtitle && (
                        <span className="text-xs font-medium text-muted-foreground">{section.subtitle}</span>
                      )}
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                      {countLabel(section.items.length)}
                    </span>
                  </div>
                  {renderCategoryItems(section.items, `${resultsKey}-${section.id}`, true)}
                </div>
              ))}
            </div>
          ) : visible.length > 0 ? (
            <div className="mt-4 lg:mt-6">
              {renderCategoryItems(visible, resultsKey, !searching)}
            </div>
          ) : (
            <p className="mt-4 rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground ring-1 ring-border sm:mt-6 sm:p-10">
              Nic nie znaleźliśmy. Spróbuj wpisać „bekon” albo „frytki”.
            </p>
          )}
        </>
      )}
      <FullMenuDialog
        open={fullMenuOpen}
        onOpenChange={setFullMenuOpen}
        initialCategories={categories}
        initialProducts={products}
      />
    </section>
  )
}
