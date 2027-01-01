'use client'

import { useEffect, useRef, useState } from 'react'
import { Star } from 'lucide-react'
import { onPointsBurst } from '@/lib/points-burst'
import { cn } from '@/lib/utils'

type Float = { id: number; delta: number; x: number; y: number }
type Wallet = { from: number; to: number; key: number }

const WALLET_MS = 2400
const COUNT_MS = 900

function Coin({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#ffd978] to-[#e0a43a] shadow-[inset_0_-1px_0_rgba(0,0,0,0.15),0_1px_2px_rgba(0,0,0,0.2)] ring-1 ring-[#b9831f]/40',
        className,
      )}
    >
      <Star className="size-[55%] fill-white/90 text-white/90" />
    </span>
  )
}

function CountUp({ from, to }: { from: number; to: number }) {
  const [value, setValue] = useState(from)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return void setValue(to)
    let frame = 0
    const start = performance.now() + 250
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / COUNT_MS))
      const eased = 1 - Math.pow(1 - t, 3)
      setValue(Math.round(from + (to - from) * eased))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [from, to])
  return <>{value.toLocaleString('pl-PL')}</>
}

/** Pływające „+100 pkt” nad miejscem tapnięcia i mały portfel u góry, w którym saldo podskakuje do nowej wartości. */
export function ClubPointsBurst() {
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const [floats, setFloats] = useState<Float[]>([])
  const [wallet, setWallet] = useState<Wallet | null>(null)
  const [delta, setDelta] = useState(0)

  useEffect(() => {
    const track = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY }
    }
    window.addEventListener('pointerdown', track, { capture: true, passive: true })
    let hideTimer = 0
    const off = onPointsBurst(({ delta, total }) => {
      const id = Date.now() + Math.random()
      const at = pointer.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 }
      setFloats((current) => [...current, { id, delta, x: at.x, y: at.y }])
      window.setTimeout(() => setFloats((current) => current.filter((f) => f.id !== id)), 1300)
      setDelta(delta)
      setWallet((current) => ({ from: current ? current.to : total - delta, to: total, key: id }))
      window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => setWallet(null), WALLET_MS)
    })
    return () => {
      window.removeEventListener('pointerdown', track, { capture: true })
      window.clearTimeout(hideTimer)
      off()
    }
  }, [])

  return (
    <div className="pointer-events-none fixed inset-0 z-[80]" aria-hidden="true">
      {floats.map((f) => (
        <span
          key={f.id}
          style={{ left: f.x, top: f.y }}
          className={cn(
            'animate-points-float absolute flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-sm font-black tabular-nums shadow-md',
            f.delta > 0 ? 'bg-[#1f7a4a] text-white' : 'bg-ink text-ink-foreground',
          )}
        >
          <Coin className="size-4" />
          {f.delta > 0 ? '+' : '−'}
          {Math.abs(f.delta).toLocaleString('pl-PL')} pkt
        </span>
      ))}
      {wallet && (
        <div
          key={wallet.key}
          className="animate-wallet-in absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink py-1.5 pl-1.5 pr-3 text-ink-foreground shadow-lg ring-1 ring-white/10"
        >
          <Coin className="animate-coin-bounce size-6" />
          <span className="text-sm font-black tabular-nums">
            <CountUp from={wallet.from} to={wallet.to} />
          </span>
          <span className={cn('text-[11px] font-bold tabular-nums', delta > 0 ? 'text-[#5fd197]' : 'text-ink-foreground/60')}>
            {delta > 0 ? '+' : '−'}
            {Math.abs(delta).toLocaleString('pl-PL')}
          </span>
        </div>
      )}
      <span className="sr-only" role="status">
        {wallet ? `Saldo: ${wallet.to} Stars` : ''}
      </span>
    </div>
  )
}
