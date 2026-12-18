'use client'

import { LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useUnsavedChanges } from '@/lib/unsaved-changes'

type Props = {
  dirty: boolean
  saving: boolean
  /** Omit inside a <form> – the save button then submits the form. */
  onSave?: () => void | Promise<void>
  onReset?: () => void
  valid?: boolean
  message?: string
  invalidMessage?: string
  label?: string
}

/** Sticky save bar shown only once something has changed; also warns before leaving with unsaved changes. */
export function UnsavedChangesBar({
  dirty,
  saving,
  onSave,
  onReset,
  valid = true,
  message = 'Masz niezapisane zmiany – klienci zobaczą je po zapisaniu.',
  invalidMessage = 'Popraw zaznaczone pola, aby zapisać.',
  label = 'Zapisywanie zmian',
}: Props) {
  useUnsavedChanges(dirty)
  if (!dirty) return null

  return (
    <div
      role="region"
      aria-label={label}
      className="sticky bottom-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#211e1b] bg-[#211e1b] px-4 py-3 text-white shadow-[0_8px_30px_rgba(33,30,27,0.18)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 xl:bottom-4"
    >
      <p className="min-w-0 flex-1 text-[13px] font-medium text-pretty" role="status">{valid ? message : invalidMessage}</p>
      <div className="flex shrink-0 items-center gap-2">
        {onReset && (
          <Button type="button" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" disabled={saving} onClick={onReset}>
            Cofnij zmiany
          </Button>
        )}
        <Button
          type={onSave ? 'button' : 'submit'}
          onClick={onSave ? () => void onSave() : undefined}
          disabled={saving || !valid}
        >
          {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {saving ? 'Zapisywanie…' : 'Zapisz zmiany'}
        </Button>
      </div>
    </div>
  )
}
