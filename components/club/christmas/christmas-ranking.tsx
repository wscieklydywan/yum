'use client'

import useSWR from 'swr'
import { ChevronRight, Trophy, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  CHRISTMAS_GAME_BOARD_KEY,
  fetchChristmasGameLeaderboard,
  type ChristmasGameKind,
  type ChristmasLeaderboardEntry,
} from '@/lib/christmas'
import { DraggableSheet } from './draggable-sheet'

export const GAME_RANKING_META: Record<ChristmasGameKind, { label: string; unit: string }> = {
  stack: { label: 'Świąteczny Burger', unit: 'pięter' },
  gift: { label: 'Łap Prezenty', unit: 'pkt' },
}

export function useGameBoard(game: ChristmasGameKind, limit = 10) {
  return useSWR([CHRISTMAS_GAME_BOARD_KEY, game, limit], () => fetchChristmasGameLeaderboard(game, limit), {
    revalidateOnFocus: false,
    dedupingInterval: 30_000,
  })
}

type Tone = 'light' | 'dark'

const MEDALS = [
  'bg-gradient-to-b from-[#f1dba6] to-[#c99d55] text-[#3d2c12]',
  'bg-gradient-to-b from-[#eef0f1] to-[#a9b1b6] text-[#2b3236]',
  'bg-gradient-to-b from-[#edc9a7] to-[#b07a50] text-[#3a2413]',
]

function RankBadge({ rank, tone }: { rank: number; tone: Tone }) {
  return (
    <span
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums',
        MEDALS[rank - 1] ?? (tone === 'dark' ? 'bg-white/10 text-white/75' : 'bg-muted text-muted-foreground'),
      )}
    >
      {rank}
    </span>
  )
}

function RankRow({ row, unit, tone }: { row: ChristmasLeaderboardEntry; unit: string; tone: Tone }) {
  const dark = tone === 'dark'
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-2xl px-3 py-2',
        row.me
          ? dark ? 'bg-[#f1c572]/15 ring-1 ring-[#f1c572]/40' : 'bg-primary/10 ring-1 ring-primary/30'
          : dark ? 'bg-white/[0.05]' : 'bg-muted/50',
      )}
    >
      <RankBadge rank={row.rank} tone={tone} />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">
        {row.name}
        {row.me && <span className={cn('ml-1.5 text-xs', dark ? 'text-[#f1c572]' : 'text-primary')}>(Ty)</span>}
      </span>
      <span className="shrink-0 text-sm font-bold tabular-nums">
        {row.score} <span className={cn('text-[10px] font-medium', dark ? 'text-white/55' : 'text-muted-foreground')}>{unit}</span>
      </span>
    </li>
  )
}

/** „Twoja pozycja” – wyświetlana tylko, gdy gracz ma już wynik w rankingu. */
export function MyRankCard({ me, unit, players, tone }: {
  me: ChristmasLeaderboardEntry
  unit: string
  players: number
  tone: Tone
}) {
  const dark = tone === 'dark'
  return (
    <div className={cn('flex items-center gap-3 rounded-2xl p-3', dark ? 'bg-[#f1c572] text-[#1d1409]' : 'bg-primary text-primary-foreground')}>
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', dark ? 'bg-black/10' : 'bg-white/15')}>
        <UserRound className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-[0.14em] opacity-75">Twoja pozycja</span>
        <span className="block text-lg font-black leading-tight tabular-nums">
          {me.rank}. miejsce <span className="text-xs font-semibold opacity-75">z {players}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-lg font-black leading-tight tabular-nums">{me.score}</span>
        <span className="block text-[10px] font-semibold opacity-75">{unit}</span>
      </span>
    </div>
  )
}

export function RankingList({ game, limit, tone }: { game: ChristmasGameKind; limit: number; tone: Tone }) {
  const { data, isLoading } = useGameBoard(game, limit)
  const { unit } = GAME_RANKING_META[game]
  const dark = tone === 'dark'

  if (isLoading && !data) {
    return (
      <div className="flex flex-col gap-1.5" aria-live="polite">
        <span className="sr-only">Ładowanie rankingu</span>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={cn('h-11 animate-pulse rounded-2xl', dark ? 'bg-white/[0.06]' : 'bg-muted')} />
        ))}
      </div>
    )
  }

  const top = data?.top ?? []
  return (
    <div className="flex flex-col gap-3">
      {data?.me && <MyRankCard me={data.me} unit={unit} players={data.players} tone={tone} />}
      {top.length === 0 ? (
        <p className={cn('flex items-center gap-2 rounded-2xl p-3 text-sm', dark ? 'bg-white/[0.05] text-white/70' : 'bg-muted/60 text-muted-foreground')}>
          <Trophy className="size-4 shrink-0" aria-hidden="true" />
          Nikt jeszcze nie zagrał. Zdobądź pierwsze miejsce!
        </p>
      ) : (
        <ol className="flex flex-col gap-1.5" aria-label={`TOP ${limit}`}>
          {top.map((row) => (
            <RankRow key={row.rank} row={row} unit={unit} tone={tone} />
          ))}
        </ol>
      )}
    </div>
  )
}

/** Kompaktowy ranking TOP 10 na ekranie startowym gry. */
export function GameRankingPanel({ game }: { game: ChristmasGameKind }) {
  return (
    <section aria-labelledby={`game-ranking-${game}`} className="flex w-full max-w-sm flex-col gap-2.5 rounded-3xl bg-black/35 p-3 text-left ring-1 ring-white/10 backdrop-blur-sm">
      <h3 id={`game-ranking-${game}`} className="flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#f1c572]">
        <Trophy className="size-3.5" aria-hidden="true" />
        Ranking · TOP 10
      </h3>
      <RankingList game={game} limit={10} tone="dark" />
    </section>
  )
}

/** Przycisk „Zobacz ranking” otwierający pełne TOP 30 w arkuszu. */
export function FullRankingSheet({ game, className }: { game: ChristmasGameKind; className?: string }) {
  const { label } = GAME_RANKING_META[game]
  return (
    <DraggableSheet
      title={`Ranking · ${label}`}
      description="TOP 30 · liczy się Twój najlepszy wynik"
      trigger={
        <button
          type="button"
          className={cn(
            'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-white/[0.08] text-sm font-semibold ring-1 ring-white/15 transition-colors hover:bg-white/[0.14]',
            className,
          )}
        >
          Zobacz ranking
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      }
    >
      <div className="mx-auto w-full max-w-xl p-4 sm:p-5">
        <RankingList game={game} limit={30} tone="light" />
      </div>
    </DraggableSheet>
  )
}
