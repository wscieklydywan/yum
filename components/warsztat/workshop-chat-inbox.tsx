'use client'

import { useMemo, useState } from 'react'
import { MessageCircle, MessagesSquare, X } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { OrderChatPanel, useChatUnread } from '@/components/chat/order-chat'
import type { ChatUnread } from '@/lib/order-chat'
import { cn } from '@/lib/utils'

const formatWhen = (value: string) => {
  const date = new Date(value)
  const minutes = Math.round((Date.now() - date.getTime()) / 60000)
  if (minutes < 1) return 'teraz'
  if (minutes < 60) return `${minutes} min`
  return date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })
}

const lastFromLabel = (chat: ChatUnread) => chat.lastFrom === 'bar' ? 'Bar: ' : chat.lastFrom === 'driver' ? 'Kierowca: ' : ''

function InboxRow({ chat, onOpen }: { chat: ChatUnread; onOpen: () => void }) {
  const unread = chat.unread > 0
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn('flex w-full items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', unread ? 'border-primary/30 bg-primary/5 hover:bg-primary/10' : 'border-[#ece6df] bg-white hover:bg-[#f7f3ef]')}
      >
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-full text-[13px] font-extrabold tabular-nums', unread ? 'bg-primary text-primary-foreground' : 'bg-[#eee8e1] text-[#4a443e]')}>
          {chat.number}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn('truncate text-sm', unread ? 'font-extrabold text-[#201d1a]' : 'font-semibold text-[#36312d]')}>
              #{chat.number} · {chat.customer ?? 'Klient'}
            </span>
            <span className="shrink-0 text-[11px] tabular-nums text-[#8b827a]">{formatWhen(chat.lastAt)}</span>
          </span>
          <span className="flex items-center justify-between gap-2">
            <span className={cn('line-clamp-2 text-pretty text-[13px] leading-relaxed', unread ? 'text-[#36312d]' : 'text-[#7a736c]')}>
              <span className="font-semibold">{lastFromLabel(chat)}</span>{chat.preview}
            </span>
            {unread && <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-extrabold tabular-nums text-primary-foreground">{chat.unread}<span className="sr-only"> nieprzeczytane</span></span>}
          </span>
        </span>
      </button>
    </li>
  )
}

type InboxVariant = 'icon' | 'sidebar' | 'tab'

/** Every open order conversation in one place, unread first. `audience` only changes the copy. */
export function WorkshopChatInbox({ variant = 'icon', audience = 'bar', className }: { variant?: InboxVariant; audience?: 'bar' | 'driver'; className?: string }) {
  const { chats, total } = useChatUnread({ staff: true })
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)

  const sorted = useMemo(() => [...chats].sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || b.lastAt.localeCompare(a.lastAt)), [chats])
  const waiting = chats.filter((chat) => chat.unread > 0).length
  const label = total ? `Wiadomości – ${total} nieprzeczytane` : 'Wiadomości'
  const badge = total > 99 ? '99+' : total

  const trigger = variant === 'sidebar' ? (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={label}
      className={cn('flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', open ? 'bg-[#fbf7f2] text-primary shadow-sm' : 'text-white/60 hover:translate-x-0.5 hover:bg-white/5 hover:text-white', className)}
    >
      <MessagesSquare className="size-[17px] shrink-0" aria-hidden="true" />
      Wiadomości
      {total > 0 && <span aria-hidden="true" className="ml-auto rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold leading-none text-primary-foreground">{badge}</span>}
    </button>
  ) : variant === 'tab' ? (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={label}
      className={cn('relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-colors', open ? 'text-primary' : 'text-[#80786f] hover:bg-[#f5f2ee]', className)}
    >
      <MessagesSquare className="size-[19px]" aria-hidden="true" />
      Wiadomości
      {total > 0 && <span aria-hidden="true" className="absolute right-[calc(50%-22px)] top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-bold leading-none text-primary-foreground">{badge}</span>}
    </button>
  ) : null

  const emptyCopy = audience === 'driver'
    ? 'Gdy klient napisze w sprawie Twojego kursu, rozmowa pojawi się tutaj.'
    : 'Gdy klient napisze w sprawie zamówienia, rozmowa pojawi się tutaj. Rozmowy zamykają się 3 godziny po wydaniu zamówienia.'
  const idleCopy = audience === 'driver' ? 'Rozmowy z klientami z Twoich kursów.' : 'Rozmowy z klientami Yummy Club z otwartych zamówień.'

  return (
    <>
      {trigger ?? <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={total ? `Wiadomości – ${total} nieprzeczytane` : 'Wiadomości'}
        title="Wiadomości od klientów"
        className={cn('relative grid size-9 place-items-center rounded-xl border transition-colors active:scale-95', total ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15' : 'border-[#e8e3dd] bg-white text-[#36312d] hover:bg-[#f7f3ef]')}
      >
        <MessagesSquare className="size-[17px]" aria-hidden="true" />
        {total > 0 && (
          <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-[#faf8f5] bg-primary px-1 text-[10px] font-extrabold tabular-nums text-primary-foreground">
            {badge}
          </span>
        )}
      </button>}

      <Sheet open={open} onOpenChange={(next) => { setOpen(next); if (!next) setActiveId(null) }}>
        <SheetContent side="right" showCloseButton={false} className="flex h-dvh w-full max-w-none flex-col gap-0 border-l-0 bg-[#faf8f5] p-0 pt-[env(safe-area-inset-top)] data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:max-w-none sm:border-l sm:pt-0 data-[side=right]:sm:max-w-md">
          <SheetHeader className={cn('flex-row items-start gap-2 border-b border-[#e4ddd5] px-5 py-4 text-left', activeId && 'sr-only')}>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <SheetTitle className="text-lg font-extrabold text-[#201d1a]">Wiadomości</SheetTitle>
              <SheetDescription className="text-xs leading-relaxed text-[#7a736c]">
                {waiting ? `${waiting} ${waiting === 1 ? 'rozmowa czeka' : 'rozmowy czekają'} na odpowiedź.` : idleCopy}
              </SheetDescription>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Zamknij wiadomości" className="-mr-2 grid size-10 shrink-0 place-items-center rounded-full text-[#36312d] hover:bg-[#efe9e2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetHeader>
          {activeId ? (
            <OrderChatPanel key={activeId} orderId={activeId} onBack={() => setActiveId(null)} onClose={() => { setOpen(false); setActiveId(null) }} />
          ) : sorted.length ? (
            <ul className="flex flex-1 flex-col gap-2 overflow-y-auto overscroll-contain p-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]" aria-label="Rozmowy">
              {sorted.map((chat) => <InboxRow key={chat.orderId} chat={chat} onOpen={() => setActiveId(chat.orderId)} />)}
            </ul>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="size-5" aria-hidden="true" /></span>
              <p className="text-sm font-semibold text-[#201d1a]">Brak rozmów</p>
              <p className="text-pretty text-xs leading-relaxed text-[#7a736c]">{emptyCopy}</p>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
