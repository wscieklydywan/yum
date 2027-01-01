'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import useSWR, { mutate } from 'swr'
import { ChevronRight, Star, Ticket, X } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { usePublicLoyalty } from '@/lib/use-public-loyalty'
import { useMenu } from '@/lib/use-menu'
import { ACTIVE_COUPONS_KEY, describeCoupon, formatCouponExpiry, type ActiveCoupon } from '@/lib/coupons'
import { fetchActiveCoupons } from '@/components/club/club-active-coupons'
import { PUBLIC_POINTS_PAYMENT_KEY } from '@/lib/points-payment'
import { burstPoints } from '@/lib/points-burst'
import { doubleVariantOf, formatStars, singleVariantOf } from '@/lib/reward-contents'
import type { Product } from '@/lib/menu'
import type { PublicReward } from '@/lib/loyalty-public'
import { RewardDetailsDialog } from '@/components/club/reward-details-dialog'
import { useCart, type CartLine } from './cart-context'

const DISMISSED_KEY = 'cart-reward-suggestion-dismissed'

type Fit = { key: string; reason: string }

const isSauce = (product: Product) => /sos|dip/i.test(product.category) || /ketchup|majonez|\bsos\b|dip/i.test(product.name)

/**
 * Small coupons that complete what is already in the cart, best fit first.
 * Big sets are left for the Club page so the cart never pushes a much larger order.
 */
function fitsForCart(lines: CartLine[], products: Product[]): Fit[] {
  const byId = new Map(products.map((product) => [product.id, product]))
  let singleBurger: string | null = null
  let doubleBurger: string | null = null
  let mains = 0
  let nuggets = false
  let fries = false
  let drinks = false
  let sauce = false

  for (const line of lines) {
    const product = byId.get(line.productId)
    if (!product) continue
    const single = singleVariantOf(product)
    const double = doubleVariantOf(product)
    if (single && double) {
      const chosen = line.selection?.variantId ?? product.variants?.[0]?.id
      if (chosen === double.id) doubleBurger ??= product.name
      else if (chosen === single.id) singleBurger ??= product.name
    }
    if (product.category === 'burgery' || product.category === 'vege' || product.category === 'zestawy') mains += line.quantity
    if (/nuggets/i.test(product.name)) nuggets = true
    if (product.category === 'frytki-dodatki' && /frytki|bataty/i.test(product.name)) fries = true
    if (product.category === 'napoje') drinks = true
    if (isSauce(product)) sauce = true
    if (line.details.some((detail) => /frytki/i.test(detail))) fries = true
    if (line.details.some((detail) => /pepsi|cola|napój|woda|lemoniada/i.test(detail))) drinks = true
  }

  const fits: Fit[] = []
  if (singleBurger) fits.push({ key: 'double', reason: `Masz ${singleBurger} w wersji SINGLE. Z tym kuponem dostaniesz go jako DOUBLE, bez dopłaty.` })
  else if (doubleBurger) fits.push({ key: 'double', reason: `Wybrałeś ${doubleBurger} w wersji DOUBLE. Kupon pokryje dopłatę za DOUBLE.` })
  if ((mains > 0 || nuggets) && !fries) fits.push({ key: 'fries', reason: 'W zamówieniu nie ma frytek. Z kuponem dostaniesz je gratis.' })
  if (mains > 0 && !drinks) fits.push({ key: 'drink', reason: 'Do jedzenia nie masz napoju. Z kuponem dostaniesz go gratis.' })
  if ((nuggets || fries || mains > 0) && !sauce) fits.push({ key: 'sauce', reason: 'Nie masz sosu. Z kuponem wybierzesz jeden gratis.' })
  return fits
}

const normalizeName = (value: string) => value.trim().toLowerCase()

/** A coupon the customer already holds counts as the same reward when its name or every item matches. */
function couponMatchesReward(coupon: ActiveCoupon, reward: PublicReward) {
  if (normalizeName(coupon.reward) === normalizeName(reward.name)) return true
  const rewardItems = (reward.items ?? []).map((item) => normalizeName(item.name))
  const couponItems = (coupon.items ?? []).map((item) => normalizeName(item.name))
  return couponItems.length > 0 && rewardItems.length > 0 && couponItems.every((name) => rewardItems.includes(name))
}

function OwnedCouponSuggestion({
  coupon,
  reason,
  onApplyPromo,
  onDismiss,
}: {
  coupon: ActiveCoupon
  reason: string | null
  onApplyPromo: (code: string) => Promise<void>
  onDismiss: () => void
}) {
  const [pending, setPending] = useState(false)

  async function use() {
    setPending(true)
    await onApplyPromo(coupon.code)
    setPending(false)
  }

  return (
    <div className="mb-2 flex items-stretch rounded-lg bg-club-gold/10 ring-1 ring-club-gold/30">
      <button
        type="button"
        onClick={use}
        disabled={pending}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-l-lg p-2 text-left transition-colors hover:bg-club-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-md bg-club-gold/20">
          <Ticket className="size-5 text-foreground/70" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-foreground/60">
            <Star className="size-3 fill-club-gold text-club-gold" aria-hidden="true" />
            Masz już ten kupon
          </span>
          <span className="block truncate text-xs font-bold">{coupon.reward}</span>
          <span className="block text-[11px] leading-snug text-muted-foreground">
            {reason ?? describeCoupon(coupon)} Ważny do {formatCouponExpiry(coupon.expires_at)}.
          </span>
        </span>
        <span className="shrink-0 rounded-md bg-foreground px-2 py-1 text-[11px] font-bold text-background">{pending ? 'Dodaję…' : 'Użyj'}</span>
      </button>
      <button type="button" onClick={onDismiss} className="grid w-9 shrink-0 place-items-center rounded-r-lg hover:bg-background">
        <X className="size-3.5" aria-hidden="true" />
        <span className="sr-only">Ukryj propozycję</span>
      </button>
    </div>
  )
}

function readDismissed() {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function CartRewardSuggestion({
  balance,
  subtotal,
  codeApplied,
  onApplyPromo,
}: {
  balance: number
  subtotal: number
  /** A code is already in the order – one coupon per order, so stay quiet. */
  codeApplied: boolean
  onApplyPromo: (code: string) => Promise<void>
}) {
  const loyalty = usePublicLoyalty()
  const { products } = useMenu()
  const { lines } = useCart()
  const [dismissed, setDismissed] = useState(readDismissed)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)

  const { data: coupons } = useSWR(ACTIVE_COUPONS_KEY, fetchActiveCoupons, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    dedupingInterval: 30_000,
  })

  const fits = useMemo(() => {
    if (!loyalty || lines.length === 0) return []
    const byKey = new Map(loyalty.rewards.map((reward) => [reward.key, reward]))
    return fitsForCart(lines, products)
      .map((fit) => ({ ...fit, reward: byKey.get(fit.key) }))
      .filter((fit): fit is Fit & { reward: PublicReward } => Boolean(fit.reward))
  }, [loyalty, lines, products])

  const owned = useMemo(() => {
    if (lines.length === 0) return null
    const now = Date.now()
    const usable = (coupons ?? []).filter((coupon) => new Date(coupon.expires_at).getTime() > now)
    if (usable.length === 0) return null
    for (const fit of fits) {
      const match = usable.find((coupon) => couponMatchesReward(coupon, fit.reward))
      if (match) return { coupon: match, reason: fit.reason }
    }
    const byId = new Map(products.map((product) => [product.id, product]))
    const inCart = (item: ActiveCoupon['items'][number]) =>
      lines.some((line) => line.productId === item.product_id || (item.category && byId.get(line.productId)?.category === item.category))
    const dealInCart = usable.find((coupon) => coupon.items.some((item) => item.deal && inCart(item)))
    return { coupon: dealInCart ?? usable[0], reason: null }
  }, [coupons, fits, lines, products])

  const suggestion = useMemo(() => {
    if (!loyalty) return null
    const ready = fits.find((fit) => fit.reward.cost <= balance)
    if (ready) return { ...ready, ready: true }

    const earned = Math.floor((subtotal * loyalty.rate.points) / loyalty.rate.spend)
    const soon = fits.find((fit) => fit.reward.cost <= balance + earned)
    return soon ? { ...soon, ready: false } : null
  }, [loyalty, fits, balance, subtotal])

  if (dismissed || (codeApplied && !open)) return null
  if (owned) return <OwnedCouponSuggestion coupon={owned.coupon} reason={owned.reason} onApplyPromo={onApplyPromo} onDismiss={dismiss} />
  if (!suggestion) return null
  const { reward, reason, ready } = suggestion

  function dismiss() {
    setDismissed(true)
    try {
      sessionStorage.setItem(DISMISSED_KEY, '1')
    } catch {}
  }

  async function buy() {
    setPending(true)
    const { data, error } = await createClient().rpc('redeem_reward', { reward_key: reward.key })
    if (error || !data) {
      setPending(false)
      toast.error(error?.message === 'not_enough_points' ? 'Masz za mało Stars na ten kupon.' : 'Nie udało się kupić kuponu. Spróbuj ponownie.')
      return
    }
    const result = data as { code: string; points: number; cost: number }
    await onApplyPromo(result.code)
    burstPoints(-result.cost, result.points)
    void mutate(ACTIVE_COUPONS_KEY)
    void mutate(PUBLIC_POINTS_PAYMENT_KEY)
    setPending(false)
    setOpen(false)
    toast.success(`Kupon „${reward.name}” jest w zamówieniu`, { description: `Z konta zeszło ${formatStars(result.cost)} Stars. Zostało ${formatStars(result.points)}.` })
  }

  return (
    <>
      <div className="mb-2 flex items-stretch rounded-lg bg-club-gold/10 ring-1 ring-club-gold/30">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-l-lg p-2 text-left transition-colors hover:bg-club-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Image src={reward.image || '/placeholder.svg'} alt="" width={48} height={48} className="size-12 shrink-0 rounded-md object-cover" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-foreground/60">
              <Star className="size-3 fill-club-gold text-club-gold" aria-hidden="true" />
              {ready ? 'Kupon za Stars' : 'Już blisko'}
            </span>
            <span className="block truncate text-xs font-bold">{reward.name}</span>
            <span className="block text-[11px] leading-snug text-muted-foreground">
              {ready ? (
                <>
                  Kosztuje <span className="font-semibold text-foreground tabular-nums">{formatStars(reward.cost)} Stars</span> · masz {formatStars(balance)}
                </>
              ) : (
                `Po tym zamówieniu wystarczy Ci Stars (${formatStars(reward.cost)}).`
              )}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Zobacz szczegóły kuponu</span>
        </button>
        <button type="button" onClick={dismiss} className="grid w-9 shrink-0 place-items-center rounded-r-lg hover:bg-background">
          <X className="size-3.5" aria-hidden="true" />
          <span className="sr-only">Ukryj propozycję</span>
        </button>
      </div>

      <RewardDetailsDialog
        reward={open ? reward : null}
        balance={balance}
        pending={pending}
        onClose={() => setOpen(false)}
        onBuy={buy}
        context={reason}
        validityNote="Po zakupie kupon od razu trafi do tego zamówienia. Działa jeden raz."
      />
    </>
  )
}
