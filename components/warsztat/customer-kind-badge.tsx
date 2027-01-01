import { tierBadge } from '@/lib/club-tier-badge'
import { cn } from '@/lib/utils'
import type { KitchenOrder } from './order-data'

type CustomerKind = Pick<KitchenOrder, 'clubCustomer' | 'customerTier'>

const knownTier = (tier?: string) => tier && tier in tierBadge ? tier as keyof typeof tierBadge : undefined

/** "Klubowicz" for a Yummy Club member, "Gość" for everyone without an account. */
export const customerKindLabel = (order: CustomerKind) => order.clubCustomer ? 'Klubowicz' : 'Gość'

/** Members show their club tier (or "Klubowicz" when tiers are off); everyone else is "Gość". */
export function CustomerKindBadge({ order, className }: { order: CustomerKind; className?: string }) {
  const tier = order.clubCustomer ? knownTier(order.customerTier) : undefined
  const label = !order.clubCustomer ? 'Gość' : tier ?? 'Klubowicz'
  const tone = !order.clubCustomer ? 'bg-[#efe9e2] text-[#6f675f]' : tier ? tierBadge[tier] : 'bg-sky-50 text-sky-700'
  return (
    <span
      title={order.clubCustomer ? 'Klient z kontem Yummy Club' : 'Klient bez konta Yummy Club'}
      className={cn('inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-[10px] font-bold leading-none', tone, className)}
    >
      {label}
    </span>
  )
}
