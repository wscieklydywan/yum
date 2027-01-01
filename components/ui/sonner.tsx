'use client'

import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { AlertCircle, Check, Info, Loader2, TriangleAlert } from 'lucide-react'

const badgeBase = 'grid size-7 shrink-0 place-items-center rounded-full'

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      className="yummy-toaster toaster group font-sans"
      position="bottom-center"
      offset={{ bottom: '1.25rem', left: '1rem', right: '1rem' }}
      mobileOffset={{ bottom: '0.875rem', left: '0.75rem', right: '0.75rem' }}
      gap={10}
      swipeDirections={['left', 'right', 'top', 'bottom']}
      icons={{
        success: (
          <span className={`${badgeBase} bg-emerald-500/20 text-emerald-400`}>
            <Check className="size-4" strokeWidth={2.75} aria-hidden="true" />
          </span>
        ),
        info: (
          <span className={`${badgeBase} bg-white/12 text-white/90`}>
            <Info className="size-4" strokeWidth={2.25} aria-hidden="true" />
          </span>
        ),
        warning: (
          <span className={`${badgeBase} bg-amber-400/20 text-amber-300`}>
            <TriangleAlert className="size-4" strokeWidth={2.25} aria-hidden="true" />
          </span>
        ),
        error: (
          <span className={`${badgeBase} bg-red-500/25 text-red-400`}>
            <AlertCircle className="size-4" strokeWidth={2.25} aria-hidden="true" />
          </span>
        ),
        loading: (
          <span className={`${badgeBase} bg-white/12 text-white/90`}>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          </span>
        ),
      }}
      toastOptions={{
        classNames: {
          toast: 'yummy-toast',
          title: 'yummy-toast-title',
          description: 'yummy-toast-description',
          icon: 'yummy-toast-icon',
          content: 'yummy-toast-content',
          actionButton: 'yummy-toast-action',
          cancelButton: 'yummy-toast-cancel',
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
