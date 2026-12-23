'use client'

import { useState } from 'react'
import { ChevronDown, CircleAlert, Gift, ImageIcon } from 'lucide-react'
import { CodeChip, ComplaintStatusChip, StaffComplaintDialog } from '@/components/chat/complaint-panel'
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

/** Problem report, resolution or proactive Yummy bonus rendered as an inline-expandable card inside the chat thread. */
export function ComplaintTile({ message, thread, mine }: { message: ChatMessage; thread: ChatThread; mine: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const [staffDialogOpen, setStaffDialogOpen] = useState(false)
  const isComplaint = message.kind === 'complaint'
  const cardHeading = isComplaint ? 'Zgłoszenie problemu' : thread.complaint ? 'Odpowiedź na zgłoszenie' : 'Bonus od Yummy'
  const { headline, text, code, codeNote } = parseMessage(message)
  const staffComplaint = thread.side === 'bar' && isComplaint && thread.complaint ? (thread.complaint as StaffComplaint) : null
  const Icon = isComplaint ? CircleAlert : Gift
  const photoSrcs = (message.imageFiles ?? []).map((file) =>
    chatImageUrl(thread.orderId, file, thread.guest ? guestTokenFor(thread.orderId) : null),
  )
  const hasDetails = Boolean(text || photoSrcs.length || codeNote || staffComplaint)

  return (
    <>
      <div
        className={cn(
          'w-full overflow-hidden rounded-2xl border bg-white text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors',
          isComplaint ? 'border-primary/25' : 'border-zinc-200/90',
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
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-xl',
              isComplaint ? 'bg-primary/10 text-primary' : 'bg-amber-50 text-amber-700',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-400">{cardHeading}</span>
            <span className="text-pretty text-[13.5px] font-bold leading-snug text-zinc-900">{headline}</span>
            {!expanded && text && (
              <span className="line-clamp-1 text-pretty text-xs leading-relaxed text-zinc-500">{text}</span>
            )}
            {!expanded && (photoSrcs.length > 0 || (isComplaint && thread.complaint)) && (
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                {isComplaint && thread.complaint && <ComplaintStatusChip status={thread.complaint.status} />}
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

        {code && (
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-zinc-50/70 px-3 py-2">
            <CodeChip code={code} />
            {expanded && codeNote && (
              <span className="text-[11px] leading-snug text-zinc-500">{codeNote}</span>
            )}
          </div>
        )}

        {expanded && hasDetails && (
          <div className="flex flex-col gap-2.5 border-t border-zinc-100 bg-[#faf9f7] px-3 py-2.5">
            {isComplaint && thread.complaint && <ComplaintStatusChip status={thread.complaint.status} />}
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
