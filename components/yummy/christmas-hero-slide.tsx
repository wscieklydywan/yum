'use client'

import Image from 'next/image'
import { Gamepad2, Star, Ticket, Trophy } from 'lucide-react'
import { heroSlideContentClass } from './hero-slide-cta'
import { Snowfall } from './christmas-decor'
import { christmasDate, openClubGames, type ChristmasState } from '@/lib/christmas'
import { pixelButtonCorners, pixelCorners } from '@/components/club/christmas/game-shell'
import { cn } from '@/lib/utils'

const games = [
  { title: 'Świąteczny Burger', tagline: 'Ułóż najwyższą wieżę', image: '/images/game-tile-stack.webp', accent: '#d71f16' },
  { title: 'Łap Prezenty', tagline: 'Paczki gubione przez Mikołaja', image: '/images/game-tile-gift.webp', accent: '#1f7a4a' },
]

export function ChristmasHeroSlide({ state }: { state: ChristmasState }) {
  const topPrize = state.prizes.find((prize) => Number(prize.place) === 1)
  const perks = [
    { icon: Trophy, label: topPrize ? `1. miejsce: ${topPrize.short}` : 'Nagrody TOP 10' },
    { icon: Ticket, label: 'Kupony za zadania' },
    { icon: Star, label: `Miejsca 4–10: ${state.runner_up_stars} Stars` },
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
