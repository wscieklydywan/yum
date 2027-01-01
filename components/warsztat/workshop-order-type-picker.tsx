'use client'

import { Bike, ShoppingBag, Store, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { orderSources, orderTypeMeta, type OrderSource, type OrderType } from './order-data'

type ManualSource = Exclude<OrderSource, 'yummy' | 'app'>

const TILES: { type: OrderType; icon: LucideIcon; hint: string }[] = [
  { type: 'Na miejscu', icon: Store, hint: 'Klient je przy stoliku' },
  { type: 'Odbiór osobisty', icon: ShoppingBag, hint: 'Pakujemy, klient odbiera' },
  { type: 'Dostawa', icon: Bike, hint: 'Wozimy pod adres' },
]

const PLATFORMS: ManualSource[] = ['glovo', 'pyszne']

type Props = {
  onPick: (type: OrderType, source: ManualSource) => void
}

/** First screen of a new order: one tap decides how the customer orders, the rest of the form follows. */
export function WorkshopOrderTypePicker({ onPick }: Props) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8 overflow-y-auto py-4">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <h3 className="text-balance text-2xl font-black tracking-tight md:text-4xl">Jak zamawia klient?</h3>
        <p className="text-sm text-muted-foreground md:text-base">Wybierz jedno – resztę zmienisz później.</p>
      </div>

      <div className="grid w-full max-w-5xl gap-3 sm:grid-cols-3 md:gap-5">
        {TILES.map(({ type, icon: Icon, hint }) => {
          const meta = orderTypeMeta[type]
          return (
            <button
              key={type}
              type="button"
              onClick={() => onPick(type, 'own')}
              className={cn(
                `type-${meta.tone}`,
                'group flex items-center gap-4 rounded-3xl border-2 border-border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[var(--type)] hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0 sm:flex-col sm:items-start sm:gap-6 sm:p-6 md:p-8',
              )}
            >
              <span className="type-badge grid size-14 shrink-0 place-items-center rounded-2xl md:size-20">
                <Icon className="size-7 md:size-10" aria-hidden="true" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-xl font-black tracking-tight md:text-3xl">{meta.short}</span>
                <span className="text-sm text-muted-foreground md:text-base">{hint}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-xs font-semibold text-muted-foreground">Przepisujesz z platformy?</span>
        {PLATFORMS.map((source) => {
          const meta = orderSources[source]
          return (
            <button
              key={source}
              type="button"
              onClick={() => onPick('Dostawa', source)}
              className="flex h-10 items-center gap-2 rounded-full border border-border bg-card pl-1.5 pr-4 text-sm font-bold transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {meta.logo && <img src={meta.logo} alt="" width={28} height={28} className="size-7 rounded-full" />}
              {meta.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
