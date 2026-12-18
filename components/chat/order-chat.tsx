'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { toast } from 'sonner'
import { ArrowLeft, Ban, BellOff, BellRing, Lock, MessageCircle, MoreVertical, Send, SendHorizontal, Share, ShieldCheck, SquarePlus, Trash2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'
import { isPushSupported, registerServiceWorker, subscribeCustomerPush } from '@/lib/pwa'
import { CHAT_MAX_LENGTH, CHAT_PARAM, CHAT_UNREAD_KEY, chatKey, isUuid, type ChatMessage, type ChatSide, type ChatThread, type ChatUnread } from '@/lib/order-chat'
import { playMessageSound, unlockNotificationSound } from '@/lib/notification-sound'
import { cn } from '@/lib/utils'
import { orderAuthHeaders } from '@/lib/order-complaints-client'
import { ComplaintPanel } from '@/components/chat/complaint-panel'
import { ComplaintTile } from '@/components/chat/complaint-tile'
import type { StaffComplaint } from '@/lib/order-complaints'

const fetchJson = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  return response.json() as Promise<T>
}

/** Thread fetcher: guest browsers add their signed order token (they have no session). */
const fetchThread = async (url: string): Promise<ChatThread> => {
  const orderId = url.split('/').at(-1) ?? ''
  const response = await fetch(url, { cache: 'no-store', headers: orderAuthHeaders(orderId) })
  if (!response.ok) throw new Error(String(response.status))
  return response.json() as Promise<ChatThread>
}

const UNREAD_KEYS = [CHAT_UNREAD_KEY] as const
const formatTime = (value: string) => new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })

/** Open conversations with unread counts. Staff get live updates; customers refresh via their order signal and focus. */
export function useChatUnread({ staff = false, enabled = true }: { staff?: boolean; enabled?: boolean } = {}) {
  useBroadcastRefresh('workshop:chat', UNREAD_KEYS, staff && enabled)
  const { data } = useSWR<{ chats: ChatUnread[] }>(enabled ? CHAT_UNREAD_KEY : null, fetchJson, { revalidateOnFocus: true, dedupingInterval: 2000 })
  const result = useMemo(() => {
    const chats = data?.chats ?? []
    const byOrder = new Map(chats.map((chat) => [chat.orderId, chat]))
    return { chats, byOrder, total: chats.reduce((sum, chat) => sum + chat.unread, 0) }
  }, [data])
  useMessageChime(data ? result.total : null, { loop: staff })
  return result
}

/** Last message of one order's conversation, read from the shared unread cache (no extra sound or subscription). */
export function useOrderChatSummary(orderId?: string) {
  const { data } = useSWR<{ chats: ChatUnread[] }>(orderId ? CHAT_UNREAD_KEY : null, fetchJson, { revalidateOnFocus: false, dedupingInterval: 5000 })
  return orderId ? data?.chats.find((chat) => chat.orderId === orderId) : undefined
}

const SIDE_LABELS: Record<ChatSide, string> = { bar: 'Bar', customer: 'Klient', driver: 'Kierowca' }

/** One-line hint that the order had a chat, so another person at the bar knows about it. */
export function OrderChatSnippet({ chat, className }: { chat: ChatUnread; className?: string }) {
  if (!chat.preview) return null
  const time = new Date(chat.lastAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })
  return (
    <p className={cn('flex min-w-0 items-center gap-1 text-[11px] leading-snug text-muted-foreground', className)}>
      <MessageCircle className={cn('size-3 shrink-0', chat.unread ? 'text-destructive' : 'text-primary')} aria-hidden="true" />
      <span className="sr-only">Ostatnia wiadomość na czacie:</span>
      <span className="shrink-0 font-semibold text-foreground">{SIDE_LABELS[chat.lastFrom] ?? 'Czat'}:</span>
      <span className="min-w-0 truncate">{chat.preview}</span>
      <span className="shrink-0 tabular-nums">{time}</span>
    </p>
  )
}

/** Shared across hook instances so several mounted badges play one sound per new message, not one each. */
let lastHeardUnread: number | null = null
let unlockAttached = false

export function useMessageChime(total: number | null, { loop = false }: { loop?: boolean } = {}) {
  useEffect(() => {
    if (unlockAttached) return
    unlockAttached = true
    const unlock = () => unlockNotificationSound()
    window.addEventListener('pointerdown', unlock, { passive: true })
    window.addEventListener('keydown', unlock)
  }, [])
  useEffect(() => {
    if (total === null) return
    if (lastHeardUnread !== null && total > lastHeardUnread) playMessageSound()
    lastHeardUnread = total
  }, [total])
  useEffect(() => {
    if (!loop) return
    loopUsers += 1
    return () => {
      loopUsers -= 1
      if (loopUsers === 0) stopChimeLoop()
    }
  }, [loop])
  useEffect(() => {
    if (!loop || total === null) return
    if (total > 0 && loopTimer === null) loopTimer = window.setInterval(playMessageSound, CHIME_LOOP_MS)
    if (total === 0) stopChimeLoop()
  }, [loop, total])
}

/** Bar and driver: the chime repeats every 5 s while any message is unread, so nobody misses it. */
const CHIME_LOOP_MS = 5000
let loopTimer: number | null = null
let loopUsers = 0
function stopChimeLoop() {
  if (loopTimer !== null) window.clearInterval(loopTimer)
  loopTimer = null
}

function useChatParam(orderId: string) {
  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set(CHAT_PARAM, orderId)
    window.history.replaceState(window.history.state, '', url)
    return () => {
      const current = new URL(window.location.href)
      if (current.searchParams.get(CHAT_PARAM) !== orderId) return
      current.searchParams.delete(CHAT_PARAM)
      window.history.replaceState(window.history.state, '', current)
    }
  }, [orderId])
}

const sideLabel = (message: ChatMessage) => {
  if (message.side === 'bar') return 'Yummy'
  if (message.side === 'driver') return 'Kierowca'
  return message.name || 'Klient'
}

/** Staff on the bar and the driver share the "Yummy" side, so they see each other's replies as their own team. */
const isMine = (message: ChatMessage, viewer: ChatSide) => message.side === viewer

function MessageList({ thread, theme = 'default' }: { thread: ChatThread; theme?: 'default' | 'driver' }) {
  const endRef = useRef<HTMLDivElement>(null)
  const lastId = thread.messages.at(-1)?.id
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [lastId])

  const lastMine = [...thread.messages].reverse().find((message) => isMine(message, thread.side))
  const seen = lastMine && thread.otherReadAt && thread.otherReadAt >= lastMine.at
  const driverUi = theme === 'driver'

  if (!thread.messages.length) {
    return (
      <div className={cn('flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center', driverUi && 'bg-zinc-50/60')}>
        <span className={cn('grid size-11 place-items-center rounded-full', driverUi ? 'bg-zinc-100 text-zinc-400' : 'bg-primary/10 text-primary')}><MessageCircle className="size-5" aria-hidden="true" /></span>
        <p className={cn('text-sm font-semibold', driverUi ? 'text-zinc-700' : 'text-foreground')}>{thread.side === 'customer' ? 'Masz pytanie o zamówienie?' : 'Brak wiadomości'}</p>
        <p className={cn('text-pretty text-xs leading-relaxed', driverUi ? 'text-zinc-400' : 'text-muted-foreground')}>{thread.side === 'customer' ? 'Napisz, jeśli coś się spóźnia albo chcesz zgłosić problem. Odpiszemy tutaj.' : 'Możesz napisać do klienta pierwszy.'}</p>
      </div>
    )
  }

  return (
    <ol className={cn('flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-4 py-3', driverUi && 'bg-zinc-50/60 py-4')} aria-label="Wiadomości">
      {thread.messages.map((message, index) => {
        const mine = isMine(message, thread.side)
        const previous = thread.messages[index - 1]
        const showName = !mine && previous?.side !== message.side
        if (message.kind === 'complaint' || message.kind === 'resolution') {
          return (
            <li key={message.id} className={cn('flex w-full max-w-[92%] flex-col sm:max-w-[85%]', mine ? 'items-end self-end' : 'items-start self-start')}>
              <ComplaintTile message={message} thread={thread} mine={mine} />
              <span className="mt-0.5 px-1 text-[10px] tabular-nums text-muted-foreground">{sideLabel(message)} · {formatTime(message.at)}</span>
            </li>
          )
        }
        return (
          <li key={message.id} className={cn('flex max-w-[85%] flex-col', driverUi && 'max-w-[80%]', mine ? 'items-end self-end' : 'items-start self-start')}>
            {showName && <span className={cn('mb-0.5 px-1 text-[11px] font-semibold', driverUi ? 'text-zinc-500' : 'text-muted-foreground')}>{sideLabel(message)}</span>}
            <p
              className={cn(
                'whitespace-pre-wrap break-words rounded-2xl text-sm',
                driverUi ? 'px-3.5 py-2 leading-snug' : 'px-3 py-2 leading-relaxed',
                mine
                  ? cn('rounded-br-md', driverUi ? 'bg-zinc-900 text-white' : 'bg-primary text-primary-foreground')
                  : driverUi
                    ? 'rounded-bl-md border border-zinc-200/70 bg-white text-zinc-800'
                    : message.side === 'driver'
                      ? 'rounded-bl-md bg-secondary text-secondary-foreground'
                      : 'rounded-bl-md bg-muted text-foreground',
              )}
            >
              {message.body}
            </p>
            <span className={cn('mt-0.5 px-1 tabular-nums', driverUi ? 'text-[10.5px] text-zinc-400' : 'text-[10px] text-muted-foreground')}>
              {formatTime(message.at)}{mine && message.id === lastMine?.id && seen ? ' · Przeczytane' : ''}
            </span>
          </li>
        )
      })}
      <div ref={endRef} />
    </ol>
  )
}

/** Unsent text survives closing the chat (and a reload in the same tab). */
const DRAFT_PREFIX = 'yummy-chat-draft:'
const drafts = new Map<string, string>()
const readDraft = (orderId: string) => {
  if (drafts.has(orderId)) return drafts.get(orderId) ?? ''
  try { return sessionStorage.getItem(DRAFT_PREFIX + orderId) ?? '' } catch { return '' }
}
const writeDraft = (orderId: string, value: string) => {
  if (value) drafts.set(orderId, value)
  else drafts.delete(orderId)
  try {
    if (value) sessionStorage.setItem(DRAFT_PREFIX + orderId, value)
    else sessionStorage.removeItem(DRAFT_PREFIX + orderId)
  } catch {}
}

const DRIVER_QUICK_REPLIES = ['Jestem pod adresem', 'Będę za ok. 5 min', 'Proszę zejść na dół']

function Composer({ thread, theme = 'default' }: { thread: ChatThread; theme?: 'default' | 'driver' }) {
  const [value, setValueState] = useState(() => readDraft(thread.orderId))
  const setValue = (next: string) => { setValueState(next); writeDraft(thread.orderId, next) }
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = chatKey(thread.orderId)
  const driverUi = theme === 'driver'

  const sendBody = async (rawBody: string, clearDraft: boolean) => {
    const body = rawBody.trim()
    if (!body || pending) return
    setPending(true)
    setError(null)
    const response = await fetch(key, { method: 'POST', headers: { 'Content-Type': 'application/json', ...orderAuthHeaders(thread.orderId) }, body: JSON.stringify({ body }) }).catch(() => null)
    setPending(false)
    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as { error?: string } | null
      setError(data?.error ?? 'Brak połączenia. Spróbuj ponownie.')
      if (response?.status === 403 || response?.status === 429) void globalMutate(key)
      return
    }
    const message = (await response.json()) as ChatMessage
    if (clearDraft) setValue('')
    void globalMutate<ChatThread>(key, (current) => current && !current.messages.some((item) => item.id === message.id) ? { ...current, messages: [...current.messages, message] } : current, { revalidate: false })
  }

  const send = (event?: FormEvent) => {
    event?.preventDefault()
    void sendBody(value, true)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void sendBody(value, true)
  }

  if (!thread.canWrite) {
    const blockedCustomer = thread.open && thread.side === 'customer' && thread.block
    const reason = !thread.open
      ? 'Rozmowa jest zamknięta.'
      : blockedCustomer && thread.block?.kind === 'blocked'
        ? 'Czat dla tego zamówienia został zablokowany przez obsługę. W razie potrzeby zadzwoń do lokalu.'
        : blockedCustomer && thread.block?.kind === 'muted'
          ? `Za dużo wiadomości naraz. Możesz pisać ponownie o ${formatTime(thread.block.until)}.`
          : 'Możesz pisać tylko w trakcie swojego kursu.'
    return (
      <p role={blockedCustomer ? 'status' : undefined} className="flex items-center justify-center gap-1.5 border-t border-border px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] text-center text-xs leading-relaxed text-muted-foreground">
        {blockedCustomer ? <Ban className="size-3.5 shrink-0" aria-hidden="true" /> : <Lock className="size-3.5 shrink-0" aria-hidden="true" />}
        {reason}
      </p>
    )
  }

  return (
    <form autoComplete="off" onSubmit={send} className={cn('flex flex-col gap-1.5 border-t bg-white', driverUi ? 'border-zinc-100' : 'border-border')}>
      {thread.side === 'driver' && (
        <div className="flex gap-1.5 overflow-x-auto px-4 pt-3 [scrollbar-width:none]">
          {DRIVER_QUICK_REPLIES.map((reply) => (
            <button
              key={reply}
              type="button"
              disabled={pending}
              onClick={() => void sendBody(reply, false)}
              className="h-8 shrink-0 rounded-full border border-zinc-200 px-3 text-xs text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-50"
            >
              {reply}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="mx-3 mt-1 rounded-lg bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive">{error}</p>}
      <div className={cn('flex items-end gap-2 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]', thread.side === 'driver' ? 'pt-1.5' : 'px-3 pt-3')}>
        <label htmlFor={`chat-input-${thread.orderId}`} className="sr-only">Wiadomość</label>
        <textarea
          id={`chat-input-${thread.orderId}`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={CHAT_MAX_LENGTH}
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="sentences"
          data-form-type="other"
          data-lpignore="true"
          data-1p-ignore="true"
          data-bwignore="true"
          placeholder={driverUi ? 'Wiadomość…' : 'Napisz wiadomość…'}
          className={cn(
            'max-h-32 min-h-11 flex-1 resize-none border px-3.5 py-2.5 text-base leading-relaxed outline-none sm:text-sm',
            driverUi
              ? 'rounded-2xl border-zinc-200 bg-white text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400'
              : 'rounded-2xl border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring',
          )}
        />
        <button
          type="submit"
          disabled={pending || !value.trim()}
          aria-label="Wyślij"
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-full transition disabled:opacity-40',
            driverUi
              ? 'bg-zinc-900 text-white hover:bg-zinc-800 active:scale-[0.98]'
              : 'bg-primary text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          )}
        >
          {driverUi ? <Send className="size-4" aria-hidden="true" /> : <SendHorizontal className="size-5" aria-hidden="true" />}
        </button>
      </div>
    </form>
  )
}

type StaffAction = 'block' | 'close'

const pillButton = 'inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

function useStaffActions(thread: ChatThread | undefined) {
  const [pending, setPending] = useState(false)
  const key = thread ? chatKey(thread.orderId) : null

  const run = async (init: RequestInit, success: string) => {
    if (!key) return false
    setPending(true)
    const response = await fetch(key, init).catch(() => null)
    setPending(false)
    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as { error?: string } | null
      toast.error(data?.error ?? 'Brak połączenia. Spróbuj ponownie.')
      return false
    }
    toast.success(success)
    void globalMutate(key)
    return true
  }

  const moderate = (action: 'block' | 'unblock') =>
    run({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) }, action === 'block' ? 'Klient zablokowany do końca rozmowy.' : 'Klient odblokowany.')

  const close = async () => {
    const ok = await run({ method: 'DELETE' }, 'Rozmowa zamknięta i usunięta.')
    if (ok) void globalMutate(CHAT_UNREAD_KEY)
    return ok
  }

  return { pending, moderate, close }
}

/** Active block: one slim banner with "Odblokuj", so the message list keeps its height on phones. */
function BlockBanner({ thread }: { thread: ChatThread }) {
  const { pending, moderate } = useStaffActions(thread)
  if (!thread.canModerate || !thread.block) return null
  return (
    <div role="status" className="flex shrink-0 items-center gap-2 border-b border-border bg-destructive/10 px-4 py-1.5">
      <Ban className="size-4 shrink-0 text-destructive" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-pretty text-xs font-semibold leading-relaxed text-foreground">
        {thread.block.kind === 'blocked'
          ? `Klient zablokowany do końca rozmowy${thread.block.by === 'driver' ? ' (przez kierowcę)' : ''}.`
          : `Antyspam: klient wyciszony do ${formatTime(thread.block.until)}.`}
      </p>
      <button type="button" disabled={pending} onClick={() => void moderate('unblock')} className={cn(pillButton, 'bg-card text-foreground hover:bg-muted')}>Odblokuj</button>
    </div>
  )
}

const CONFIRM_COPY: Record<StaffAction, { title: string; body: string; action: string }> = {
  block: { title: 'Zablokować klienta?', body: 'Klient nie napisze nic do końca tej rozmowy. Możesz go odblokować w każdej chwili.', action: 'Zablokuj' },
  close: { title: 'Zamknąć i usunąć rozmowę?', body: 'Wiadomości i zgłoszenie zostaną trwale usunięte. Tego nie da się cofnąć.', action: 'Zamknij i usuń' },
}

/** Staff "more" menu in the chat header, like Messenger: block the customer, close & delete. */
function ChatMoreMenu({ thread, iconButton }: { thread: ChatThread; iconButton: string }) {
  const [confirming, setConfirming] = useState<StaffAction | null>(null)
  const { pending, moderate, close } = useStaffActions(thread)
  const copy = confirming ? CONFIRM_COPY[confirming] : null

  const confirm = async () => {
    if (!confirming) return
    const ok = confirming === 'block' ? await moderate('block') : await close()
    if (ok) setConfirming(null)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Więcej opcji rozmowy" className={iconButton}>
          <MoreVertical className="size-5" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {thread.canModerate && (
            thread.block ? (
              <DropdownMenuItem className="min-h-10 gap-2.5 px-2.5" disabled={pending} onClick={() => void moderate('unblock')}>
                <ShieldCheck aria-hidden="true" />
                Odblokuj klienta
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem className="min-h-10 gap-2.5 px-2.5" onClick={() => setConfirming('block')}>
                <Ban aria-hidden="true" />
                Zablokuj klienta
              </DropdownMenuItem>
            )
          )}
          {thread.canClose && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" className="min-h-10 gap-2.5 px-2.5" onClick={() => setConfirming('close')}>
                <Trash2 aria-hidden="true" />
                Zamknij i usuń rozmowę
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={Boolean(confirming)} onOpenChange={(open) => { if (!open && !pending) setConfirming(null) }}>
        <DialogContent showCloseButton={false} className="max-w-[calc(100%-2rem)] gap-4 rounded-2xl p-5 sm:max-w-sm">
          <div className="flex flex-col gap-1.5">
            <DialogTitle className="text-base font-extrabold text-foreground">{copy?.title}</DialogTitle>
            <DialogDescription className="text-pretty text-sm leading-relaxed text-muted-foreground">{copy?.body}</DialogDescription>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={pending} onClick={() => setConfirming(null)} className={cn(pillButton, 'min-h-10 bg-muted px-4 text-foreground hover:bg-muted/70')}>Anuluj</button>
            <button type="button" disabled={pending} onClick={() => void confirm()} className={cn(pillButton, 'min-h-10 bg-destructive px-4 text-destructive-foreground hover:opacity-90')}>{copy?.action}</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Live thread. While mounted it marks itself read and keeps ?czat=<id> in the URL so no push arrives for it. */
export function OrderChatThread({ orderId, theme = 'default' }: { orderId: string; theme?: 'default' | 'driver' }) {
  const key = chatKey(orderId)
  const keys = useMemo(() => [key], [key])
  useChatParam(orderId)
  const { data: thread, error } = useSWR<ChatThread>(key, fetchThread, { revalidateOnFocus: true })
  // Members listen on their authorized topic; guests on the empty-ping guest topic. No polling either way.
  const loadedAs = thread ? (thread.guest ? 'guest' : 'member') : null
  useBroadcastRefresh(`order-chat:${orderId}`, keys, loadedAs === 'member', thread?.side !== 'bar')
  useBroadcastRefresh(`guest-order:${orderId}`, keys, loadedAs === 'guest' && thread?.open !== false, true)

  // Depends on the last message only: the thread object also changes on the other side's read receipt,
  // and re-marking on that bounced read signals between two open chats forever.
  const lastId = thread?.messages.at(-1)?.id
  const loaded = Boolean(thread)
  useEffect(() => {
    if (!loaded) return
    void fetch(key, { method: 'PUT', headers: orderAuthHeaders(orderId) })
      .then((response) => response.json() as Promise<{ changed?: boolean }>)
      .then((result) => { if (result.changed) void globalMutate(CHAT_UNREAD_KEY) })
      .catch(() => {})
  }, [key, lastId, loaded])

  if (error) return <p role="alert" className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">Nie udało się wczytać rozmowy.</p>
  if (!thread) return <p className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Wczytywanie…</p>

  return (
    <>
      {thread.side === 'bar' && thread.complaint && <ComplaintPanel orderId={orderId} complaint={thread.complaint as StaffComplaint} />}
      <BlockBanner thread={thread} />
      <MessageList thread={thread} theme={theme} />
      <Composer thread={thread} theme={theme} />
    </>
  )
}

/** iPhone/iPad Safari tab (not added to the home screen) – the only place iOS refuses web push. */
const isIosBrowserTab = () => {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  return ios && !standalone
}

/** Turns on push for chat replies on a customer device. Hidden once this device is subscribed. */
export function CustomerChatPushButton({ orderId, className }: { orderId: string; className?: string }) {
  const [state, setState] = useState<'unknown' | 'off' | 'on' | 'denied' | 'pending' | 'ios'>('unknown')
  const [iosHelp, setIosHelp] = useState(false)

  useEffect(() => {
    if (!isPushSupported()) {
      if (isIosBrowserTab()) setState('ios')
      return
    }
    if (Notification.permission === 'denied') { setState('denied'); return }
    if (Notification.permission !== 'granted') { setState('off'); return }
    registerServiceWorker()
      .then((registration) => registration?.pushManager.getSubscription() ?? null)
      .then((subscription) => {
        setState(subscription ? 'on' : 'off')
        // A guest device subscribed earlier is re-linked to this order, otherwise replies would not reach it.
        const guestHeaders = orderAuthHeaders(orderId)
        if (subscription && Object.keys(guestHeaders).length) void subscribeCustomerPush('site', guestHeaders)
      })
      .catch(() => setState('off'))
  }, [orderId])

  if (state === 'unknown' || state === 'on') return null

  if (state === 'ios') {
    return (
      <>
        <button
          type="button"
          onClick={() => setIosHelp(true)}
          className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-bold text-muted-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
        >
          <BellOff className="size-3.5" aria-hidden="true" />
          Powiadomienia
        </button>
        <Dialog open={iosHelp} onOpenChange={setIosHelp}>
          <DialogContent className="max-w-[calc(100%-2rem)] gap-4 rounded-2xl p-5 sm:max-w-sm">
            <div className="flex flex-col gap-1.5">
              <DialogTitle className="text-base font-extrabold text-foreground">Powiadomienia na iPhonie</DialogTitle>
              <DialogDescription className="text-pretty text-sm leading-relaxed text-muted-foreground">
                Apple nie pozwala wysyłać powiadomień ze strony otwartej w Safari. Działają dopiero, gdy dodasz Yummy do ekranu początkowego.
              </DialogDescription>
            </div>
            <ol className="flex flex-col gap-2 text-sm leading-relaxed text-foreground">
              <li className="flex items-center gap-2.5"><Share className="size-4 shrink-0 text-primary" aria-hidden="true" />Stuknij „Udostępnij” na dole Safari.</li>
              <li className="flex items-center gap-2.5"><SquarePlus className="size-4 shrink-0 text-primary" aria-hidden="true" />Wybierz „Do ekranu początkowego”.</li>
              <li className="flex items-center gap-2.5"><BellRing className="size-4 shrink-0 text-primary" aria-hidden="true" />Otwórz Yummy z ikony i włącz powiadomienia w czacie.</li>
            </ol>
            <p className="text-pretty text-xs leading-relaxed text-muted-foreground">Bez tego odpowiedź zobaczysz tylko, gdy ta strona jest otwarta.</p>
          </DialogContent>
        </Dialog>
      </>
    )
  }

  const enable = async () => {
    if (state === 'denied') {
      toast.error('Powiadomienia są zablokowane', { description: 'Włącz je w ustawieniach przeglądarki dla tej strony (ikona kłódki obok adresu).' })
      return
    }
    setState('pending')
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') { setState(permission === 'denied' ? 'denied' : 'off'); return }
    const guestHeaders = orderAuthHeaders(orderId)
    const ok = await subscribeCustomerPush(Object.keys(guestHeaders).length ? 'site' : 'club', guestHeaders)
    setState(ok ? 'on' : 'off')
    if (ok) toast.success('Dostaniesz powiadomienie, gdy odpiszemy.')
    else toast.error('Nie udało się włączyć powiadomień.')
  }

  return (
    <button
      type="button"
      onClick={() => void enable()}
      disabled={state === 'pending'}
      className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-bold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', className)}
    >
      <BellRing className="size-3.5" aria-hidden="true" />
      Włącz powiadomienia
    </button>
  )
}

/** Header + live thread. `onBack` shows an arrow (inside the inbox), `onClose` shows an X (standalone). */
export function OrderChatPanel({ orderId, onBack, onClose, titleAs: Title = 'h2', theme = 'default' }: { orderId: string; onBack?: () => void; onClose?: () => void; titleAs?: React.ElementType; theme?: 'default' | 'driver' }) {
  const { data: thread } = useSWR<ChatThread>(chatKey(orderId), fetchThread)
  const driverUi = theme === 'driver'
  const iconButton = cn(
    'grid shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    driverUi ? 'size-8 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700' : 'size-10 text-foreground hover:bg-muted',
  )
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className={cn('flex items-center gap-1 border-b', driverUi ? 'border-zinc-100 px-4 py-3' : 'border-border px-2 py-2')}>
        {onBack && (
          <button type="button" onClick={onBack} aria-label="Wróć do listy rozmów" className={cn(iconButton, driverUi && '-ml-1.5 mr-1')}>
            <ArrowLeft className={driverUi ? 'size-4' : 'size-5'} aria-hidden="true" />
          </button>
        )}
        <div className={cn('flex min-w-0 flex-1 flex-col', !onBack && !driverUi && 'pl-2')}>
          <Title className={cn('break-words leading-tight', driverUi ? 'text-[17px] font-semibold tracking-tight text-zinc-900' : 'truncate text-base font-extrabold text-foreground')}>
            {thread?.title ?? 'Rozmowa'}
          </Title>
          <p className={cn('truncate text-xs leading-relaxed', driverUi ? 'text-zinc-500' : 'text-muted-foreground')}>{thread?.subtitle ?? ' '}</p>
        </div>
        {thread?.side === 'customer' && thread.open && <CustomerChatPushButton orderId={orderId} className="shrink-0" />}
        {thread && thread.side !== 'customer' && <ChatMoreMenu thread={thread} iconButton={iconButton} />}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Zamknij rozmowę" className={cn(iconButton, driverUi && '-mr-1.5')}>
            <X className={driverUi ? 'size-4' : 'size-5'} aria-hidden="true" />
          </button>
        )}
      </header>
      <OrderChatThread orderId={orderId} theme={theme} />
    </div>
  )
}

/** Full screen on phones, a centered window on larger screens (or bottom sheet in driver mode). */
export function OrderChatDialog({ orderId, open, onOpenChange, theme = 'default' }: { orderId: string; open: boolean; onOpenChange: (open: boolean) => void; theme?: 'default' | 'driver' }) {
  if (theme === 'driver') {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="mx-auto flex w-full max-w-md flex-col gap-0 overflow-hidden rounded-t-[22px] border-t border-zinc-200/80 bg-white p-0 shadow-2xl data-[side=bottom]:h-[80dvh] data-[side=bottom]:sm:bottom-6 data-[side=bottom]:sm:h-[620px] sm:rounded-[22px] sm:border"
        >
          <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-200 sm:hidden" />
          <SheetTitle className="sr-only">Rozmowa o zamówieniu</SheetTitle>
          <SheetDescription className="sr-only">Wiadomości między klientem a Yummy.</SheetDescription>
          {open && <OrderChatPanel orderId={orderId} theme="driver" onClose={() => onOpenChange(false)} titleAs="p" />}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="left-0 top-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 pt-[env(safe-area-inset-top)] sm:left-1/2 sm:top-1/2 sm:h-[min(680px,85dvh)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:pt-0"
      >
        <DialogTitle className="sr-only">Rozmowa o zamówieniu</DialogTitle>
        <DialogDescription className="sr-only">Wiadomości między klientem a Yummy.</DialogDescription>
        {open && <OrderChatPanel orderId={orderId} onClose={() => onOpenChange(false)} titleAs="p" />}
      </DialogContent>
    </Dialog>
  )
}

/** Button with an unread badge that opens the order's conversation. */
export function OrderChatButton({ orderId, unread = 0, label = 'Czat', className, onClosed, iconOnly = false, theme = 'default' }: { orderId: string; unread?: number; label?: string; className?: string; onClosed?: () => void; iconOnly?: boolean; theme?: 'default' | 'driver' }) {
  const [open, setOpen] = useState(false)
  const dialog = <OrderChatDialog orderId={orderId} open={open} theme={theme} onOpenChange={(next) => { setOpen(next); if (!next) onClosed?.() }} />
  if (iconOnly) return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={unread ? `${label} - ${unread} nowe` : label}
        title={label}
        className={cn('relative flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2', className)}
      >
        <MessageCircle className="size-3.5" aria-hidden="true" />
        {unread > 0 && <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-extrabold leading-4 tabular-nums text-destructive-foreground ring-2 ring-card">{unread}</span>}
      </button>
      {dialog}
    </>
  )
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={unread ? `${label} - ${unread} nowe` : label}
        className={cn('relative inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        {label}
        {unread > 0 && (theme === 'driver'
          ? <span aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full bg-red-500 ring-2 ring-zinc-100" />
          : <span aria-hidden="true" className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-extrabold tabular-nums text-primary-foreground">{unread}</span>)}
      </button>
      {dialog}
    </>
  )
}

/** Opens the conversation from a notification link (?czat=<orderId>). */
export function OrderChatDeepLink({ theme = 'default' }: { theme?: 'default' | 'driver' }) {
  const [orderId, setOrderId] = useState<string | null>(null)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get(CHAT_PARAM)
    if (id && isUuid(id)) setOrderId(id)
  }, [])
  if (!orderId) return null
  return <OrderChatDialog orderId={orderId} open theme={theme} onOpenChange={(next) => { if (!next) setOrderId(null) }} />
}
