'use client'

import { useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { Category, MenuCategory, Product } from '@/lib/menu'
import { useMenu, useMenuCategories } from '@/lib/use-menu'
import { ClubProductRow } from '@/components/club/club-product-row'
import { ProductCard } from './product-card'
import { ProductGridSkeleton } from './product-card-skeleton'
import { SectionHeading } from './section-heading'
import { MenuCategoryBar, formatCategoryLabel } from './menu-category-bar'
import { cn } from '@/lib/utils'
import { isCompactMenuCategory } from '@/lib/menu-summary'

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
  const { products, isLoading: productsLoading } = useMenu({ fallbackData: initialProducts })
  const { categories: allCategories, isLoading: categoriesLoading } = useMenuCategories({ fallbackData: initialCategories })
  const isLoading = productsLoading || categoriesLoading
  // Until products arrive keep the server categories, so the bar and heading don't jump from "Menu" to the real label.
  const categories = useMemo(
    () => (productsLoading ? allCategories : allCategories.filter((category) => products.some((product) => product.category === category.id))),
    [allCategories, products, productsLoading],
  )
  const active = selected ?? categories[0]?.id ?? null
  const searching = query.trim().length > 0

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) {
      return products.filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
    }
    const pinned = products.filter((p) => p.pinned)
    return [...pinned, ...products.filter((p) => p.category === active && !p.pinned)]
  }, [active, query, products])

  const activeLabel = categories.find((category) => category.id === active)?.label
  const heading = searching ? `Wyniki dla „${query.trim()}”` : activeLabel ? formatCategoryLabel(activeLabel) : 'Menu'
  const resultsKey = `${active}-${query}`
  const compactDesktopList = !searching && isCompactMenuCategory(active)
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
        onSelect={(id) => {
          setSelected(id)
          setQuery('')
          scrollToListStart()
        }}
      />

      <div className="mt-4 flex flex-col gap-3 sm:mt-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-baseline justify-between gap-3 md:justify-start">
          <h3 className="text-xl font-black tracking-tight sm:text-2xl">{heading}</h3>
          <p className={cn('shrink-0 text-xs font-semibold text-muted-foreground sm:text-sm', isLoading && 'invisible')} aria-live="polite">
            {countLabel(visible.length)}
          </p>
        </div>
        <label className="relative block md:w-80">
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
      </div>

      {isLoading ? (
        <>
          <ProductGridSkeleton count={4} className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:hidden" />
          <ProductGridSkeleton count={8} className="mt-6 hidden gap-6 lg:grid lg:grid-cols-3 xl:grid-cols-4" />
        </>
      ) : visible.length > 0 ? (
        <>
          <ul
            key={`rows-${resultsKey}`}
            className="mt-4 grid grid-cols-1 overflow-hidden rounded-2xl bg-card ring-1 ring-border/70 sm:grid-cols-2 lg:hidden"
          >
            {visible.map((product, index) => {
              const isLastMobile = index === visible.length - 1
              const isLastTwoColRow = index >= visible.length - (visible.length % 2 === 0 ? 2 : 1)
              return (
                <li
                  key={product.id}
                  className={cn(
                    !isLastMobile && 'border-b border-border/60',
                    isLastTwoColRow && 'sm:border-b-0',
                    index % 2 === 0 && 'sm:border-r sm:border-border/60',
                  )}
                >
                  <ClubProductRow product={product} variant="list" index={index} eager={index < 6} animationDelay={Math.min(index * 24, 120)} />
                </li>
              )
            })}
          </ul>
          {compactDesktopList ? (
            <ul
              key={`desktop-list-${resultsKey}`}
              className="mt-6 hidden overflow-hidden rounded-3xl bg-card ring-1 ring-border/70 lg:grid lg:grid-cols-2"
            >
              {visible.map((product, index) => {
                const isLastDesktopRow = index >= visible.length - (visible.length % 2 === 0 ? 2 : 1)
                return (
                  <li
                    key={product.id}
                    className={cn(
                      !isLastDesktopRow && 'border-b border-border/60',
                      index % 2 === 0 && 'border-r border-border/60',
                    )}
                  >
                    <ClubProductRow product={product} variant="list" index={index} eager={index < 8} animationDelay={Math.min(index * 20, 120)} />
                  </li>
                )
              })}
            </ul>
          ) : (
            <div key={`grid-${resultsKey}`} className="mt-6 hidden gap-6 lg:grid lg:grid-cols-3 xl:grid-cols-4">
              {visible.map((product, index) => (
                <ProductCard key={product.id} product={product} eager={index < 8} animationDelay={Math.min(index * 24, 120)} />
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="mt-4 rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground ring-1 ring-border sm:mt-6 sm:p-10">
          Nic nie znaleźliśmy. Spróbuj wpisać „bekon” albo „frytki”.
        </p>
      )}
    </section>
  )
}
