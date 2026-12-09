'use client'

import Image from 'next/image'
import { ChevronRight, Clock, Crown, Gift } from 'lucide-react'
import { PrizeWheel } from '@/components/yummy/prize-wheel'
import { PointsBadge } from '@/components/yummy/points-badge'
import { useWheelConfig } from '@/lib/use-wheel-config'
import { useWheelPrizes } from '@/lib/use-wheel-prizes'
import { wheelIcon, type WheelPrize } from '@/lib/wheel'
import { formatCountdown, useFreeSpinCountdown } from './club-member-sections'

function PrizeChip({ prize }: { prize: WheelPrize }) {
  const Icon = wheelIcon(prize.icon)
  return (
    <li className="flex shrink-0 items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-3 ring-1 ring-white/10">
      <span className="relative grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-white/10 text-club-gold">
        {prize.visual === 'image' && prize.image ? (
          <Image src={prize.image} alt="" fill sizes="28px" className="object-cover" />
        ) : prize.visual === 'points' ? (
          <PointsBadge points={prize.points} className="size-[92%]" />
        ) : (
          <Icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
        )}
      </span>
      <span className="max-w-32 truncate text-xs font-semibold text-ink-foreground/90">{prize.label}</span>
    </li>
  )
}

/** Koło fortuny jako jedna karta: zakręcenie, odliczanie do darmowego i podgląd nagród. */
export function ClubWheelPanel({ freeSpinAvailable, onOpen, onFreeSpinReady }: {
  freeSpinAvailable: boolean
  onOpen: () => void
  onFreeSpinReady: () => void
}) {
  const { extraSpinCost } = useWheelConfig()
  const { data: prizes } = useWheelPrizes()
  const remaining = useFreeSpinCountdown(onFreeSpinReady, !freeSpinAvailable)
  const visiblePrizes = prizes.filter((prize) => prize.reward_type !== 'nothing')

  return (
    <article aria-labelledby="club-wheel-title" className="relative overflow-hidden rounded-3xl bg-ink text-ink-foreground">
      <div className="relative flex min-h-52 p-5 sm:min-h-60 sm:p-6">
        <div aria-hidden="true" className="pointer-events-none absolute -right-[18%] top-1/2 w-[54%] max-w-60 -translate-y-1/2 sm:-right-8 sm:w-[46%]">
          <PrizeWheel className="max-w-none" />
        </div>

        <div className="relative flex w-[62%] flex-col">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-club-gold">Koło fortuny</p>
          <h3 id="club-wheel-title" className="mt-2.5 text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
            Zakręć i wygraj!
          </h3>

          {freeSpinAvailable ? (
            <p className="mt-2 text-pretty text-xs leading-relaxed text-ink-foreground/75 sm:text-sm">Masz dziś darmowe zakręcenie.</p>
          ) : (
            <div className="mt-2.5 flex flex-col gap-0.5">
              <p className="inline-flex items-center gap-1.5 text-xs text-ink-foreground/70 sm:text-sm">
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                Darmowe za
                <span className="font-bold tabular-nums text-ink-foreground" aria-live="off">
                  {remaining === null ? '--:--:--' : formatCountdown(remaining)}
                </span>
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={onOpen}
            aria-haspopup="dialog"
            className="mt-5 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full bg-club-gold px-4 text-xs font-bold text-ink transition-colors hover:bg-club-gold/90 sm:mt-auto sm:text-sm"
          >
            {freeSpinAvailable ? <Gift className="size-4" aria-hidden="true" /> : <Crown className="size-4" aria-hidden="true" />}
            {freeSpinAvailable ? 'Zakręć za darmo' : `Zakręć za ${extraSpinCost} pkt`}
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {visiblePrizes.length > 0 && (
        <div className="relative border-t border-white/10 pb-4 pt-3.5">
          <p id="club-wheel-prizes" className="px-5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-foreground/55 sm:px-6">
            Do wygrania
          </p>
          <ul
            aria-labelledby="club-wheel-prizes"
            className="mt-2.5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden"
          >
            {visiblePrizes.map((prize) => (
              <PrizeChip key={prize.id} prize={prize} />
            ))}
          </ul>
        </div>
      )}
    </article>
  )
}
