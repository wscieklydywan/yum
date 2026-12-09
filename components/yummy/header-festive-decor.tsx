import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

function Sparkle({ className, delay }: { className?: string; delay: string }) {
  return (
    <svg
      viewBox="0 0 10 10"
      aria-hidden="true"
      className={cn('header-twinkle pointer-events-none absolute fill-[#d9b46a]', className)}
      style={{ animationDelay: delay }}
    >
      <path d="M5 0 Q5.6 4.4 10 5 Q5.6 5.6 5 10 Q4.4 5.6 0 5 Q4.4 4.4 5 0 Z" />
    </svg>
  )
}

function HollySprig({ className, flip }: { className?: string; flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 28 20"
      aria-hidden="true"
      className={cn('pointer-events-none absolute overflow-visible', flip && '-scale-x-100', className)}
    >
      <path d="M14 11 C9 5 4 6 1 9 C4 9 5 12 8 12 C10 12 12 12 14 11 Z" fill="#5e8a6e" />
      <path d="M14 11 C10 15 6 18 3 17 C5 15 5 13 8 13 C10 13 12 12 14 11 Z" fill="#4b765b" />
      <path d="M14 11 C3 9 1 9 1 9" stroke="#3f644d" strokeWidth="0.6" fill="none" opacity="0.6" />
      <circle cx="15.5" cy="9.5" r="2.1" fill="#c8655a" />
      <circle cx="18.4" cy="11.6" r="1.8" fill="#b65449" />
      <circle cx="15.2" cy="12.9" r="1.5" fill="#d27a6e" />
      <circle cx="15" cy="8.9" r="0.6" fill="#fff" opacity="0.7" />
    </svg>
  )
}

export function FestiveLogoFrame({ children }: { children: ReactNode }) {
  return (
    <span className="relative inline-flex">
      <HollySprig className="left-[4%] -bottom-2 h-3.5 w-5 sm:-bottom-2.5 sm:h-4 sm:w-6" />
      <HollySprig flip className="right-[4%] -bottom-0.5 h-3.5 w-5 sm:-bottom-1 sm:h-4 sm:w-6" />
      <Sparkle className="-left-3 top-0 size-2 sm:-left-4 sm:size-2.5" delay="0s" />
      <Sparkle className="-left-1 top-1/2 size-1.5" delay="1.2s" />
      <Sparkle className="-right-3 top-1 size-1.5 sm:-right-4 sm:size-2" delay="0.6s" />
      <Sparkle className="-right-1 bottom-1/3 size-1" delay="1.8s" />
      <Sparkle className="left-1/2 -bottom-1 size-1" delay="2.3s" />
      {children}
    </span>
  )
}
