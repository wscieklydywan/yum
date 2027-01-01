'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useMemo, useState } from 'react'
import { MessageCircle, MessagesSquare, X } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { OrderChatPanel, useChatUnread, useVisualViewportMetrics } from '@/components/chat/order-chat'
import { useBackButtonClose } from '@/lib/use-back-button-close'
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
  const initials = (chat.customer ?? 'Klient')
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <li className="py-1 first:pt-0 last:pb-0">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
      >
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-full text-[13px] font-medium', unread ? 'bg-primary text-primary-foreground' : 'bg-zinc-100 text-zinc-600')}>
          {initials || '#'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-sm text-zinc-900">
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className={cn('break-words', unread ? 'font-semibold' : 'font-medium')}>{chat.customer ?? 'Klient'}</span>
              <span className="text-xs font-semibold text-zinc-500">{formatOrderNumber(chat.number)}</span>
            </span>
            <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">{formatWhen(chat.lastAt)}</span>
          </span>
          <span className={cn('block truncate text-[13px]', unread ? 'font-medium text-zinc-800' : 'text-zinc-400')}>
            {lastFromLabel(chat)}{chat.preview || 'Napisz do klienta'}
          </span>
        </span>
        {unread && (
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[10.5px] font-semibold text-primary-foreground">
            {chat.unread}
            <span className="sr-only"> nieprzeczytane</span>
          </span>
        )}
      </button>
    </li>
  )
}

type InboxVariant = 'icon' | 'sidebar' | 'tab'

/** Every open order conversation in one place, unread first. `audience` only changes the copy and trigger style. */
export function WorkshopChatInbox({ variant = 'icon', audience = 'bar', className }: { variant?: InboxVariant; audience?: 'bar' | 'driver'; className?: string }) {
  const { chats, total } = useChatUnread({ staff: true })
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)

  const driverCopy = audience === 'driver'
  const viewport = useVisualViewportMetrics(open)
  useBackButtonClose(open, (next) => { if (!next) { setOpen(false); setActiveId(null) } })
  useBackButtonClose(open && activeId !== null, (next) => { if (!next) setActiveId(null) })
  const sorted = useMemo(() => [...chats].sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || b.lastAt.localeCompare(a.lastAt)), [chats])
  const waiting = chats.filter((chat) => chat.unread > 0).length
  const label = total ? `${driverCopy ? 'Czat' : 'Wiadomości'} - ${total} nieprzeczytane` : (driverCopy ? 'Czat' : 'Wiadomości')
  const badge = total > 99 ? '99+' : total
  const TabIcon = driverCopy ? MessageCircle : MessagesSquare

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
      <TabIcon className={driverCopy ? 'size-[20px]' : 'size-[19px]'} strokeWidth={driverCopy ? (open ? 2.2 : 1.8) : undefined} aria-hidden="true" />
      {driverCopy ? 'Czat' : 'Wiadomości'}
      {total > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            'grid h-4 min-w-4 place-items-center rounded-full px-1 font-bold leading-none tabular-nums text-white',
            driverCopy ? 'absolute right-[calc(50%-20px)] top-0.5 bg-red-500 text-[9.5px] font-medium ring-2 ring-white' : 'absolute right-[calc(50%-22px)] top-0.5 bg-primary text-[9px] text-primary-foreground',
          )}
        >
          {badge}
        </span>
      )}
    </button>
  ) : null

  const emptyCopy = driverCopy
    ? 'Gdy klient napisze w sprawie Twojego kursu, rozmowa pojawi się tutaj.'
    : 'Gdy klient napisze w sprawie zamówienia, rozmowa pojawi się tutaj. Rozmowy zamykają się 3 godziny po wydaniu zamówienia.'
  const idleCopy = driverCopy ? 'Rozmowy z klientami z Twoich kursów.' : 'Rozmowy z klientami Yummy Club z otwartych zamówień.'

  return (
    <>
      {trigger ?? <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={total ? `Wiadomości - ${total} nieprzeczytane` : 'Wiadomości'}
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
        <SheetContent
          side="right"
          showCloseButton={false}
          style={viewport.height ? { height: `${viewport.height}px` } : undefined}
          className="flex h-dvh w-full max-w-none flex-col gap-0 border-l-0 bg-white p-0 pt-[env(safe-area-inset-top)] shadow-2xl data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:max-w-none sm:border-l sm:border-zinc-200/80 sm:pt-0 data-[side=right]:sm:max-w-md"
        >
          <SheetHeader className={cn('flex-row items-start gap-2 border-b border-zinc-100 px-5 py-4 pb-3 text-left', activeId && 'sr-only')}>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <SheetTitle className="text-[17px] font-semibold tracking-tight text-zinc-900">Wiadomości</SheetTitle>
              <SheetDescription className="text-xs leading-relaxed text-zinc-500">
                {waiting ? `${waiting} ${waiting === 1 ? 'rozmowa czeka' : 'rozmowy czekają'} na odpowiedź.` : idleCopy}
              </SheetDescription>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Zamknij wiadomości"
              className="-mr-1.5 -mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </SheetHeader>
          {activeId ? (
            <OrderChatPanel
              key={activeId}
              orderId={activeId}
              theme="driver"
              keyboardOpen={viewport.keyboardOpen}
              onBack={() => setActiveId(null)}
              onClose={() => setActiveId(null)}
            />
          ) : sorted.length ? (
            <ul className="flex flex-1 flex-col divide-y divide-zinc-100 overflow-y-auto overscroll-contain px-3 py-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]" aria-label="Rozmowy">
              {sorted.map((chat) => <InboxRow key={chat.orderId} chat={chat} onOpen={() => setActiveId(chat.orderId)} />)}
            </ul>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-zinc-100 text-zinc-400"><MessageCircle className="size-5" aria-hidden="true" /></span>
              <p className="text-sm font-semibold text-zinc-700">Brak rozmów</p>
              <p className="text-pretty text-xs leading-relaxed text-zinc-400">{emptyCopy}</p>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
