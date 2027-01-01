'use client'

import Link from 'next/link'
import { ChevronLeft, ShoppingBag } from 'lucide-react'
import { Logo } from '@/components/yummy/logo'
import { FestiveLogoFrame } from '@/components/yummy/header-festive-decor'
import { useCart } from '@/components/cart/cart-context'
import { ClubCateringBar } from './club-catering-bar'

export function ClubPageHeader({
  isMember = false,
  inMemberArea = false,
  backHref = '/',
  showCart = isMember,
  showCateringBar = true,
}: {
  isMember?: boolean
  inMemberArea?: boolean
  backHref?: string
  showCart?: boolean
  showCateringBar?: boolean
}) {
  const { count, setOpen } = useCart()
  const cartClass = 'relative grid size-10 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 sm:size-11'

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      {showCateringBar && <ClubCateringBar inMemberArea={inMemberArea} />}
      <div className={`relative mx-auto flex h-14 w-full items-center justify-between gap-2 px-4 sm:h-16 sm:px-6 lg:px-8 ${isMember ? 'max-w-[1440px]' : 'max-w-6xl'}`}>
        <Link
          href={backHref}
          aria-label={backHref === '/' ? 'Wróć na stronę główną' : 'Wróć do Yummy Club'}
          className={`grid size-10 place-items-center rounded-full bg-card ring-1 ring-border transition-colors hover:bg-muted ${backHref === '/' ? 'standalone:hidden ' : ''}sm:size-11 ${isMember ? 'lg:hidden' : ''}`}
        >
          <ChevronLeft className="size-4 sm:size-5" aria-hidden="true" />
        </Link>

        <Link href="/" aria-label="Yummy - strona główna" className={`absolute left-1/2 flex items-center gap-3 -translate-x-1/2 ${isMember ? 'lg:static lg:order-first lg:translate-x-0' : ''}`}>
          <FestiveLogoFrame>
            <Logo priority className="h-9 sm:h-11" />
          </FestiveLogoFrame>
          {isMember && <span className="hidden border-l border-border pl-3 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground sm:block">Club</span>}
        </Link>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-4">
          {isMember && <span className="hidden text-xs text-muted-foreground lg:block">Good burgers. Better days.</span>}
          {showCart ? (
            <button type="button" onClick={() => setOpen(true)} aria-label={`Otwórz koszyk, ${count} ${count === 1 ? 'produkt' : 'produktów'}`} className={cartClass}>
              <ShoppingBag className="size-3.5 sm:size-4" aria-hidden="true" />
              {count > 0 && <span className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-[#f5b936] px-1 text-[9px] font-black leading-4 text-[#17110d]">{count > 99 ? '99+' : count}</span>}
            </button>
          ) : (
            <Link href="/#menu" aria-label="Przejdź do menu i koszyka" className={`${cartClass} standalone:hidden`}>
              <ShoppingBag className="size-3.5 sm:size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
