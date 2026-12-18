'use client'

import { useState } from 'react'
import { ChevronRight, CircleAlert, Gift } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { CodeChip, ComplaintStatusChip, StaffComplaintDialog } from '@/components/chat/complaint-panel'
import type { ChatMessage, ChatThread } from '@/lib/order-chat'
import type { StaffComplaint } from '@/lib/order-complaints'
import { cn } from '@/lib/utils'

const CODE_LINE = /^Kod: ([A-Z0-9-]+)(.*)$/

/** Complaint body is "<category>\n<description>"; a resolution is "<summary>\n<message>\nKod: <code> (…)". */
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

const formatTime = (value: string) => new Date(value).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })

/** Problem report or its answer, shown as a tappable card instead of a plain bubble. */
export function ComplaintTile({ message, thread, mine }: { message: ChatMessage; thread: ChatThread; mine: boolean }) {
  const [open, setOpen] = useState(false)
  const isComplaint = message.kind === 'complaint'
  const { headline, text, code, codeNote } = parseMessage(message)
  const staffComplaint = thread.side === 'bar' && isComplaint && thread.complaint ? (thread.complaint as StaffComplaint) : null
  const Icon = isComplaint ? CircleAlert : Gift

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cn(
          'group flex w-full items-start gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isComplaint ? 'border-primary/30' : 'border-border',
          mine ? 'rounded-br-md' : 'rounded-bl-md',
        )}
      >
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', isComplaint ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground')}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{isComplaint ? 'Zgłoszenie problemu' : 'Odpowiedź na zgłoszenie'}</span>
          <span className="text-pretty text-sm font-bold leading-snug text-foreground">{headline}</span>
          {text && <span className="line-clamp-2 text-pretty text-xs leading-relaxed text-muted-foreground">{text}</span>}
          {isComplaint && thread.complaint && <span className="mt-1"><ComplaintStatusChip status={thread.complaint.status} /></span>}
          {code && <span className="mt-1.5"><CodeChip code={code} /></span>}
        </span>
        <ChevronRight className="mt-2.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </button>

      {staffComplaint ? (
        <StaffComplaintDialog orderId={thread.orderId} complaint={staffComplaint} open={open} onOpenChange={setOpen} />
      ) : (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-md flex-col gap-4 overflow-y-auto rounded-2xl p-5">
            <div className="flex items-start gap-3">
              <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', isComplaint ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground')}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{isComplaint ? 'Zgłoszenie problemu' : 'Odpowiedź na zgłoszenie'}</span>
                <DialogTitle className="text-pretty text-lg font-extrabold leading-tight text-foreground">{headline}</DialogTitle>
                <DialogDescription className="text-xs leading-relaxed text-muted-foreground">{message.name || (message.side === 'customer' ? 'Klient' : 'Yummy')} · {formatTime(message.at)}</DialogDescription>
              </div>
            </div>
            {isComplaint && thread.complaint && <ComplaintStatusChip status={thread.complaint.status} />}
            {text && <p className="whitespace-pre-wrap text-pretty rounded-xl bg-muted px-3 py-2.5 text-sm leading-relaxed text-foreground">{text}</p>}
            {code && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-muted-foreground">Twój kod</span>
                <CodeChip code={code} />
                {codeNote && <span className="text-xs leading-relaxed text-muted-foreground">{codeNote}</span>}
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
