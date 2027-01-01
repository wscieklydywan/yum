'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Crown, Gift, Layers, Sparkles, Star, Ticket, Trophy, Users } from 'lucide-react'
import { CopyCodeButton } from '@/components/copy-code-button'
import { cn } from '@/lib/utils'
import {
  CHRISTMAS_STATE_KEY,
  christmasDate,
  fetchChristmasState,
  type ChristmasGameKind,
  type ChristmasLeaderboardEntry,
} from '@/lib/christmas'
import { FullRankingSheet, useGameBoard } from './christmas-ranking'
import { PrizeDetailsDialog, type PrizeDetails } from './prize-details-dialog'

const GAMES: { id: ChristmasGameKind; label: string; unit: string; icon: typeof Layers }[] = [
  { id: 'stack', label: 'Świąteczny Burger', unit: 'pięter', icon: Layers },
  { id: 'gift', label: 'Łap Prezenty', unit: 'pkt', icon: Gift },
]

const podium = [
  {
    height: 'h-28 sm:h-32',
    medal: 'bg-gradient-to-b from-[#f1dba6] to-[#c99d55] text-[#3d2c12]',
    ring: 'ring-[#e2c27f]',
    pillar: 'from-[#e2c27f]/30 to-[#e2c27f]/5 border-[#e2c27f]/35',
  },
  {
    height: 'h-20 sm:h-24',
    medal: 'bg-gradient-to-b from-[#eef0f1] to-[#a9b1b6] text-[#2b3236]',
    ring: 'ring-[#c9d0d4]',
    pillar: 'from-[#c9d0d4]/25 to-[#c9d0d4]/5 border-[#c9d0d4]/30',
  },
  {
    height: 'h-14 sm:h-16',
    medal: 'bg-gradient-to-b from-[#edc9a7] to-[#b07a50] text-[#3a2413]',
    ring: 'ring-[#d6a881]',
    pillar: 'from-[#d6a881]/25 to-[#d6a881]/5 border-[#d6a881]/30',
  },
]
const PODIUM_ORDER = [1, 0, 2]

const LIGHTS = ['#f1d79b', '#e9a596', '#b9d6c1', '#f1d79b', '#e9a596', '#b9d6c1', '#f1d79b', '#e9a596', '#b9d6c1', '#f1d79b', '#e9a596']

function StringLights() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-8">
      <svg viewBox="0 0 400 24" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-6 w-full">
        <path d="M0 4 Q 40 18 80 6 T 160 6 T 240 6 T 320 6 T 400 4" stroke="#e8dcc0" strokeOpacity="0.25" strokeWidth="1" fill="none" />
      </svg>
      <div className="absolute inset-x-0 top-0 flex justify-between px-[4%]">
        {LIGHTS.map((color, i) => (
          <span
            key={i}
            className="header-twinkle block size-1.5 rounded-full"
            style={{
              backgroundColor: color,
              boxShadow: `0 0 8px 2px ${color}66`,
              marginTop: `${[10, 13, 9, 7, 9, 12, 9, 7, 9, 12, 8][i]}px`,
              animationDelay: `${(i * 0.37) % 2.4}s`,
            }}
          />
        ))}
      </div>
    </div>
  )
}

function SnowDust() {
  const dots = [
    [8, 30, 2], [22, 58, 1.5], [37, 22, 1], [55, 44, 2], [70, 18, 1.5], [86, 52, 1], [93, 28, 2], [14, 78, 1], [64, 70, 1.5], [46, 88, 1], [80, 84, 1.5],
  ]
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      {dots.map(([left, top, size], i) => (
        <span
          key={i}
          className="header-twinkle absolute rounded-full bg-[#f4ecd8]"
          style={{ left: `${left}%`, top: `${top}%`, width: size * 2, height: size * 2, opacity: 0.35, animationDelay: `${i * 0.3}s` }}
        />
      ))}
    </div>
  )
}

export function ChristmasLeaderboard({ onShowCoupons }: { onShowCoupons?: () => void }) {
  const [game, setGame] = useState<ChristmasGameKind>('stack')
  const { data: event } = useSWR(CHRISTMAS_STATE_KEY, fetchChristmasState)
  const stackBoard = useGameBoard('stack', 10)
  const giftBoard = useGameBoard('gift', 10)
  const { data: board, isLoading } = game === 'stack' ? stackBoard : giftBoard
  const meta = GAMES.find((g) => g.id === game)!
  const prizes = (game === 'gift' ? event?.gift_prizes : event?.prizes) ?? []
  const runnerUpStars = (game === 'gift' ? event?.gift_runner_up_stars : event?.runner_up_stars) ?? 100
  const [details, setDetails] = useState<PrizeDetails | null>(null)
  const prizeFor = (rank: number) =>
    rank <= 3 ? prizes.find((p) => Number(p.place) === rank)?.short : rank <= 10 ? `${runnerUpStars} Stars` : null
  const openPrize = (rank: number) => {
    if (rank > 10) return
    const prize = rank <= 3 ? prizes.find((p) => Number(p.place) === rank) : undefined
    setDetails(prize ? { kind: 'prize', prize, gameLabel: meta.label } : { kind: 'stars', stars: runnerUpStars, gameLabel: meta.label })
  }

  const finalized = Boolean(event?.finalized)
  const top = board?.top ?? []
  const rest = top.slice(3)
  const inTop = top.some((row) => row.me)
  const myWin = event?.my_wins?.find((w) => w.game === game)
  const otherWin = event?.my_wins?.find((w) => w.game !== game)

  return (
    <section
      aria-labelledby="christmas-leaderboard-title"
      className="relative isolate min-w-0 overflow-hidden rounded-[28px] bg-[#203a31] text-[#f4ecd8] shadow-[0_24px_48px_-24px_rgba(20,40,32,0.55)] ring-1 ring-[#2f5245]"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(120%_70%_at_50%_0%,#2f5446_0%,#203a31_55%,#1a3029_100%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-24 -z-10 size-64 -translate-x-1/2 rounded-full bg-[#e2c27f]/15 blur-3xl" />
      <SnowDust />
      <StringLights />

      <div className="flex flex-col gap-5 px-4 pb-4 pt-9 sm:px-6 sm:pb-6 sm:pt-10">
        <header className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#e2c27f]">
              {finalized ? <Trophy className="size-3.5" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
              {finalized ? 'Finał świątecznych gier' : 'Świąteczny ranking'}
            </p>
            <h3 id="christmas-leaderboard-title" className="text-balance text-xl font-bold tracking-tight sm:text-2xl">
              {finalized ? 'Znamy zwycięzców!' : 'Kto zdobędzie szczyt choinki?'}
            </h3>
            <p className="text-xs text-[#f4ecd8]/65">
              {event
                ? `${christmasDate(event.starts_at)} - ${christmasDate(event.ends_at, true)} · ${finalized ? 'nagrody TOP 10 zostały rozdane' : 'liczy się najlepszy wynik'}`
                : 'Grudzień · liczy się najlepszy wynik'}
            </p>
          </div>
          {board && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-xs font-semibold tabular-nums ring-1 ring-white/10 backdrop-blur">
              <Users className="size-3.5 text-[#e2c27f]" aria-hidden="true" />
              {board.players}
              <span className="sr-only"> graczy</span>
            </span>
          )}
        </header>

        <div role="tablist" aria-label="Wybierz grę" className="grid grid-cols-2 gap-1 rounded-2xl bg-black/15 p-1 ring-1 ring-white/[0.06]">
          {GAMES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={game === id}
              onClick={() => setGame(id)}
              className={cn(
                'flex h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all sm:text-sm',
                game === id
                  ? 'bg-[#f4ecd8] text-[#203a31] shadow-[0_6px_16px_-8px_rgba(0,0,0,0.5)]'
                  : 'text-[#f4ecd8]/60 hover:text-[#f4ecd8]',
              )}
            >
              <Icon className={cn('size-4', game === id && 'text-[#a86f3c]')} aria-hidden="true" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {finalized && myWin && (
          <div className="flex flex-col gap-3 rounded-2xl bg-gradient-to-br from-[#f1c572] to-[#dfb056] p-4 text-[#23190b] shadow-lg sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#23190b]/10">
                {myWin.code ? <Ticket className="size-5" aria-hidden="true" /> : <Star className="size-5 fill-current" aria-hidden="true" />}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-75">
                  Twoja wygrana · {myWin.place}. miejsce
                </p>
                <p className="mt-0.5 text-sm font-extrabold leading-snug sm:text-base">{myWin.prize}</p>
                <p className="mt-0.5 text-xs opacity-80">
                  {myWin.code
                    ? `Kupon czeka w zakładce Kupony${myWin.expires_at ? ` · ważny do ${christmasDate(myWin.expires_at)}` : ''}`
                    : `${myWin.stars} Stars dopisane automatycznie do Twojego konta.`}
                </p>
              </div>
            </div>
            {myWin.code && (
              <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl bg-[#23190b] px-3 py-2 text-[#f1c572] sm:flex-col sm:items-end">
                <CopyCodeButton
                  code={myWin.code}
                  iconClassName="size-3.5"
                  className="text-sm font-black tracking-[0.14em] text-[#f1c572]"
                />
                {onShowCoupons && (
                  <button type="button" onClick={onShowCoupons} className="text-[11px] font-bold underline underline-offset-2 opacity-90 hover:opacity-100">
                    Moje kupony
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {finalized && !myWin && otherWin && (
          <button
            type="button"
            onClick={() => setGame(otherWin.game)}
            className="flex items-center justify-between gap-2 rounded-2xl bg-[#f1c572]/15 px-3.5 py-2.5 text-left text-xs font-semibold text-[#f1c572] ring-1 ring-[#f1c572]/35 transition-colors hover:bg-[#f1c572]/25"
          >
            <span>
              Masz nagrodę w grze {otherWin.game === 'stack' ? 'Świąteczny Burger' : 'Łap Prezenty'} ({otherWin.place}. miejsce)!
            </span>
            <span className="shrink-0 underline underline-offset-2">Zobacz</span>
          </button>
        )}

        {isLoading ? (
          <div className="flex flex-col gap-2" aria-live="polite">
            <span className="sr-only">Ładowanie rankingu</span>
            <div className="grid grid-cols-3 items-end gap-2">
              {[20, 28, 14].map((h, i) => (
                <div key={i} className="animate-pulse rounded-2xl bg-white/[0.06]" style={{ height: `${h * 4 + 56}px` }} />
              ))}
            </div>
            {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-white/[0.05]" />)}
          </div>
        ) : top.length === 0 ? (
          <EmptyPodium
            message={
              event?.upcoming
                ? `Ranking wystartuje ${christmasDate(event.starts_at)}. Do tego czasu możesz trenować.`
                : `Nikt jeszcze nie zagrał w ${meta.label}. Zdobądź pierwsze miejsce!`
            }
          />
        ) : (
          <>
            <ol className="grid grid-cols-3 items-end gap-2 sm:gap-3" aria-label="Podium">
              {PODIUM_ORDER.map((index) => {
                const row = top[index]
                const style = podium[index]
                return (
                  <li key={index} className="flex min-w-0 flex-col items-center gap-2">
                    {row ? (
                      <div className="flex w-full min-w-0 flex-col items-center gap-1">
                        <span
                          className={cn(
                            'relative grid size-12 place-items-center rounded-full bg-[#2b4b3f] text-base font-bold ring-2 ring-offset-2 ring-offset-[#203a31] sm:size-14',
                            style.ring,
                          )}
                        >
                          {index === 0 && <Crown className="absolute -top-5 size-5 fill-[#e2c27f] text-[#e2c27f]" aria-hidden="true" />}
                          {row.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="mt-1 w-full truncate text-center text-xs font-semibold">
                          {row.name}
                          {row.me && <span className="text-[#e9a596]"> (Ty)</span>}
                        </span>
                        <span className="text-sm font-bold tabular-nums text-[#f4ecd8]">
                          {row.score} <span className="text-[10px] font-medium text-[#f4ecd8]/55">{meta.unit}</span>
                        </span>
                      </div>
                    ) : (
                      <span className="h-[6rem]" />
                    )}
                    <button
                      type="button"
                      onClick={() => openPrize(index + 1)}
                      aria-label={`Nagroda za ${index + 1}. miejsce: ${prizeFor(index + 1) ?? 'szczegóły'}`}
                      className={cn(
                        'flex w-full flex-col items-center gap-1.5 rounded-t-2xl rounded-b-lg border border-b-0 bg-gradient-to-b px-1 pt-3 backdrop-blur-sm transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e2c27f]',
                        style.height,
                        style.pillar,
                      )}
                    >
                      <span className={cn('grid size-8 place-items-center rounded-full text-xs font-bold shadow-[0_4px_10px_-4px_rgba(0,0,0,0.5)]', style.medal)}>
                        {index + 1}
                      </span>
                      {index < 2 && prizeFor(index + 1) && (
                        <span className="flex max-w-full items-center gap-1 truncate text-[10px] font-medium text-[#e2c27f]">
                          <Gift className="size-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{prizeFor(index + 1)}</span>
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ol>

            {(rest.length > 0 || (board?.me && !inTop)) && (
              <ol className="flex flex-col gap-1.5" start={4}>
                {rest.map((row) => (
                  <Row key={row.rank} row={row} unit={meta.unit} prize={prizeFor(row.rank)} onPrizeClick={() => openPrize(row.rank)} />
                ))}
                {board?.me && !inTop && <Row row={{ ...board.me, me: true }} unit={meta.unit} prize={null} separated />}
              </ol>
            )}
          </>
        )}

        <FullRankingSheet key={game} game={game} />


        {prizes.length > 0 && (
          <div className="flex flex-col gap-3 rounded-2xl bg-[#f4ecd8] p-3.5 text-[#203a31] sm:p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8a6532]">
              <Gift className="size-3.5" aria-hidden="true" />
              Nagrody pod choinką · {meta.label}
            </p>
            <ul className="grid gap-2 sm:grid-cols-3">
              {prizes.map((prize, i) => (
                <li key={prize.place}>
                  <button
                    type="button"
                    onClick={() => setDetails({ kind: 'prize', prize, gameLabel: meta.label })}
                    className="flex h-full w-full items-center gap-2.5 rounded-xl bg-white/70 p-2 text-left text-xs ring-1 ring-[#e6dbc2] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a86f3c]"
                  >
                    <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold', podium[i]?.medal)}>{prize.place}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold leading-tight">{prize.title}</span>
                      <span className="text-[11px] text-[#8a6532]">Zobacz co zawiera</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setDetails({ kind: 'stars', stars: runnerUpStars, gameLabel: meta.label })}
              className="flex items-center gap-1.5 self-start rounded-md text-xs text-[#4e6157] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a86f3c]"
            >
              <Star className="size-3.5 fill-[#d9b46a] text-[#b98d45]" aria-hidden="true" />
              Miejsca 4-10: po {runnerUpStars} Stars
            </button>
          </div>
        )}
        <PrizeDetailsDialog details={details} finalized={finalized} onClose={() => setDetails(null)} />
      </div>
    </section>
  )
}

function EmptyPodium({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-4 pt-2">
      <ol className="grid w-full grid-cols-3 items-end gap-2 opacity-70 sm:gap-3" aria-hidden="true">
        {PODIUM_ORDER.map((index) => {
          const style = podium[index]
          return (
            <li key={index} className="flex flex-col items-center gap-2">
              <span className="grid size-11 place-items-center rounded-full border border-dashed border-[#f4ecd8]/25 text-[#f4ecd8]/35">
                {index === 0 ? <Trophy className="size-4" /> : <Star className="size-4" />}
              </span>
              <div className={cn('flex w-full flex-col items-center rounded-t-2xl rounded-b-lg border border-b-0 bg-gradient-to-b pt-3', style.height, style.pillar)}>
                <span className={cn('grid size-8 place-items-center rounded-full text-xs font-bold', style.medal)}>{index + 1}</span>
              </div>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-sm font-semibold">Podium czeka na pierwszego gracza</p>
        <p className="max-w-xs text-pretty text-xs text-[#f4ecd8]/60">{message}</p>
      </div>
    </div>
  )
}

function Row({
  row,
  unit,
  prize,
  separated,
  onPrizeClick,
}: {
  row: ChristmasLeaderboardEntry
  unit: string
  prize?: string | null
  separated?: boolean
  onPrizeClick?: () => void
}) {
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-2xl px-3 py-2.5 ring-1',
        row.me ? 'bg-[#e9a596]/15 ring-[#e9a596]/35' : 'bg-white/[0.05] ring-white/[0.07]',
        separated && 'mt-2',
      )}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.08] text-xs font-semibold tabular-nums text-[#f4ecd8]/75">{row.rank}</span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {row.name}
        {row.me && <span className="ml-1.5 text-xs font-semibold text-[#e9a596]">(Ty)</span>}
      </span>
      {prize && (
        <button
          type="button"
          onClick={onPrizeClick}
          aria-label={`Nagroda: ${prize}`}
          className="flex shrink-0 items-center gap-1 rounded-full bg-[#e2c27f]/15 px-2 py-0.5 text-[11px] font-medium text-[#e2c27f] transition-colors hover:bg-[#e2c27f]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e2c27f]"
        >
          <Gift className="size-3" aria-hidden="true" />
          <span className="hidden sm:inline">{prize}</span>
        </button>
      )}
      <span className="text-sm font-bold tabular-nums">
        {row.score} <span className="text-[10px] font-medium text-[#f4ecd8]/55">{unit}</span>
      </span>
    </li>
  )
}
