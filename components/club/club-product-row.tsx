'use client'

import { memo, useState } from 'react'
import Image from 'next/image'
import { Plus, Sparkles, UtensilsCrossed } from 'lucide-react'
import { useCart } from '@/components/cart/cart-context'
import { formatPrice, type Product } from '@/lib/menu'
import { hasConfigurator } from '@/lib/menu-config'
import { isVegeBadge, summarizeMenuProduct } from '@/lib/menu-summary'
import { bestPromotionFor, bundlePromotionFor, discountLabel, type Promotion } from '@/lib/promotions'
import { showAddedToCartToast } from '@/lib/cart-toast'
import { cn } from '@/lib/utils'
import { isViceProduct } from '@/lib/vice'
import { isPartyBoxMenuProduct } from '@/lib/catering'
import { openBoxChoice } from '@/lib/reservation-events'
import { ProductPhoto } from '@/components/yummy/product-photo'
import { VegeLeafMark } from '@/components/yummy/product-card'

export const ClubProductRow = memo(function ClubProductRow({
  product,
  animationDelay,
  eager = false,
  variant = 'card',
  index,
  promotions,
  promotionsNow,
}: {
  product: Product
  animationDelay?: number
  eager?: boolean
  variant?: 'card' | 'list'
  index?: number
  promotions: Promotion[]
  promotionsNow: Date | null
}) {
  const { openProduct, addLine, setOpen } = useCart()
  const [imageFailed, setImageFailed] = useState(false)
  const promotion = promotionsNow ? bestPromotionFor(promotions, { productId: product.id, category: product.category }, 'online', promotionsNow) : null
  const bundle = promotionsNow ? bundlePromotionFor(promotions, { productId: product.id, category: product.category }, 'online', promotionsNow) : null
  const badgePromotion = bundle ?? promotion
  const hasOptions = Boolean(product.sizes?.length || product.extras?.length || hasConfigurator(product))
  const hasPriceRange = new Set(product.variants?.map((variant) => variant.price)).size > 1
  const { ingredientsText, sauceLabel } = summarizeMenuProduct(product)
  const isList = variant === 'list'

  function handleOpen() {
    if (isPartyBoxMenuProduct(product)) {
      openBoxChoice({ slug: 'party-box', product })
      return
    }
    openProduct(product)
  }

  function handleAdd() {
    if (isPartyBoxMenuProduct(product)) {
      openBoxChoice({ slug: 'party-box', product })
      return
    }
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
    showAddedToCartToast({ name: product.name, onOpenCart: () => setOpen(true) })
  }

  const vice = isViceProduct(product)
  const isVege = isVegeBadge(product.badge)

  return (
    <article
      className={cn(
        'group relative flex min-w-0 transition-colors duration-200',
        isList
          ? cn(
              'h-full items-start gap-3.5 px-3.5 py-3 sm:gap-4 sm:px-5 sm:py-3.5',
              vice
                ? 'bg-gradient-to-r from-[#2a0f3d] via-[#1a0b24] to-[#12071a] text-white'
                : 'hover:bg-cream/55',
            )
          : cn(
              'items-center gap-3 rounded-3xl p-3 sm:flex-col sm:items-stretch sm:gap-4 sm:p-4',
              vice
                ? 'bg-gradient-to-br from-[#2a0f3d] via-[#1a0b24] to-[#12071a] text-white ring-1 ring-[#ff6fa8]/70 shadow-lg shadow-[#ff6fa8]/20'
                : 'bg-card ring-1 ring-border/70 hover:ring-primary/25 hover:shadow-sm',
            ),
        animationDelay !== undefined && 'menu-card-enter',
      )}
      style={animationDelay === undefined ? undefined : { animationDelay: `${animationDelay}ms` }}
    >
      {isList && index !== undefined && (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute right-3.5 top-2.5 select-none font-black tabular-nums leading-none tracking-tight text-[1.5rem] sm:right-4 sm:top-3 sm:text-[1.75rem]',
            vice ? 'text-white/[0.12]' : 'text-foreground/[0.075]',
          )}
        >
          {String(index + 1).padStart(2, '0')}
        </span>
      )}

      <div
        className={cn(
          'relative shrink-0 overflow-hidden',
          isList
            ? 'size-[4.5rem] rounded-xl sm:size-[4.75rem] sm:rounded-2xl'
            : 'aspect-square w-[5.25rem] self-center rounded-2xl sm:aspect-[16/9] sm:w-full',
          vice ? 'bg-black/30' : 'bg-cream',
        )}
      >
        {product.image && !imageFailed ? (
          vice ? (
            <Image
              src={product.image}
              alt=""
              fill
              loading={eager ? 'eager' : undefined}
              sizes={isList ? '80px' : '(min-width: 1280px) 320px, (min-width: 1024px) 360px, (min-width: 640px) 45vw, 84px'}
              onError={() => setImageFailed(true)}
              className="scale-[0.92] object-contain transition-transform duration-500 group-hover:scale-[0.97]"
            />
          ) : (
            <ProductPhoto
              src={product.image}
              alt=""
              loading={eager ? 'eager' : undefined}
              sizes={isList ? '80px' : '(min-width: 1280px) 320px, (min-width: 1024px) 360px, (min-width: 640px) 45vw, 84px'}
              onError={() => setImageFailed(true)}
              className="transition-transform duration-500 group-hover:scale-[1.04]"
            />
          )
        ) : (
          <span aria-hidden="true" className={cn('grid size-full place-items-center', vice ? 'text-white/40' : 'text-muted-foreground/45')}>
            <UtensilsCrossed className={isList ? 'size-6' : 'size-7 sm:size-9'} strokeWidth={1.6} />
          </span>
        )}
        {badgePromotion && (
          <span className="absolute left-1 top-1 rounded-full bg-primary px-1.5 py-px text-[9px] font-black text-primary-foreground shadow-sm sm:text-[10px]">
            {discountLabel(badgePromotion)}
          </span>
        )}
      </div>

      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          isList ? 'min-h-[4.5rem] justify-between sm:min-h-[4.75rem]' : 'self-stretch py-0.5 pr-0.5 sm:min-h-32',
        )}
      >
        <div className={cn(isList && index !== undefined && 'pr-11 sm:pr-12')}>
          {(vice || product.seasonalLabel || (product.badge && !isVege)) && (
            <div className="mb-0.5 flex flex-wrap items-center gap-1">
              {vice && <span className="text-[8px] font-black uppercase tracking-[0.18em] text-[#ffd166] sm:text-[9px]">Grand Theft Yummy VI</span>}
              {product.seasonalLabel && (
                <span className="inline-flex max-w-full items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-px text-[8px] font-extrabold uppercase tracking-wide text-white sm:text-[10px]">
                  <Sparkles className="size-2 shrink-0" aria-hidden="true" />
                  <span className="truncate">{product.seasonalLabel}</span>
                </span>
              )}
              {product.badge && !isVege && (
                <span className="inline-flex max-w-full items-center gap-0.5 rounded-full bg-primary/10 px-1.5 py-px text-[8px] font-extrabold uppercase tracking-wide text-primary sm:text-[10px]">
                  <span className="truncate">{product.badge}</span>
                </span>
              )}
            </div>
          )}
          <h3
            className={cn(
              'min-w-0 font-black leading-tight tracking-tight',
              isList ? 'text-[15px] sm:text-base' : 'line-clamp-2 text-[17px] font-extrabold leading-[1.15] sm:text-xl',
              vice && 'bg-gradient-to-r from-[#ff6fa8] via-[#ff8a3d] to-[#ffd166] bg-clip-text font-black uppercase italic text-transparent',
            )}
          >
            <button
              type="button"
              onClick={handleOpen}
              className={cn(
                'text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary',
                isList ? 'after:rounded-none' : 'after:rounded-[1.75rem]',
              )}
            >
              <span>{product.name}</span>
              {isVege && <VegeLeafMark className="ml-1.5 -translate-y-0.5" />}
            </button>
          </h3>
          {sauceLabel && (
            <div className="mt-1 flex items-center">
              <span
                className={cn(
                  'inline-flex max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-bold',
                  vice ? 'bg-white/10 text-[#ffd166]' : 'bg-primary/[0.08] text-primary',
                )}
              >
                Sos: {sauceLabel}
              </span>
            </div>
          )}
          {ingredientsText && (
            <p className={cn('mt-1 text-xs leading-[1.4]', !isList && 'line-clamp-2', vice ? 'text-white/65' : 'text-muted-foreground')}>
              {ingredientsText}
            </p>
          )}
        </div>

        <div className={cn('flex items-center justify-between gap-2', isList ? 'mt-2' : 'mt-auto pt-1.5')}>
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums [&>span]:whitespace-nowrap [&>s]:whitespace-nowrap">
            {hasPriceRange && <span className={cn('text-xs font-semibold', vice ? 'text-white/60' : 'text-muted-foreground')}>od</span>}
            {promotion ? (
              <>
                <span className={cn('font-extrabold tracking-tight text-primary', isList ? 'text-[15px] sm:text-base' : 'text-base sm:text-lg')}>
                  {formatPrice(Math.round(product.price * (100 - Number(promotion.discount_percent))) / 100)}
                </span>
                <s className={cn('text-xs font-medium', vice ? 'text-white/50' : 'text-muted-foreground')}>
                  <span className="sr-only">Cena regularna </span>
                  {formatPrice(product.price)}
                </s>
              </>
            ) : (
              <span className={cn('font-extrabold tracking-tight', isList ? 'text-[15px] sm:text-base' : 'text-base sm:text-lg')}>{formatPrice(product.price)}</span>
            )}
          </p>
          <button
            type="button"
            onClick={handleAdd}
            className={cn(
              'relative z-10 grid shrink-0 place-items-center rounded-full transition-transform hover:scale-105 active:scale-95',
              isList ? 'size-8 sm:size-9' : 'size-11',
              vice ? 'bg-gradient-to-br from-[#ff6fa8] to-[#ff8a3d] text-white shadow-[#ff6fa8]/40' : 'bg-primary text-primary-foreground shadow-primary/30',
            )}
          >
            <Plus className={isList ? 'size-4' : 'size-5'} strokeWidth={2.75} aria-hidden="true" />
            <span className="sr-only">{hasOptions ? `Wybierz opcje: ${product.name}` : `Dodaj ${product.name} do koszyka`}</span>
          </button>
        </div>
      </div>
    </article>
  )
})
