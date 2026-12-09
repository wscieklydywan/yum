'use client'

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement, type ReactNode, type UIEvent } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const DRAG_THRESHOLD = 56
/** Collapsed sheet is the full-height panel pushed down by this share of the viewport. */
const COLLAPSED_OFFSET = 0.14

/**
 * Bottom sheet that opens at ~86% height. Dragging the handle up, or scrolling the list,
 * expands it to full screen. The drag only mutates `transform` on the DOM node, so it
 * never re-renders the (heavy) list while the finger moves.
 */
export function DraggableSheet({
  trigger,
  title,
  description,
  toolbar,
  children,
}: {
  trigger: ReactElement
  title: ReactNode
  description?: ReactNode
  toolbar?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; y: number; base: number; dy: number } | null>(null)
  const frame = useRef(0)

  const restingTransform = (isExpanded: boolean) => (isExpanded ? 'translate3d(0,0,0)' : `translate3d(0,${COLLAPSED_OFFSET * 100}dvh,0)`)

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if ((event.target as HTMLElement).closest('button, a, [role="tab"]')) return
    const base = expanded ? 0 : window.innerHeight * COLLAPSED_OFFSET
    drag.current = { id: event.pointerId, y: event.clientY, base, dy: 0 }
    popupRef.current?.style.setProperty('transition', 'none')
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    state.dy = event.clientY - state.y
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const offset = Math.max(0, state.base + state.dy)
      popupRef.current?.style.setProperty('transform', `translate3d(0,${offset}px,0)`)
    })
  }

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    drag.current = null
    if (!state || state.id !== event.pointerId) return
    cancelAnimationFrame(frame.current)
    const node = popupRef.current
    node?.style.removeProperty('transition')
    let next = expanded
    if (state.dy < -DRAG_THRESHOLD) next = true
    else if (state.dy > DRAG_THRESHOLD) {
      if (!expanded) {
        node?.style.removeProperty('transform')
        return setOpen(false)
      }
      next = false
    }
    node?.style.setProperty('transform', restingTransform(next))
    setExpanded(next)
  }

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    if (!expanded && event.currentTarget.scrollTop > 6) setExpanded(true)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setExpanded(false)
      }}
    >
      <SheetTrigger render={trigger} />
      <SheetContent
        ref={popupRef}
        side="bottom"
        style={{ transform: restingTransform(expanded) }}
        className={cn(
          'mx-auto h-dvh w-full gap-0 overflow-hidden border-0 p-0 will-change-transform data-[side=bottom]:h-dvh data-[side=bottom]:border-t-0',
          'transition-[transform,opacity,translate,border-radius] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
          expanded ? 'max-w-none rounded-none' : 'max-w-3xl rounded-t-[28px]',
        )}
      >
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          className="shrink-0 cursor-grab touch-none select-none border-b border-border bg-popover active:cursor-grabbing"
        >
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-label={expanded ? 'Zmniejsz listę' : 'Rozwiń listę na cały ekran'}
            className="mx-auto flex h-7 w-24 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span aria-hidden="true" className="block h-1 w-10 rounded-full bg-muted-foreground/30" />
          </button>
          <SheetHeader className="gap-1 px-5 pb-3 pt-0 pr-12">
            <SheetTitle className="text-lg font-extrabold tracking-tight">{title}</SheetTitle>
            {description && <SheetDescription>{description}</SheetDescription>}
          </SheetHeader>
          {toolbar}
        </div>
        <div
          onScroll={onScroll}
          className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', !expanded && 'pb-[14dvh]')}
        >
          {children}
        </div>
      </SheetContent>
    </Sheet>
  )
}
