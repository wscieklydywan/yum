'use client'

import { useState } from 'react'
import { Check, ChevronDown, CircleAlert, Gift, ImageIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ComplaintStatusChip, StaffComplaintDialog } from '@/components/chat/complaint-panel'
import { ChatPhotoGallery } from '@/components/chat/chat-photo'
import { chatImageUrl, guestTokenFor, type ChatMessage, type ChatThread } from '@/lib/order-chat'
import type { StaffComplaint } from '@/lib/order-complaints'
import { cn } from '@/lib/utils'

const CODE_LINE = /^Kod: ([A-Z0-9-]+)(.*)$/

/** Complaint body is "<category>\n<description>"; a resolution/perk is "<summary>\n<message>\nKod: <code> (...)". */
function parseMessage(message: ChatMessage) {
  const lines = message.body.split('\n')
  const codeIndex = lines.findIndex((line) => CODE_LINE.test(line))
  const codeMatch = codeIndex >= 0 ? lines[codeIndex].match(CODE_LINE) : null
  const rest = lines.filter((_, index) => index !== 0 && index !== codeIndex)
  return {
    headline: lines[0] ?? '',
    text: rest.join('\n').trim(),
    code: codeMatch?.[1] ?? null,
    codeNote: codeMatch?.[2]?.trim().replace(/^\(|\)$/g, '') ?? '',
  }
}

/** Problem report or proactive Yummy bonus rendered inside the chat thread. */
export function ComplaintTile({ message, thread, mine }: { message: ChatMessage; thread: ChatThread; mine: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const [staffDialogOpen, setStaffDialogOpen] = useState(false)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const isComplaint = message.kind === 'complaint'
  const cardHeading = isComplaint ? 'Zgłoszenie problemu' : thread.complaint ? 'Odpowiedź na zgłoszenie' : 'Bonus od baru'
  const { headline, text, code, codeNote } = parseMessage(message)
  const staffComplaint = thread.side === 'bar' && isComplaint && thread.complaint ? (thread.complaint as StaffComplaint) : null
  const photoSrcs = (message.imageFiles ?? []).map((file) =>
    chatImageUrl(thread.orderId, file, thread.guest ? guestTokenFor(thread.orderId) : null),
  )

  const copyCode = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedCode(value)
      window.setTimeout(() => setCopiedCode(null), 1800)
    } catch {
      toast.error('Nie udało się skopiować kodu.')
    }
  }

  if (!isComplaint) {
    return (
      <div className={cn('w-full rounded-2xl border border-zinc-200/80 bg-zinc-50/90 p-3 text-left', mine ? 'rounded-br-md' : 'rounded-bl-md')}>
        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#d71f16]">
          <Gift className="size-3" aria-hidden="true" />
          {cardHeading}
        </span>
        <p className="mt-1 text-sm font-extrabold leading-snug text-zinc-900">{headline}</p>
        {text && (
          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-600">
            {text}
          </p>
        )}
        {code && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-zinc-200/80">
            <code className="font-mono text-xs font-black tracking-wider text-[#d71f16]">{code}</code>
            <button
              type="button"
              onClick={() => void copyCode(code)}
              aria-label={`Kopiuj kod ${code}`}
              className="inline-flex items-center gap-1 rounded-full bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copiedCode === code ? <Check className="size-3" aria-hidden="true" /> : null}
              {copiedCode === code ? 'Skopiowano' : 'Kopiuj'}
            </button>
          </div>
        )}
        {code && codeNote && (
          <p className="mt-1.5 text-[11px] leading-snug text-zinc-500">{codeNote}</p>
        )}
        {photoSrcs.length > 0 && (
          <ChatPhotoGallery srcs={photoSrcs} alt="Zdjęcie do wiadomości" className="mt-2" />
        )}
      </div>
    )
  }

  const hasDetails = Boolean(text || photoSrcs.length || staffComplaint)

  return (
    <>
      <div
        className={cn(
          'w-full overflow-hidden rounded-2xl border border-primary/25 bg-white text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors',
          mine ? 'rounded-br-md' : 'rounded-bl-md',
        )}
      >
        <button
          type="button"
          onClick={() => hasDetails && setExpanded((value) => !value)}
          aria-expanded={hasDetails ? expanded : undefined}
          className={cn(
            'flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            hasDetails && 'hover:bg-zinc-50/90',
          )}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <CircleAlert className="size-4" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-400">{cardHeading}</span>
            <span className="text-pretty text-[13.5px] font-bold leading-snug text-zinc-900">{headline}</span>
            {!expanded && text && (
              <span className="line-clamp-1 text-pretty text-xs leading-relaxed text-zinc-500">{text}</span>
            )}
            {!expanded && (photoSrcs.length > 0 || thread.complaint) && (
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                {thread.complaint && <ComplaintStatusChip status={thread.complaint.status} />}
                {photoSrcs.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-600">
                    <ImageIcon className="size-3" aria-hidden="true" />
                    {photoSrcs.length === 1 ? '1 zdjęcie' : `${photoSrcs.length} zdjęcia`}
                  </span>
                )}
              </span>
            )}
          </span>
          {hasDetails && (
            <ChevronDown
              className={cn(
                'mt-1.5 size-4 shrink-0 text-zinc-400 transition-transform duration-200',
                expanded && 'rotate-180 text-zinc-700',
              )}
              aria-hidden="true"
            />
          )}
        </button>

        {expanded && hasDetails && (
          <div className="flex flex-col gap-2.5 border-t border-zinc-100 bg-[#faf9f7] px-3 py-2.5">
            {thread.complaint && <ComplaintStatusChip status={thread.complaint.status} />}
            {text && (
              <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-700">
                {text}
              </p>
            )}
            {photoSrcs.length > 0 && (
              <ChatPhotoGallery srcs={photoSrcs} alt="Zdjęcie do zgłoszenia" />
            )}
            {staffComplaint && (
              <button
                type="button"
                onClick={() => setStaffDialogOpen(true)}
                className={cn(
                  'inline-flex min-h-9 w-fit items-center justify-center rounded-full px-3.5 text-xs font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  staffComplaint.status === 'open'
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-zinc-200 bg-white text-zinc-800',
                )}
              >
                {staffComplaint.status === 'open' ? 'Rozpatrz zgłoszenie' : 'Szczegóły zgłoszenia'}
              </button>
            )}
          </div>
        )}
      </div>

      {staffComplaint && (
        <StaffComplaintDialog
          orderId={thread.orderId}
          complaint={staffComplaint}
          open={staffDialogOpen}
          onOpenChange={setStaffDialogOpen}
        />
      )}
    </>
  )
}
