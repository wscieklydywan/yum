'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { BookOpen, Check, Play, Volume2, VolumeX, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Stepped "8-bit" corners shared by the launcher tile and its buttons. */
export const pixelCorners = '[clip-path:polygon(0_8px,4px_8px,4px_4px,8px_4px,8px_0,calc(100%-8px)_0,calc(100%-8px)_4px,calc(100%-4px)_4px,calc(100%-4px)_8px,100%_8px,100%_calc(100%-8px),calc(100%-4px)_calc(100%-8px),calc(100%-4px)_calc(100%-4px),calc(100%-8px)_calc(100%-4px),calc(100%-8px)_100%,8px_100%,8px_calc(100%-4px),4px_calc(100%-4px),4px_calc(100%-8px),0_calc(100%-8px))]'
export const pixelButtonCorners = '[clip-path:polygon(0_4px,4px_4px,4px_0,calc(100%-4px)_0,calc(100%-4px)_4px,100%_4px,100%_calc(100%-4px),calc(100%-4px)_calc(100%-4px),calc(100%-4px)_100%,4px_100%,4px_calc(100%-4px),0_calc(100%-4px))]'

/** Collapsed game entry: a pixel-art arcade cabinet tile with the game's art and a play button. */
export function GameLauncherBar({ icon, title, tagline, meta, accent, image, onPlay }: {
  icon: ReactNode
  title: string
  tagline: string
  meta?: ReactNode
  accent: string
  image: string
  onPlay: () => void
}) {
  return (
    <button
      type="button"
      onClick={onPlay}
      aria-label={`Zagraj: ${title}`}
      className={cn('group relative block w-full min-w-0 p-1 text-left focus-visible:outline-none', pixelCorners)}
      style={{ backgroundColor: accent }}
    >
      <span className={cn('relative isolate flex h-48 min-w-0 flex-col overflow-hidden bg-[#05070d] p-4 text-white sm:h-48 sm:p-5', pixelCorners)}>
        <Image
          src={image}
          alt=""
          fill
          sizes="(min-width: 1280px) 40vw, (min-width: 640px) 70vw, 100vw"
          className="-z-20 object-cover object-right [image-rendering:pixelated] transition-transform duration-500 group-hover:scale-[1.04]"
        />
        <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#05070d]/95 via-[#05070d]/70 to-transparent" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_2px,rgba(0,0,0,0.18)_2px,rgba(0,0,0,0.18)_3px)]" />

        <span className="flex items-center gap-2">
          <span className={cn('grid size-8 shrink-0 place-items-center text-white [&_svg]:size-4', pixelButtonCorners)} style={{ backgroundColor: accent }}>
            {icon}
          </span>
          <span className="bg-black/50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#f1c572]">
            {meta ?? 'Insert coin'}
          </span>
        </span>
        <span className="mt-2.5 block max-w-[70%] font-mono text-lg font-black uppercase leading-tight tracking-tight [text-shadow:2px_2px_0_#000,0_0_0_#000] sm:text-2xl">
          {title}
        </span>
        <span className="mt-1 line-clamp-2 block max-w-[62%] text-xs leading-snug text-white/80 [text-shadow:1px_1px_0_#000] sm:text-sm">
          {tagline}
        </span>
        <span
          className={cn('mt-auto inline-flex h-10 w-fit items-center gap-2 px-4 font-mono text-sm font-black uppercase tracking-widest text-white shadow-[inset_-3px_-3px_0_rgba(0,0,0,0.35),inset_3px_3px_0_rgba(255,255,255,0.3)] transition-transform group-hover:-translate-y-0.5 group-active:translate-y-0.5 group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-white', pixelButtonCorners)}
          style={{ backgroundColor: accent }}
        >
          <Play className="size-4 fill-current" aria-hidden="true" />
          <span className="motion-safe:group-hover:animate-pulse">Zagraj</span>
        </span>
      </span>
    </button>
  )
}

/** Full-screen stage the game mounts into only while open, so nothing renders in the background. */
export function GameFullscreen({ open, title, onClose, children }: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
      opener?.focus?.()
    }
  }, [open, onClose])

  if (!open || !mounted) return null

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex flex-col bg-[#070b14] text-white outline-none"
    >
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)]">
        <p className="truncate text-sm font-black uppercase italic tracking-wide">{title}</p>
        <button
          type="button"
          onClick={onClose}
          className="grid size-10 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          aria-label="Zamknij grę"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-stretch justify-center pb-[env(safe-area-inset-bottom)]">
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function MuteButton({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onToggle}
      aria-pressed={muted}
      aria-label={muted ? 'Włącz dźwięk' : 'Wycisz dźwięk'}
      className="pointer-events-auto grid size-9 place-items-center rounded-full bg-black/35 text-white transition-colors hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {muted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}
    </button>
  )
}

export type RuleTone = 'good' | 'bad' | 'neutral'
export type RuleItem = { icon: ReactNode; text: string; badge?: string; tone?: RuleTone }
export type RuleSection = { heading: string; items: RuleItem[] }

const TONE_CLASS: Record<RuleTone, string> = {
  good: 'bg-[#1f7a4a]/35 text-[#8ef0b8] ring-[#8ef0b8]/30',
  bad: 'bg-[#d71f16]/30 text-[#ffb3ab] ring-[#ffb3ab]/30',
  neutral: 'bg-white/10 text-white/85 ring-white/15',
}

/** Two-step start overlay: a clean play screen and a separate rules screen with a "Rozumiem" button. */
export function GameIntro({ icon, accent, title, subtitle, meta, sections, ranking, onPlay }: {
  icon: ReactNode
  accent: string
  title: string
  subtitle: string
  meta?: ReactNode
  sections: RuleSection[]
  ranking?: ReactNode
  onPlay: () => void
}) {
  const [view, setView] = useState<'start' | 'rules'>('start')
  const primaryRef = useRef<HTMLButtonElement>(null)
  const firstRender = useRef(true)

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    primaryRef.current?.focus()
  }, [view])

  if (view === 'rules') {
    return (
      <div className="absolute inset-0 z-10 flex flex-col bg-[#070b14]/90 text-white backdrop-blur-sm" role="region" aria-labelledby="game-rules-title">
        <div className="flex shrink-0 flex-col items-center gap-1 px-14 pb-3 pt-5 text-center">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/55">{title}</p>
          <h2 id="game-rules-title" className="text-2xl font-black uppercase italic leading-none tracking-tight">Zasady gry</h2>
        </div>
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-4 pb-4">
          <div className="mx-auto flex max-w-sm flex-col gap-4">
            {sections.map((section) => (
              <section key={section.heading} className="flex flex-col gap-2" aria-label={section.heading}>
                <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.18em]" style={{ color: accent === '#d71f16' ? '#ff9a92' : '#8ef0b8' }}>{section.heading}</h3>
                <ul className="flex flex-col gap-1.5">
                  {section.items.map((item) => (
                    <li key={item.text} className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-2 ring-1 ring-white/10">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-black/30">{item.icon}</span>
                      <span className="min-w-0 flex-1 text-pretty text-sm font-bold leading-snug">{item.text}</span>
                      {item.badge && (
                        <span className={cn('shrink-0 rounded-full px-2 py-1 text-[11px] font-black tabular-nums ring-1', TONE_CLASS[item.tone ?? 'neutral'])}>
                          {item.badge}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 justify-center border-t border-white/10 bg-[#070b14]/80 p-4">
          <button
            ref={primaryRef}
            type="button"
            onClick={() => setView('start')}
            className="inline-flex h-12 w-full max-w-60 items-center justify-center gap-2 rounded-full px-6 text-sm font-black uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            style={{ backgroundColor: accent }}
          >
            <Check className="size-4" aria-hidden="true" />
            Rozumiem
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="absolute inset-0 z-10 touch-pan-y overflow-y-auto overscroll-contain bg-[#070b14]/65 text-white">
    <div className="flex min-h-full flex-col items-center justify-center gap-6 p-6 text-center">
      <span
        className="grid size-20 place-items-center rounded-3xl text-white"
        style={{ backgroundColor: accent, boxShadow: `0 0 0 6px ${accent}33, 0 18px 48px -12px ${accent}` }}
      >
        {icon}
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-balance text-4xl font-black uppercase italic leading-none tracking-tight sm:text-5xl">{title}</h2>
        <p className="font-script text-2xl text-[#f1c572] sm:text-3xl">{subtitle}</p>
        {meta && <p className="mx-auto mt-1 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/80">{meta}</p>}
      </div>
      <div className="flex w-full max-w-60 flex-col gap-2.5">
        <button
          ref={primaryRef}
          type="button"
          onClick={onPlay}
          className="inline-flex h-14 items-center justify-center gap-2 rounded-full text-base font-black uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          style={{ backgroundColor: accent }}
        >
          <Play className="size-5 fill-current" aria-hidden="true" />
          Zagraj
        </button>
        <button
          type="button"
          onClick={() => setView('rules')}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-bold uppercase tracking-wide text-white ring-1 ring-white/20 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <BookOpen className="size-4" aria-hidden="true" />
          Zasady gry
        </button>
      </div>
      {ranking}
    </div>
    </div>
  )
}

export const gameStageClass = cn('relative h-full w-full max-w-[min(100vw,78svh)] touch-none select-none overflow-hidden sm:rounded-t-3xl')

export function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one
  const d = n % 10
  const t = n % 100
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many
}

/** Runs heavy one-off work (baking scenery) when the browser has spare time, so it never lands mid-animation. */
export function scheduleIdle(cb: () => void): number {
  if (typeof window.requestIdleCallback === 'function') return window.requestIdleCallback(cb, { timeout: 1500 })
  return window.setTimeout(cb, 120)
}

export function cancelIdle(id: number) {
  if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(id)
  else window.clearTimeout(id)
}

/** Stable key for the current canvas size, used to skip duplicate ResizeObserver callbacks. */
export function sizeKey(wrap: HTMLElement) {
  return `${wrap.clientWidth}x${wrap.clientHeight}@${window.devicePixelRatio || 1}`
}

/** Canvas sizing shared by the games; lowers resolution on very large screens to keep 60 fps. */
export function fitCanvas(canvas: HTMLCanvasElement, wrap: HTMLElement) {
  const width = wrap.clientWidth
  const height = wrap.clientHeight
  const dpr = Math.min(window.devicePixelRatio || 1, width * height > 900_000 ? 1.25 : 2)
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { width, height, dpr }
}
