'use client'

import { useEffect, useState } from 'react'
import { nextNewYearsEve } from '@/lib/catering'

type Left = { d: number; h: number; m: number; s: number }

function compute(): Left {
  const diff = Math.max(0, nextNewYearsEve().midnight.getTime() - Date.now())
  const s = Math.floor(diff / 1000)
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 }
}

const pad = (n: number) => String(n).padStart(2, '0')

export function Countdown({ className = '' }: { className?: string }) {
  const [left, setLeft] = useState<Left | null>(null)

  useEffect(() => {
    const tick = () => setLeft(compute())
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  const cells: [string, string][] = [
    [left ? String(left.d) : '--', 'd'],
    [left ? pad(left.h) : '--', 'h'],
    [left ? pad(left.m) : '--', 'm'],
    [left ? pad(left.s) : '--', 's'],
  ]

  return (
    <div
      className={`inline-flex flex-wrap items-baseline gap-x-2.5 gap-y-1 sm:gap-x-3.5 ${className}`}
      role="timer"
      aria-label="Czas do Sylwestra"
    >
      {cells.map(([value, unit], index) => (
        <div key={unit} className="inline-flex items-baseline">
          <span className="text-2xl font-black leading-none tracking-tight text-white tabular-nums sm:text-3xl">{value}</span>
          <span className="ml-0.5 text-[11px] font-bold uppercase tracking-wider text-white/50 sm:text-xs">{unit}</span>
          {index < cells.length - 1 && (
            <span aria-hidden="true" className="ml-2.5 text-lg font-bold leading-none text-white/25 sm:ml-3.5">
              :
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
