'use client'

import Image from 'next/image'
import { Crown, Gamepad2, Gift, Layers, Star, Ticket, Trophy } from 'lucide-react'
import { heroSlideContentClass } from './hero-slide-cta'
import { Snowfall } from './christmas-decor'
import { christmasDate, openClubGames, type ChristmasState, type ChristmasWinner } from '@/lib/christmas'
import { pixelButtonCorners, pixelCorners } from '@/components/club/christmas/game-shell'
import { cn } from '@/lib/utils'

const games = [
  { title: 'Świąteczny Burger', tagline: 'Ułóż najwyższą wieżę', image: '/images/game-tile-stack.webp', accent: '#d71f16' },
  { title: 'Łap Prezenty', tagline: 'Paczki gubione przez Mikołaja', image: '/images/game-tile-gift.webp', accent: '#1f7a4a' },
]

const WINNER_MEDALS = ['bg-[#f1c572] text-[#2a1a0c]', 'bg-[#d8dee2] text-[#1f2428]', 'bg-[#e3a87b] text-[#2a170c]']

function WinnersBoardCard({ title, unit, accent, icon: Icon, rows }: {
  title: string
  unit: string
  accent: string
  icon: typeof Layers
  rows: ChristmasWinner[]
}) {
  return (
    <li className={cn('w-72 p-1 lg:w-[21rem]', pixelCorners)} style={{ backgroundColor: accent }}>
      <div className={cn('flex flex-col gap-2 bg-[#05070d] p-3.5', pixelCorners)}>
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
          <span className="flex items-center gap-1.5 font-mono text-xs font-black uppercase text-white">
            <Icon className="size-3.5 text-[#f1c572]" aria-hidden="true" />
            {title}
          </span>
          <span className="font-mono text-[10px] font-bold uppercase text-[#f1c572]">TOP 3</span>
        </div>
        <ol className="flex flex-col gap-1.5">
          {rows.slice(0, 3).map((row) => (
            <li key={row.place} className="flex items-center gap-2 text-xs">
              <span className={cn('grid size-5 shrink-0 place-items-center font-mono text-[10px] font-black', WINNER_MEDALS[row.place - 1] ?? 'bg-white/15 text-white', pixelButtonCorners)}>
                {row.place}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold text-white">
                {row.name}
                {row.me && <span className="ml-1 text-[10px] text-[#f1c572]">(Ty)</span>}
              </span>
              <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-[#f1c572]">
                {row.score} {unit}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </li>
  )
}

function ChristmasWinnersSlide({ state }: { state: ChristmasState }) {
  const stackWinners = state.winners?.stack ?? []
  const giftWinners = state.winners?.gift ?? []
  const topStack = stackWinners[0]
  const topGift = giftWinners[0]

  return (
    <div className={cn(heroSlideContentClass, 'bg-[#05070d] text-white')}>
      <Image
        src="/images/christmas-game-hero.webp"
        alt=""
        fill
        sizes="100vw"
        className="object-cover object-right opacity-45 [image-rendering:pixelated] md:hidden"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#05070d] via-[#05070d]/90 to-[#05070d]/35 md:to-[#05070d]/65" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:24px_24px]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_2px,rgba(0,0,0,0.3)_2px,rgba(0,0,0,0.3)_3px)]" />
      <Snowfall count={18} className="[--fall:720px]" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3 bg-[repeating-linear-gradient(90deg,#d71f16_0,#d71f16_12px,#f1c572_12px,#f1c572_24px,#1f7a4a_24px,#1f7a4a_36px)] sm:h-4" />

      <div className="relative flex w-full items-end justify-between gap-8">
        <div className="flex max-w-xl flex-col items-start">
          <p className={cn('flex items-center gap-1.5 bg-[#f1c572] px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-[0.18em] text-[#2a1a0c] sm:px-3 sm:py-1.5 sm:text-xs', pixelButtonCorners)}>
            <Trophy className="size-3 sm:size-3.5" aria-hidden="true" />
            Finał świątecznych gier
          </p>
          <h2 className="mt-3 font-mono text-[1.375rem] font-black uppercase leading-[1.05] tracking-tight [text-shadow:3px_3px_0_#d71f16,6px_6px_0_#000] sm:mt-6 sm:text-6xl lg:text-7xl">
            Znamy
            <br />
            <span className="text-[#f1c572]">zwycięzców!</span>
          </h2>
          <p className="mt-2 max-w-[16.5rem] text-[11.5px] leading-snug text-white/80 sm:mt-5 sm:max-w-md sm:text-lg">
            <span className="sm:hidden">Nagrody dla TOP 10 obu gier zostały rozdane.</span>
            <span className="hidden sm:inline">
              Świąteczny Burger i Łap Prezenty dobiegły końca. Kupony dla podium oraz Stars dla miejsc 4-10 już czekają na kontach!
            </span>
          </p>

          {(topStack || topGift) && (
            <div className="mt-2.5 flex flex-wrap gap-1.5 md:hidden">
              {topStack && (
                <span className={cn('inline-flex items-center gap-1 bg-white/10 px-2 py-1 font-mono text-[10px] font-bold text-white', pixelButtonCorners)}>
                  <Crown className="size-3 text-[#f1c572]" aria-hidden="true" />
                  Burger: {topStack.name} ({topStack.score})
                </span>
              )}
              {topGift && (
                <span className={cn('inline-flex items-center gap-1 bg-white/10 px-2 py-1 font-mono text-[10px] font-bold text-white', pixelButtonCorners)}>
                  <Gift className="size-3 text-[#f1c572]" aria-hidden="true" />
                  Prezenty: {topGift.name} ({topGift.score})
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={openClubGames}
            className={cn(
              'mt-3.5 inline-flex h-10 items-center gap-2 bg-primary px-4 font-mono text-xs font-black uppercase tracking-wider text-white shadow-[inset_-3px_-3px_0_rgba(0,0,0,0.35),inset_3px_3px_0_rgba(255,255,255,0.3)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 sm:mt-7 sm:h-14 sm:px-7 sm:text-base',
              pixelButtonCorners,
            )}
          >
            <Trophy className="size-4" aria-hidden="true" />
            Zobacz podium i wyniki
          </button>
        </div>

        <ul className="hidden shrink-0 flex-col gap-3 md:flex" aria-label="Zwycięzcy obu gier">
          {stackWinners.length > 0 && (
            <WinnersBoardCard title="Świąteczny Burger" unit="pięter" accent="#d71f16" icon={Layers} rows={stackWinners} />
          )}
          {giftWinners.length > 0 && (
            <WinnersBoardCard title="Łap Prezenty" unit="pkt" accent="#1f7a4a" icon={Gift} rows={giftWinners} />
          )}
        </ul>
      </div>
    </div>
  )
}

export function ChristmasHeroSlide({ state }: { state: ChristmasState }) {
  if (state.ended && state.finalized) return <ChristmasWinnersSlide state={state} />
  const topPrize = state.prizes.find((prize) => Number(prize.place) === 1)
  const perks = [
    { icon: Trophy, label: topPrize ? `1. miejsce: ${topPrize.short}` : 'Nagrody TOP 10' },
    { icon: Ticket, label: 'Kupony za zadania' },
    { icon: Star, label: `Miejsca 4-10: ${state.runner_up_stars} Stars` },
  ]

  return (
    <div className={cn(heroSlideContentClass, 'bg-[#05070d] text-white')}>
      <Image
        src="/images/game-tile-stack.webp"
        alt=""
        fill
        sizes="100vw"
        className="object-cover object-right opacity-70 [image-rendering:pixelated] md:hidden"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#05070d] via-[#05070d]/85 to-[#05070d]/20 md:to-[#05070d]/60" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:24px_24px]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_2px,rgba(0,0,0,0.3)_2px,rgba(0,0,0,0.3)_3px)]" />
      <Snowfall count={18} className="[--fall:720px]" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3 bg-[repeating-linear-gradient(90deg,#d71f16_0,#d71f16_12px,#f1c572_12px,#f1c572_24px,#1f7a4a_24px,#1f7a4a_36px)] sm:h-4" />

      <div className="relative flex w-full items-end justify-between gap-10">
        <div className="flex max-w-xl flex-col items-start">
          <p className={cn('flex items-center gap-1.5 bg-[#f1c572] px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-[0.18em] text-[#2a1a0c] sm:px-3 sm:py-1.5 sm:text-xs', pixelButtonCorners)}>
            <Gamepad2 className="size-3 sm:size-3.5" aria-hidden="true" />
            {state.active ? `Gramy do ${christmasDate(state.ends_at, true)}` : `Start ${christmasDate(state.starts_at)}`}
          </p>
          <h2 className="mt-3 font-mono text-[1.375rem] font-black uppercase leading-[1.05] tracking-tight [text-shadow:3px_3px_0_#d71f16,6px_6px_0_#000] sm:mt-6 sm:text-6xl lg:text-7xl">
            Świąteczne
            <br />
            <span className="text-[#f1c572]">gierki</span> i wyzwania
          </h2>
          <p className="mt-2 max-w-[15rem] text-[11.5px] leading-snug text-white/80 sm:mt-6 sm:max-w-md sm:text-lg">
            <span className="sm:hidden">2 gry, zadania i kupony na jedzenie gratis</span>
            <span className="hidden sm:inline">Dwie retro gierki, świąteczne zadania i kupony na jedzenie. Najlepsi gracze wygrywają ucztę w Yummy.</span>
          </p>
          <ul className="mt-5 hidden flex-wrap gap-2 sm:flex">
            {perks.map(({ icon: Icon, label }) => (
              <li key={label} className={cn('flex items-center gap-1.5 bg-white/10 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wide', pixelButtonCorners)}>
                <Icon className="size-3.5 text-[#f1c572]" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={openClubGames}
            className={cn(
              'mt-4 inline-flex h-10 items-center gap-2 bg-primary px-4 font-mono text-xs font-black uppercase tracking-wider text-white shadow-[inset_-3px_-3px_0_rgba(0,0,0,0.35),inset_3px_3px_0_rgba(255,255,255,0.3)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 sm:mt-8 sm:h-14 sm:px-7 sm:text-base',
              pixelButtonCorners,
            )}
          >
            <span aria-hidden="true" className="animate-pulse">{'▶'}</span>
            {state.active ? 'Press start' : 'Zobacz nagrody'}
          </button>
        </div>

        <ul className="hidden shrink-0 flex-col gap-4 md:flex" aria-label="Gry">
          {games.map((game, i) => (
            <li key={game.title} className={cn('w-72 p-1 lg:w-80', pixelCorners, i === 1 && 'md:translate-x-10')} style={{ backgroundColor: game.accent }}>
              <div className={cn('relative isolate flex h-36 flex-col justify-end overflow-hidden bg-[#05070d] p-4', pixelCorners)}>
                <Image src={game.image} alt="" fill sizes="320px" className="-z-10 object-cover object-right [image-rendering:pixelated]" />
                <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#05070d] via-[#05070d]/40 to-transparent" />
                <span className="font-mono text-sm font-black uppercase [text-shadow:2px_2px_0_#000]">{game.title}</span>
                <span className="font-mono text-[11px] uppercase text-white/70">{game.tagline}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
