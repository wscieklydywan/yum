'use client'

import { Disc3, PackageCheck, Sparkles, Ticket, type LucideIcon } from 'lucide-react'
import { ClubGroup } from './club-member-sections'

type Action = { key: string; icon: LucideIcon; title: string; subtitle: string; badge?: string; countBadge?: number; onClick: () => void }

export function ClubQuickActions({
  freeSpinAvailable,
  couponsCount = 0,
  onSpin,
  onChallenges,
  onCoupons,
  onCatering,
}: {
  freeSpinAvailable: boolean
  couponsCount?: number
  onSpin: () => void
  onChallenges: () => void
  onCoupons: () => void
  onCatering: () => void
}) {
  const actions: Action[] = [
    { key: 'wheel', icon: Disc3, title: 'Koło fortuny', subtitle: 'Kręć codziennie', badge: freeSpinAvailable ? 'Darmowe' : undefined, onClick: onSpin },
    { key: 'challenges', icon: Sparkles, title: 'Zbieraj Stars', subtitle: 'Proste wyzwania', onClick: onChallenges },
    { key: 'coupons', icon: Ticket, title: 'Kupony', subtitle: 'Nagrody i kody', countBadge: couponsCount > 0 ? couponsCount : undefined, onClick: onCoupons },
    { key: 'catering', icon: PackageCheck, title: 'Catering', subtitle: 'Party i boxy', onClick: onCatering },
  ]

  return (
    <ClubGroup id="club-actions" title="Co dobrego dla Ciebie?">
      <ul className="grid grid-cols-4 divide-x divide-border md:max-w-2xl">
        {actions.map(({ key, icon: Icon, title, subtitle, badge, countBadge, onClick }) => (
          <li key={key} className="min-w-0">
            <button
              type="button"
              onClick={onClick}
              className="group flex w-full flex-col items-center gap-2 rounded-2xl px-1 py-1.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-2.5"
            >
              <span className="relative grid size-12 place-items-center rounded-full bg-primary/10 text-primary transition-transform group-hover:scale-105 group-active:scale-95 sm:size-15">
                <Icon className="size-5 sm:size-6" strokeWidth={2.1} aria-hidden="true" />
                {badge ? (
                  <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary-foreground shadow-sm">
                    {badge}
                  </span>
                ) : countBadge ? (
                  <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-black leading-none tabular-nums text-primary-foreground ring-2 ring-background shadow-sm">
                    {countBadge}
                  </span>
                ) : null}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-[12px] font-extrabold leading-tight sm:text-sm">{title}</span>
                <span className="line-clamp-1 text-[10px] leading-tight text-muted-foreground sm:text-xs">{subtitle}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </ClubGroup>
  )
}
