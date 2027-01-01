'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Gift, Layers, Star, Trophy } from 'lucide-react'
import { CHRISTMAS_STATE_KEY, fetchChristmasState, type ChristmasGameKind, type ChristmasWinner } from '@/lib/christmas'
import { cn } from '@/lib/utils'

const MEDALS = [
  'bg-gradient-to-b from-[#f1dba6] to-[#c99d55] text-[#3d2c12]',
  'bg-gradient-to-b from-[#eef0f1] to-[#a9b1b6] text-[#2b3236]',
  'bg-gradient-to-b from-[#edc9a7] to-[#b07a50] text-[#3a2413]',
]

const GAMES: { id: ChristmasGameKind; label: string; unit: string; icon: typeof Layers }[] = [
  { id: 'stack', label: 'Świąteczny Burger', unit: 'pięter', icon: Layers },
  { id: 'gift', label: 'Łap Prezenty', unit: 'pkt', icon: Gift },
]

function CompactWinnerRows({ rows, unit }: { rows: ChristmasWinner[]; unit: string }) {
  return (
    <ol className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200/80 bg-zinc-50/70">
      {rows.slice(0, 3).map((row) => (
        <li key={row.place} className="flex items-center gap-2.5 px-3 py-2 text-xs">
          <span
            className={cn(
              'grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-extrabold tabular-nums shadow-xs',
              MEDALS[row.place - 1] ?? 'bg-zinc-200 text-zinc-700',
            )}
          >
            {row.place}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-zinc-900">{row.name}</p>
            <p className="truncate text-[11px] text-zinc-500">{row.prize}</p>
          </div>
          <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-zinc-800 ring-1 ring-zinc-200/80">
            {row.score} {unit}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function ChristmasWinnersPublicStrip() {
  const [game, setGame] = useState<ChristmasGameKind>('stack')
  const { data } = useSWR(CHRISTMAS_STATE_KEY, fetchChristmasState, { revalidateOnFocus: false })
  if (!data?.ended || !data.finalized || data.showcase === false || !data.winners) return null
  const { stack, gift } = data.winners
  if (stack.length === 0 && gift.length === 0) return null

  const activeGame = game === 'gift' && gift.length > 0 ? 'gift' : stack.length > 0 ? 'stack' : 'gift'
  const meta = GAMES.find((item) => item.id === activeGame)!
  const rows = activeGame === 'stack' ? stack : gift
  const runnerStars = activeGame === 'gift' ? data.gift_runner_up_stars : data.runner_up_stars

  return (
    <section
      aria-labelledby="club-public-christmas-winners"
      className="rounded-3xl border border-zinc-200/80 bg-white p-3.5 text-zinc-900 shadow-sm sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-amber-100/90 text-amber-800">
            <Trophy className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="club-public-christmas-winners" className="text-sm font-extrabold leading-tight tracking-tight text-zinc-900">
              Wyniki świątecznego rankingu
            </h2>
            <p className="text-[11px] text-zinc-500">Nagrody i Stars zostały już rozdane</p>
          </div>
        </div>

        <div role="tablist" aria-label="Wybierz grę" className="inline-flex rounded-full bg-zinc-100 p-0.5">
          {GAMES.map(({ id, label, icon: Icon }) => {
            const count = id === 'stack' ? stack.length : gift.length
            if (count === 0) return null
            const selected = activeGame === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setGame(id)}
                className={cn(
                  'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition-colors',
                  selected ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-800',
                )}
              >
                <Icon className="size-3" aria-hidden="true" />
                <span>{id === 'stack' ? 'Burger' : 'Prezenty'}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-3">
        <CompactWinnerRows rows={rows} unit={meta.unit} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 px-0.5 text-[11px] text-zinc-500">
        <span className="inline-flex items-center gap-1 font-semibold text-zinc-700">
          <Star className="size-3 fill-amber-400 text-amber-500" aria-hidden="true" />
          Miejsca 4-10: +{runnerStars} Stars
        </span>
        <span>Zaloguj się, aby sprawdzić swoje konto i kupony</span>
      </div>
    </section>
  )
}
