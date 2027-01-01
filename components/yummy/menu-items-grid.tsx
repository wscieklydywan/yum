'use client'

import type { Product } from '@/lib/menu'
import { ClubProductRow } from '@/components/club/club-product-row'
import { usePromotions } from '@/lib/use-promotions'
import { cn } from '@/lib/utils'

/**
 * Shared menu item renderer used by both the homepage MenuSection and Yummy Club ClubOrderMenu:
 * 1-column horizontal rows on phones, 2-column horizontal tile grid on tablets and desktop.
 */
export function MenuItemsGrid({
  items,
  keySuffix,
  numbered = false,
  getDisplayIndex,
}: {
  items: Product[]
  keySuffix: string
  compactList?: boolean
  numbered?: boolean
  getDisplayIndex?: (productId: string, fallbackIndex: number) => number
  desktopGridClassName?: string
}) {
  const { promotions, now } = usePromotions()
  const indexFor = (productId: string, fallbackIndex: number) =>
    numbered ? (getDisplayIndex ? getDisplayIndex(productId, fallbackIndex) : fallbackIndex) : undefined

  const single = items.length === 1

  return (
    <ul
      key={`rows-${keySuffix}`}
      className={cn(
        'grid grid-cols-1 overflow-hidden rounded-2xl bg-card ring-1 ring-border/70 lg:rounded-3xl',
        !single && 'sm:grid-cols-2',
      )}
    >
      {items.map((product, index) => {
        const isLastMobile = index === items.length - 1
        const isLastTwoColRow = single ? isLastMobile : index >= items.length - (items.length % 2 === 0 ? 2 : 1)
        return (
          <li
            key={product.id}
            className={cn(
              !isLastMobile && 'border-b border-border/60',
              isLastTwoColRow && 'sm:border-b-0',
              !single && index % 2 === 0 && 'sm:border-r sm:border-border/60',
            )}
          >
            <ClubProductRow
              product={product}
              variant="list"
              index={indexFor(product.id, index)}
              eager={index < 8}
              animationDelay={Math.min(index * 20, 120)}
              promotions={promotions}
              promotionsNow={now}
            />
          </li>
        )
      })}
    </ul>
  )
}
