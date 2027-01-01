'use client'

import { useState, type ReactNode } from 'react'
import { compactFormatted } from '@/lib/compact-number'
import { cn } from '@/lib/utils'

/**
 * Shows large formatted numbers shortened on phones ("12,3 tys. zł"); tapping reveals the exact value.
 * From the `sm` breakpoint up the full value is always shown. Non-numeric content renders untouched.
 */
export function CompactValue({ children, className }: { children: ReactNode; className?: string }) {
  const [expanded, setExpanded] = useState(false)
  const full = typeof children === 'string' ? children : null
  const short = full ? compactFormatted(full) : null
  if (!full || !short) return <>{children}</>

  return (
    <>
      <span
        role="button"
        tabIndex={0}
        aria-label={`${full}${expanded ? '' : ' (dotknij, aby pokazać dokładnie)'}`}
        title={full}
        onClick={(event) => { event.stopPropagation(); setExpanded((v) => !v) }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          setExpanded((v) => !v)
        }}
        className={cn(
          'cursor-pointer rounded-sm underline decoration-current/30 decoration-dotted decoration-1 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:hidden',
          expanded && 'no-underline',
          className,
        )}
      >
        {expanded ? full : short}
      </span>
      <span className={cn('hidden sm:inline', className)}>{full}</span>
    </>
  )
}
