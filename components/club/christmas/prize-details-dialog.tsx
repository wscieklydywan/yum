'use client'

import { Gift, Star } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { ChristmasPrize } from '@/lib/christmas'

export type PrizeDetails =
  | { kind: 'prize'; prize: ChristmasPrize; gameLabel: string }
  | { kind: 'stars'; stars: number; gameLabel: string }

const capitalize = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()

export function PrizeDetailsDialog({ details, finalized = false, onClose }: { details: PrizeDetails | null; finalized?: boolean; onClose: () => void }) {
  return (
    <Dialog open={details !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm rounded-3xl border-[#e6dbc2] bg-[#f4ecd8] text-[#203a31]">
        {details?.kind === 'prize' && (
          <>
            <DialogHeader>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8a6532]">
                <Gift className="size-3.5" aria-hidden="true" />
                {details.prize.place}. miejsce · {details.gameLabel}
              </p>
              <DialogTitle className="text-balance text-xl font-bold">{details.prize.title}</DialogTitle>
              <DialogDescription className="text-[#4e6157]">Co zawiera nagroda:</DialogDescription>
            </DialogHeader>
            {details.prize.items?.length ? (
              <ul className="flex flex-col gap-2">
                {details.prize.items.map((item, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-xl bg-white/70 px-3 py-2.5 ring-1 ring-[#e6dbc2]">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#203a31] text-xs font-bold tabular-nums text-[#f4ecd8]">
                      {item.quantity}×
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-semibold leading-tight">{capitalize(item.name)}</span>
                      {item.choice && <span className="text-xs text-[#4e6157]">Smak do wyboru</span>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#4e6157]">Szczegóły nagrody pojawią się wkrótce.</p>
            )}
            <p className="text-xs text-[#4e6157]">
              {finalized
                ? 'Nagroda została przyznana zwycięzcy jako kupon na jedzenie.'
                : 'Nagrodę dostaniesz jako kupon na jedzenie po zakończeniu rankingu.'}
            </p>
          </>
        )}
        {details?.kind === 'stars' && (
          <DialogHeader>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8a6532]">
              <Star className="size-3.5" aria-hidden="true" />
              Miejsca 4-10 · {details.gameLabel}
            </p>
            <DialogTitle className="text-xl font-bold">{details.stars} Stars</DialogTitle>
            <DialogDescription className="text-[#4e6157]">
              {finalized
                ? 'Stars trafiły na konta graczy z miejsc 4-10. Wymienisz je na rabat albo nagrodę w Klubie.'
                : 'Stars trafią na Twoje konto po zakończeniu rankingu. Wymienisz je na rabat albo nagrodę w Klubie.'}
            </DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  )
}
