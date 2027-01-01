import { Timer } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { KitchenOrder } from './order-data'
import { useNow } from './use-now'

export function elapsedSeconds(receivedAt: string | undefined, now: number | null, endedAt?: string) {
  if (!receivedAt || now === null) return null
  const start = Date.parse(receivedAt)
  const end = endedAt ? Date.parse(endedAt) : now
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  return Math.max(0, Math.floor((end - start) / 1000))
}

export function formatElapsed(seconds: number | null) {
  if (seconds === null) return '—:—'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return `${hours > 0 ? `${hours}:` : ''}${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

export function OrderTimer({ order, caption, large = false }: { order: KitchenOrder; caption?: string; large?: boolean }) {
  const now = useNow()
  // Scheduled orders use ScheduledCountdown instead of an elapsed "Od przyjęcia" timer that looks falsely late.
  if (order.scheduledFor && Number.isFinite(Date.parse(order.scheduledFor))) return null
  const seconds = elapsedSeconds(order.receivedAt, now, order.handedOffAt)
  const level = order.handedOff ? 'complete' : seconds !== null && seconds >= 1200 ? 'late' : seconds !== null && seconds >= 600 ? 'warning' : 'normal'
  return (
    <div className={cn('order-timer flex items-center justify-between gap-2 rounded-lg', large ? 'px-3 py-2' : 'px-3 py-2', `timer-${level}`)}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={cn('flex items-center gap-1.5 font-medium', large ? 'text-[13px] font-bold' : 'text-[11px]')}><Timer className={cn('shrink-0', large ? 'size-4' : 'size-3.5')} aria-hidden="true" />{order.handedOff ? 'Czas do wydania' : 'Od przyjęcia'}</span>
        {caption && <span className="truncate text-[11px] font-medium opacity-75">{caption}</span>}
      </span>
      <span role="timer" aria-live="off" aria-label={order.handedOff ? 'Czas od przyjęcia do wydania' : 'Czas od przyjęcia zamówienia'} className={cn('font-mono font-bold leading-none tracking-tight tabular-nums', large ? 'text-xl' : 'text-lg')}>{formatElapsed(seconds)}</span>
    </div>
  )
}
