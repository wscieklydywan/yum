'use client'

import Image from 'next/image'
import { Check } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatPrice, type Product } from '@/lib/menu'
import { cn } from '@/lib/utils'

export type CouponPickerOption = { product: Product; price: number }

export function CouponPickerDialog({
  open,
  onOpenChange,
  title,
  description,
  options,
  selectedId,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  options: CouponPickerOption[]
  selectedId?: string | null
  onPick: (product: Product) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="px-5 pt-5">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ul className="flex max-h-[60dvh] flex-col gap-2 overflow-y-auto overscroll-contain px-5 pb-5">
          {options.map(({ product, price }) => {
            const selected = product.id === selectedId
            return (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => onPick(product)}
                  aria-pressed={selected}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border bg-card p-2.5 text-left transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-primary',
                    selected && 'border-primary ring-2 ring-primary/20',
                  )}
                >
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-cream">
                    <Image src={product.image || '/placeholder.svg'} alt="" fill sizes="48px" className="object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-bold leading-tight">{product.name}</span>
                    <span className="mt-0.5 flex items-baseline gap-1.5 font-mono text-xs tabular-nums">
                      <span className="font-bold text-primary">{price <= 0 ? 'GRATIS' : formatPrice(price)}</span>
                      {price < product.price && <span className="text-muted-foreground line-through">{formatPrice(product.price)}</span>}
                    </span>
                  </span>
                  {selected && <Check className="size-5 shrink-0 text-primary" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
