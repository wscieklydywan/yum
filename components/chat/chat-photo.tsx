'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { CHAT_MAX_IMAGES_PER_ORDER } from '@/lib/order-chat'
import type { CompressedChatImage } from '@/lib/compress-chat-image'

/** Renders 1 to 6 attached chat photos with full-size lightbox preview and multi-photo navigation. */
export function ChatPhotoGallery({ srcs, alt = 'Zdjęcie w czacie', className }: { srcs: string[]; alt?: string; className?: string }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  if (!srcs.length) return null

  const openAt = (index: number, event: React.MouseEvent) => {
    event.stopPropagation()
    setActiveIndex(index)
  }

  const activeSrc = activeIndex !== null ? srcs[activeIndex] ?? null : null
  const total = srcs.length

  return (
    <>
      {total === 1 ? (
        <button
          type="button"
          onClick={(event) => openAt(0, event)}
          aria-label="Powiększ zdjęcie"
          className={cn('group relative block w-fit overflow-hidden rounded-xl border border-black/10 bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', className)}
        >
          <img
            src={srcs[0]}
            alt={alt}
            loading="lazy"
            className="block max-h-56 w-auto max-w-[230px] object-cover transition-transform duration-200 group-hover:scale-[1.02] sm:max-w-[260px]"
          />
        </button>
      ) : (
        <div className={cn('grid w-full max-w-[248px] gap-1 sm:max-w-[280px]', total === 2 || total === 4 ? 'grid-cols-2' : 'grid-cols-3', className)}>
          {srcs.map((src, index) => (
            <button
              key={src}
              type="button"
              onClick={(event) => openAt(index, event)}
              aria-label={`Powiększ zdjęcie ${index + 1} z ${total}`}
              className="group relative aspect-square overflow-hidden rounded-lg border border-black/10 bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <img
                src={src}
                alt={`${alt} ${index + 1}`}
                loading="lazy"
                className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
              />
            </button>
          ))}
        </div>
      )}

      <Dialog open={activeIndex !== null} onOpenChange={(next) => { if (!next) setActiveIndex(null) }}>
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[90dvh] w-auto min-w-[260px] max-w-[min(92vw,34rem)] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-zinc-950 p-3 text-white shadow-2xl"
        >
          <DialogTitle className="sr-only">Podgląd zdjęcia</DialogTitle>
          <DialogDescription className="sr-only">{alt}</DialogDescription>
          <button
            type="button"
            onClick={() => setActiveIndex(null)}
            aria-label="Zamknij podgląd"
            className="absolute right-2.5 top-2.5 z-10 grid size-9 place-items-center rounded-full bg-black/70 text-white backdrop-blur-sm transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
          {total > 1 && activeIndex !== null && (
            <>
              <button
                type="button"
                onClick={() => setActiveIndex((activeIndex - 1 + total) % total)}
                aria-label="Poprzednie zdjęcie"
                className="absolute left-2.5 top-1/2 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/70 text-white backdrop-blur-sm transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setActiveIndex((activeIndex + 1) % total)}
                aria-label="Następne zdjęcie"
                className="absolute right-2.5 top-1/2 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/70 text-white backdrop-blur-sm transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
              <span className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-bold tabular-nums text-white backdrop-blur-sm">
                {activeIndex + 1} / {total}
              </span>
            </>
          )}
          {activeSrc && <img src={activeSrc} alt={alt} className="max-h-[78dvh] min-h-40 w-auto max-w-full rounded-xl object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Clean thumbnail strip for pending photo attachments (no format or size labels). */
export function PhotoAttachmentStrip({
  photos,
  disabled = false,
  onRemove,
  onAddMore,
  maxPhotos = CHAT_MAX_IMAGES_PER_ORDER,
  className,
}: {
  photos: CompressedChatImage[]
  disabled?: boolean
  onRemove: (id: string) => void
  onAddMore?: () => void
  maxPhotos?: number
  className?: string
}) {
  if (!photos.length) return null
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {photos.map((photo, index) => (
        <div key={photo.id} className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-zinc-200/90 bg-zinc-100">
          <img src={photo.previewUrl} alt={`Wybrane zdjęcie ${index + 1}`} className="size-full object-cover" />
          <button
            type="button"
            disabled={disabled}
            onClick={() => onRemove(photo.id)}
            aria-label={`Usuń zdjęcie ${index + 1}`}
            className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black/70 text-white transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </div>
      ))}
      {onAddMore && photos.length < maxPhotos && (
        <button
          type="button"
          disabled={disabled}
          onClick={onAddMore}
          aria-label={`Dodaj kolejne zdjęcie (${photos.length}/${maxPhotos})`}
          title={`Dodaj kolejne zdjęcie (${photos.length}/${maxPhotos})`}
          className="grid size-14 shrink-0 place-items-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 text-zinc-500 transition-colors hover:border-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
