'use client'

import { useMemo, useState } from 'react'
import { MousePointerClick, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { formatPrice } from '@/lib/menu'
import { ProductBadge, SeasonalBadge } from '@/components/yummy/product-card'
import { ProductDetails } from '@/components/yummy/product-dialog'
import { ProductPhoto } from '@/components/yummy/product-photo'
import { cn } from '@/lib/utils'
import { buildPreviewProduct, type MenuDraft, type WorkshopGroup } from './menu-types'

export type PreviewMode = 'modal' | 'card'

export function MenuProductPreview({
  draft,
  groups,
  categoryLabel,
  mode: controlledMode,
  onModeChange,
}: {
  draft: MenuDraft
  groups: WorkshopGroup[]
  categoryLabel: string
  mode?: PreviewMode
  onModeChange?: (mode: PreviewMode) => void
}) {
  const [internalMode, setInternalMode] = useState<PreviewMode>('modal')
  const mode = controlledMode ?? internalMode
  const setMode = (next: PreviewMode) => {
    setInternalMode(next)
    onModeChange?.(next)
  }

  const product = useMemo(() => buildPreviewProduct(draft, groups), [draft, groups])
  const prices = product.variants?.map((variant) => variant.price) ?? []
  const cardPrice = prices.length > 1 && Math.min(...prices) !== Math.max(...prices) ? `od ${formatPrice(Math.min(...prices))}` : formatPrice(product.price)
  const resetKey = JSON.stringify([product.variants?.map((variant) => variant.id), product.modifierGroups?.map((group) => [group.id, group.min, group.max, group.options.length])])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1 rounded-xl bg-white/80 p-1 ring-1 ring-[#e2dad0]">
        <button
          type="button"
          onClick={() => setMode('modal')}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors',
            mode === 'modal' ? 'bg-[#262220] text-white shadow-sm' : 'text-[#6c645c] hover:text-[#262220]',
          )}
        >
          <MousePointerClick className="size-3.5" aria-hidden="true" />
          Okno po kliknięciu
        </button>
        <button
          type="button"
          onClick={() => setMode('card')}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors',
            mode === 'card' ? 'bg-[#262220] text-white shadow-sm' : 'text-[#6c645c] hover:text-[#262220]',
          )}
        >
          Karta w menu
        </button>
      </div>

      {mode === 'modal' ? (
        <div className="overflow-hidden rounded-3xl bg-[#f5f2ee] shadow-sm ring-1 ring-[#ddd4c9]">
          <ProductDetails
            key={resetKey}
            standalone
            product={product}
            onAdd={(line) =>
              toast.success(`Podgląd: ${line.quantity}× ${line.name} – ${formatPrice(line.unitPrice * line.quantity)}`, {
                description: line.details.join(', ') || 'Bez dodatków',
              })
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 pt-1">
          <p className="text-center text-[11px] font-medium text-[#756c63]">
            Kategoria: <span className="font-bold text-[#262220]">{categoryLabel}</span>
          </p>
          <article className="mx-auto flex w-full max-w-[280px] flex-col overflow-hidden rounded-3xl bg-card p-2 shadow-sm ring-1 ring-border">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-cream">
              <ProductPhoto src={draft.image || null} alt={product.name} sizes="280px" />
              {(product.seasonalLabel || product.badge) && (
                <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-col items-start gap-1">
                  {product.seasonalLabel && <SeasonalBadge label={product.seasonalLabel} className="shadow-sm" />}
                  {product.badge && <ProductBadge badge={product.badge} className="shadow-sm" />}
                </div>
              )}
              {!draft.available && (
                <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-[#211e1b]/85 px-2 py-0.5 text-[10px] font-bold text-white">
                  Ukryte
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col p-3">
              <h3 className="text-base font-bold leading-tight text-foreground">{product.name}</h3>
              <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{product.description}</p>
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="text-lg font-extrabold tabular-nums">{cardPrice}</span>
                <button
                  type="button"
                  onClick={() => setMode('modal')}
                  className="inline-flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                  title="Zobacz okno produktu"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span className="sr-only">Zobacz okno produktu</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  )
}
