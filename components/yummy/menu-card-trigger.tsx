'use client'

import { BookOpen, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export function MenuCardTrigger({
  totalCount,
  onClick,
  className,
}: {
  totalCount?: number
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group inline-flex w-fit max-w-full items-center gap-2 rounded-full bg-[#1f1916] py-1.5 pl-1.5 pr-3 text-left text-[#faf8f5] shadow-sm ring-1 ring-black/10 transition-[background-color,transform] hover:bg-[#2c2420] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        className,
      )}
    >
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
        <BookOpen className="size-3" aria-hidden="true" />
      </span>
      <span className="text-xs font-extrabold tracking-tight sm:text-[13px]">Karta menu</span>
      {totalCount !== undefined && totalCount > 0 && (
        <span className="rounded-full bg-white/12 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white/85">
          {totalCount}
        </span>
      )}
      <ChevronRight
        className="size-3.5 shrink-0 text-white/60 transition-transform group-hover:translate-x-0.5 group-hover:text-white"
        aria-hidden="true"
      />
    </button>
  )
}
