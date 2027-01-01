'use client'

import Link from 'next/link'
import { ArrowRight, Sparkles } from 'lucide-react'
import { isSylwesterSeason, nextNewYearsEve } from '@/lib/catering'
import { cn } from '@/lib/utils'

export function CateringAnnouncementBar({
  href = '/catering',
  onSelect,
  className,
}: {
  href?: string
  onSelect?: () => void
  className?: string
}) {
  const sylwester = isSylwesterSeason()
  const year = nextNewYearsEve().year

  const messages = sylwester
    ? [
        `Katering sylwestrowy ${year}`,
        'Zarezerwuj Party Box na 31 grudnia zanim znikną terminy',
        '7 smaków mini burgerów do wyboru',
      ]
    : [
        'Catering Yummy',
        'Zamów Party Box na dziś lub zarezerwuj na imprezę',
        '7 smaków mini burgerów do wyboru',
      ]

  const strip = (
    <span className="inline-flex shrink-0 items-center gap-5 pr-5 text-[11px] font-bold tracking-wide sm:gap-7 sm:pr-7 sm:text-xs">
      {messages.map((msg, i) => (
        <span key={i} className="inline-flex items-center gap-2 whitespace-nowrap">
          {i === 0 ? (
            <Sparkles className="size-3 shrink-0 text-club-gold" aria-hidden="true" />
          ) : (
            <span className="size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          )}
          <span className={i === 0 ? 'font-extrabold text-club-gold' : 'text-ink-foreground/90'}>
            {msg}
          </span>
        </span>
      ))}
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-primary px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
        <span>Sprawdź</span>
        <ArrowRight className="size-2.5" aria-hidden="true" />
      </span>
    </span>
  )

  const sharedClass = cn(
    'group relative block h-8 w-full overflow-hidden border-b border-white/10 bg-[#141110] text-ink-foreground transition-colors hover:bg-[#1c1816]',
    className,
  )
  const label = sylwester ? `Katering sylwestrowy ${year} - przejdź do oferty cateringu` : 'Catering Yummy - przejdź do oferty cateringu'
  const track = (
    <div className="catering-marquee-track flex h-full w-max items-center group-hover:[animation-play-state:paused]">
      {strip}
      {strip}
      {strip}
      {strip}
    </div>
  )

  if (onSelect) {
    return (
      <button type="button" onClick={onSelect} aria-label={label} className={cn(sharedClass, 'cursor-pointer text-left')}>
        {track}
      </button>
    )
  }

  return (
    <Link href={href} aria-label={label} className={sharedClass}>
      {track}
    </Link>
  )
}
