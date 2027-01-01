'use client'

import { toast } from 'sonner'

export function showAddedToCartToast({
  name,
  quantity = 1,
  details,
  onOpenCart,
}: {
  name: string
  quantity?: number
  details?: string[]
  onOpenCart?: () => void
}) {
  const prefix = quantity > 1 ? `${quantity}× ` : ''
  const summary = (details ?? []).filter(Boolean).slice(0, 3).join(' · ')

  toast.success(`${prefix}${name} w koszyku`, {
    ...(summary ? { description: summary } : {}),
    duration: 2800,
    ...(onOpenCart
      ? {
          action: {
            label: 'Koszyk',
            onClick: onOpenCart,
          },
        }
      : {}),
  })
}
