'use client'

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type HeroTone = 'good' | 'warn' | 'bad' | 'neutral'
export type HeroSegment = { key: string; label: string; value: number; color: string }
export type HeroCellData = { label: string; value: string; hint?: string; dot?: string; strong?: boolean }

const valueTone: Record<HeroTone, string> = { good: 'text-emerald-400', warn: 'text-amber-300', bad: 'text-red-400', neutral: 'text-white' }

/** Dark headline card shared by the analytics screens, matching the KPI tiles on the marketing desk. */
export function HeroPanel({ id, eyebrow, value, tone = 'neutral', icon: Icon, sentence, segments, segmentsNote, cells, footer, action }: {
  id: string
  eyebrow: string
  value: string
  tone?: HeroTone
  icon?: LucideIcon
  sentence?: ReactNode
  segments?: HeroSegment[]
  segmentsNote?: string
  cells: HeroCellData[]
  footer?: ReactNode
  action?: ReactNode
}) {
  const total = segments?.reduce((sum, s) => sum + Math.max(0, s.value), 0) ?? 0
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-2xl bg-zinc-900 p-4 text-white sm:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p id={id} className="text-xs font-bold uppercase tracking-[0.16em] text-white/55">{eyebrow}</p>
          <p className={cn('mt-1.5 flex flex-wrap items-center gap-2 text-4xl font-black tabular-nums tracking-tight sm:text-5xl', valueTone[tone])}>
            {Icon && <Icon className="size-8 shrink-0 sm:size-9" aria-hidden="true" />}
            {value}
          </p>
          {sentence && <p className="mt-2 text-pretty text-sm text-white/75 sm:text-base">{sentence}</p>}
        </div>
        {action}
      </div>

      {segments && (
        <div className="mt-5">
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-white/10" role="img" aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(', ')}>
            {total > 0 && segments.map((s) => s.value > 0 && <div key={s.key} className={s.color} style={{ width: `${(s.value / total) * 100}%` }} />)}
          </div>
          {segmentsNote && <p className="mt-1.5 text-[11px] text-white/50">{segmentsNote}</p>}
        </div>
      )}

      <dl className={cn('mt-4 grid grid-cols-2 gap-2', cells.length >= 4 && 'lg:grid-cols-4', cells.length === 3 && 'lg:grid-cols-3')}>
        {cells.map((cell) => (
          <div key={cell.label} className={cn('min-w-0 rounded-xl p-3', cell.strong ? 'bg-emerald-400/10 ring-1 ring-emerald-400/30' : 'bg-white/5')}>
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-white/60">
              {cell.dot && <span className={cn('size-2 shrink-0 rounded-full', cell.dot)} aria-hidden="true" />}
              <span className="truncate">{cell.label}</span>
            </dt>
            <dd className={cn('mt-1 text-lg font-black tabular-nums sm:text-xl', cell.strong && 'text-emerald-300')}>{cell.value}</dd>
            {cell.hint && <dd className="text-[11px] text-white/45">{cell.hint}</dd>}
          </div>
        ))}
      </dl>
      {footer && <p className="mt-3 border-t border-white/10 pt-3 text-xs leading-relaxed text-white/50">{footer}</p>}
    </section>
  )
}

const tipTone = { good: 'border-emerald-200 bg-emerald-50 text-emerald-950', warn: 'border-amber-200 bg-amber-50 text-amber-950', info: 'border-sky-100 bg-sky-50 text-sky-950' } as const

/** Short "what this means / what to do" card shown under the hero. */
export function Insight({ icon: Icon, title, children, tone = 'info' }: { icon: LucideIcon; title: string; children: ReactNode; tone?: keyof typeof tipTone }) {
  return (
    <div className={cn('flex min-w-0 items-start gap-3 rounded-2xl border p-3 sm:p-4', tipTone[tone])}>
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-extrabold">{title}</p>
        <p className="mt-0.5 text-pretty text-sm opacity-80">{children}</p>
      </div>
    </div>
  )
}
