'use client'

import { useEffect, useId, useState } from 'react'
import { Loader2, Lock, NotebookPen, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { saveStaffNote, useStaffNotes, type StaffNote } from './use-staff-notes'

const MAX_LENGTH = 500

/** Header button in the order details that opens the note editor. Highlighted when a note already exists. */
export function StaffNoteButton({ orderId, orderLabel, onClick }: { orderId?: string; orderLabel: string; onClick: () => void }) {
  const { data } = useStaffNotes()
  if (!orderId) return null
  const hasNote = Boolean(data?.[orderId])
  return <button type="button" onClick={onClick} aria-label={`${hasNote ? 'Edytuj notatkę' : 'Dodaj notatkę'} do zamówienia ${orderLabel} (klient jej nie widzi)`} title="Notatka – klient jej nie widzi"
    className={cn('inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500',
      hasNote ? 'border-violet-300 bg-violet-50 text-violet-900 hover:bg-violet-100' : 'border-dashed border-violet-300 bg-white text-violet-800 hover:bg-violet-50')}>
    <NotebookPen className="size-3.5" aria-hidden="true" />Notatka
  </button>
}

type StaffNoteBlockProps = {
  orderId?: string
  orderLabel: string
  canEdit: boolean
  /** Controlled editor state – the details view opens it from its header button. */
  editing?: boolean
  onEditingChange?: (editing: boolean) => void
}

/** Note for the bar and kitchen. Stored apart from the order, so the customer never sees it. */
export function StaffNoteBlock({ orderId, orderLabel, canEdit, editing: controlledEditing, onEditingChange }: StaffNoteBlockProps) {
  const { data, mutate } = useStaffNotes()
  const saved = orderId ? data?.[orderId] : undefined
  const [localEditing, setLocalEditing] = useState(false)
  const editing = controlledEditing ?? localEditing
  const setEditing = (next: boolean) => {
    setLocalEditing(next)
    onEditingChange?.(next)
  }
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const fieldId = useId()

  useEffect(() => {
    if (editing) setDraft(saved?.note ?? '')
    // Only refill the draft when the editor opens, not on every live note refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  if (!orderId || (!saved && !editing)) return null

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!orderId || saving) return
    setSaving(true)
    try {
      const next = await saveStaffNote(orderId, draft)
      await mutate((current) => {
        const copy: Record<string, StaffNote> = { ...current }
        if (next) copy[orderId] = next
        else delete copy[orderId]
        return copy
      }, { revalidate: false })
      setEditing(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Nie udało się zapisać notatki.')
    } finally {
      setSaving(false)
    }
  }

  if (editing && canEdit) return <form data-no-select onSubmit={submit} className="flex flex-col gap-1.5 rounded-lg border border-violet-300 bg-violet-50 p-2.5">
    <label htmlFor={fieldId} className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-violet-900">
      <Lock className="size-3" aria-hidden="true" />Notatka · klient jej nie widzi
    </label>
    <textarea id={fieldId} autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={MAX_LENGTH} rows={2}
      placeholder="np. klient stały, dorzucić serwetki, płaci przy odbiorze"
      onKeyDown={(event) => { if (event.key === 'Escape') setEditing(false) }}
      className="w-full resize-none rounded-md border border-violet-200 bg-background px-2.5 py-2 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-violet-500" />
    <div className="flex items-center gap-2">
      <span className="text-[10px] tabular-nums text-violet-900/70">{draft.length}/{MAX_LENGTH}</span>
      <Button type="button" variant="ghost" size="sm" className="ml-auto h-8 text-xs" onClick={() => setEditing(false)} disabled={saving}>Anuluj</Button>
      <Button type="submit" size="sm" className="h-8 bg-violet-700 text-xs font-bold text-white hover:bg-violet-800" disabled={saving}>
        {saving && <Loader2 data-icon="inline-start" className="animate-spin" />}{draft.trim() || !saved ? 'Zapisz' : 'Usuń notatkę'}
      </Button>
    </div>
  </form>

  if (!saved) return null
  return <div className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 p-2.5 text-xs leading-relaxed text-violet-950 md:text-[13px]">
    <Lock className="mt-0.5 size-3.5 shrink-0 text-violet-700" aria-label="Tylko dla obsługi" />
    <p className="min-w-0 flex-1 whitespace-pre-wrap break-words"><span className="font-bold">Notatka: </span>{saved.note}</p>
    {canEdit && <button type="button" onClick={() => setEditing(true)} aria-label={`Edytuj notatkę zamówienia ${orderLabel}`} title="Edytuj notatkę"
      className="grid size-7 shrink-0 place-items-center rounded-md text-violet-700 transition-colors hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
      <Pencil className="size-3.5" aria-hidden="true" />
    </button>}
  </div>
}
