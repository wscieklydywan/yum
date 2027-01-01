'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, CalendarDays, Loader2, ShoppingBag, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useCart } from '@/components/cart/cart-context'
import { PARTY_BOX_MENU_PRODUCT_ID, firstActivePackage, formatPln, getPackage, isPackageAvailable, isSylwesterSeason } from '@/lib/catering'
import { useCateringPackages } from '@/lib/use-catering-packages'
import type { Product } from '@/lib/menu'
import { useMenu } from '@/lib/use-menu'
import { OPEN_BOX_CHOICE_EVENT, openReservation, type OpenBoxChoiceDetail } from '@/lib/reservation-events'
import { useBackButtonClose } from '@/lib/use-back-button-close'

export function BoxRouteDialog() {
  const { openProduct } = useCart()
  const { products } = useMenu()
  const [open, setOpen] = useState(false)
  const [slug, setSlug] = useState('party-box')
  const [menuProduct, setMenuProduct] = useState<Product | null>(null)
  const [loadingToday, setLoadingToday] = useState(false)

  const livePackages = useCateringPackages()
  const pkg = getPackage(slug, livePackages) ?? firstActivePackage(livePackages) ?? livePackages[0]
  const sylwesterActive = isSylwesterSeason()

  useBackButtonClose(open, setOpen)

  useEffect(() => {
    function handleChoice(event: Event) {
      const detail = (event as CustomEvent<OpenBoxChoiceDetail>).detail ?? {}
      const target = detail.slug ? getPackage(detail.slug, livePackages) : undefined
      if (target && !isPackageAvailable(target)) {
        toast.info('Ten zestaw będzie wkrótce dostępny.')
        return
      }
      if (target && target.group === 'business') {
        openReservation({ slug: target.slug, occasion: 'firma' })
        return
      }
      setSlug(target?.slug ?? firstActivePackage(livePackages, 'party')?.slug ?? 'party-box')
      setMenuProduct(detail.product ?? null)
      setOpen(true)
    }

    window.addEventListener(OPEN_BOX_CHOICE_EVENT, handleChoice)
    return () => window.removeEventListener(OPEN_BOX_CHOICE_EVENT, handleChoice)
  }, [livePackages])

  async function handleOrderToday() {
    if (menuProduct) {
      setOpen(false)
      openProduct(menuProduct)
      return
    }
    const cached = products.find((p) => p.id === PARTY_BOX_MENU_PRODUCT_ID || p.category === 'party-box')
    if (cached) {
      setOpen(false)
      openProduct(cached)
      return
    }

    setLoadingToday(true)
    try {
      const res = await fetch('/api/menu/catalog', { credentials: 'same-origin' })
      if (!res.ok) throw new Error('Nie udało się wczytać menu.')
      const list = (await res.json()) as Product[]
      const found = list.find((p) => p.id === PARTY_BOX_MENU_PRODUCT_ID || p.category === 'party-box')
      if (!found) {
        toast.info('Party Box na dziś jest chwilowo niedostępny w menu online - wybierz rezerwację terminu.')
        return
      }
      setOpen(false)
      openProduct(found)
    } catch {
      toast.error('Nie udało się otworzyć konfiguratora Party Boxa.')
    } finally {
      setLoadingToday(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="z-[60] bg-black/45 backdrop-blur-none supports-backdrop-filter:backdrop-blur-none duration-200 ease-out data-closed:duration-150"
        className="z-[60] w-[calc(100%-1.5rem)] max-w-[420px] gap-0 rounded-3xl border-0 bg-card p-5 text-foreground shadow-2xl ring-1 ring-black/6 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] data-open:zoom-in-[0.97] data-closed:duration-150 data-closed:zoom-out-[0.97] sm:p-6"
      >
        <DialogClose className="absolute right-4 top-4 grid size-8 touch-manipulation place-items-center rounded-full bg-muted text-foreground transition-colors hover:bg-border">
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Zamknij</span>
        </DialogClose>

        <div className="pr-9">
          <p className="text-xs font-bold text-primary">
            {pkg.name} · {formatPln(pkg.price)}
          </p>
          <DialogTitle className="mt-1 text-xl font-black tracking-tight sm:text-2xl">
            Na kiedy zamawiasz?
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Wybierz, czy chcesz zamówić zestaw na dziś, czy zarezerwować datę.
          </DialogDescription>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            disabled={loadingToday}
            onClick={() => void handleOrderToday()}
            className="group flex w-full touch-manipulation items-center gap-3.5 rounded-2xl bg-cream p-3.5 text-left ring-1 ring-border/80 transition-colors hover:bg-[#fff1ed] hover:ring-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 sm:p-4"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
              {loadingToday ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <ShoppingBag className="size-5" aria-hidden="true" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black tracking-tight sm:text-base">Na dzisiaj</span>
              <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                Zamów z dostawą lub odbiorem jeszcze dziś
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false)
              openReservation({ slug: pkg.slug, occasion: 'urodziny' })
            }}
            className="group flex w-full touch-manipulation items-center gap-3.5 rounded-2xl bg-cream p-3.5 text-left ring-1 ring-border/80 transition-colors hover:bg-muted/70 hover:ring-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-4"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-foreground ring-1 ring-border/80">
              <CalendarDays className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black tracking-tight sm:text-base">Na inny termin</span>
              <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                Rezerwacja z wyprzedzeniem na wybraną datę
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden="true" />
          </button>
        </div>

        {sylwesterActive && (
          <div className="mt-4 border-t border-border/70 pt-3.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                openReservation({ slug: pkg.slug, occasion: 'sylwester' })
              }}
              className="group flex w-full touch-manipulation items-center justify-between gap-2 text-left text-xs font-bold text-foreground/80 transition-colors hover:text-primary sm:text-[13px]"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>Rezerwacja na Sylwestra (31 grudnia)</span>
              </span>
              <span className="inline-flex items-center gap-1 text-primary transition-transform group-hover:translate-x-0.5">
                <span>Wybierz</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </span>
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
