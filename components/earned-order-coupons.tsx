'use client'

import { Clock, Ticket } from 'lucide-react'
import { CopyCodeButton } from '@/components/copy-code-button'
import type { EarnedOrderCoupon } from '@/lib/promotions'
import { cn } from '@/lib/utils'

const formatAmount = (value: number) => `${Number(value).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł`

function formatValidUntil(iso: string | null) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit' })
}

export function EarnedOrderCoupons({
  coupons,
  orderStatus,
  guest = false,
  className,
}: {
  coupons?: EarnedOrderCoupon[]
  orderStatus: string
  guest?: boolean
  className?: string
}) {
  if (!coupons?.length || orderStatus === 'cancelled') return null

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {coupons.map((coupon) => {
        if (coupon.status === 'cancelled') return null
        if (coupon.status === 'pending') {
          return (
            <div key={coupon.id} className="flex items-start gap-2.5 rounded-2xl bg-primary/[0.07] px-3 py-2.5 text-xs ring-1 ring-primary/15">
              <Ticket className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-extrabold text-foreground">
                  Kupon -{formatAmount(coupon.couponAmount)} w drodze
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                  Po odebraniu zamówienia otrzymasz tu kod rabatowy (ważny {coupon.couponDays === 1 ? '1 dzień' : `${coupon.couponDays} dni`}).
                </p>
              </div>
            </div>
          )
        }

        if (coupon.status === 'used') {
          return (
            <div key={coupon.id} className="flex items-center gap-2 rounded-2xl bg-muted/70 px-3 py-2 text-xs text-muted-foreground">
              <Ticket className="size-4 shrink-0" aria-hidden="true" />
              <span>Kupon {coupon.code ? `${coupon.code} ` : ''}(-{formatAmount(coupon.couponAmount)}) został wykorzystany.</span>
            </div>
          )
        }

        const expired = coupon.expiresAt ? new Date(coupon.expiresAt).getTime() <= Date.now() : false
        if (expired || !coupon.code) return null
        const validUntil = formatValidUntil(coupon.expiresAt)

        return (
          <div key={coupon.id} className="rounded-2xl border border-dashed border-primary/35 bg-primary/[0.06] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-primary">
                <Ticket className="size-4 shrink-0" aria-hidden="true" />
                Masz kupon -{formatAmount(coupon.couponAmount)}!
              </span>
              {validUntil ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                  <Clock className="size-3" aria-hidden="true" />
                  do {validUntil}
                </span>
              ) : null}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-border/70">
              <CopyCodeButton code={coupon.code} className="text-sm font-black tracking-wider text-foreground" />
              <span className="text-[11px] font-semibold text-primary">Kopiuj</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
              Wpisz kod w koszyku przy kolejnym zamówieniu lub pokaż przy barze.{!guest ? ' Znajdziesz go też w zakładce Moje kupony.' : ''}
            </p>
          </div>
        )
      })}
    </div>
  )
}
