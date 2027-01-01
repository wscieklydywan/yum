'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { toast } from 'sonner'
import { ArrowLeft, Ban, Banknote, BellOff, BellRing, Bike, ChevronDown, CircleAlert, Clock, CreditCard, Gift, ImagePlus, Lock, MapPin, MessageCircle, MoreVertical, Phone, ReceiptText, Send, Share, ShieldCheck, Sparkles, SquarePlus, Trash2, Truck, UserRound, X, XCircle } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { isPushSupported, registerServiceWorker, subscribeCustomerPush } from '@/lib/pwa'
import { CHAT_MAX_IMAGES_PER_ORDER, CHAT_PARAM, CHAT_TEXT_MAX, CHAT_UNREAD_CUSTOMER_KEY, CHAT_UNREAD_KEY, chatImageUrl, chatKey, guestTokenFor, isUuid, type ChatMessage, type ChatOrderSummary, type ChatSide, type ChatThread, type ChatUnread } from '@/lib/order-chat'
import { trackingStepIndex, trackingSteps } from '@/lib/customer-tracking-steps'
import { formatScheduledFor } from '@/lib/use-customer-orders'
import { playMessageSound, unlockNotificationSound } from '@/lib/notification-sound'
import { useRestaurantStatus } from '@/lib/use-restaurant-status'
import { cn } from '@/lib/utils'
import { orderAuthHeaders } from '@/lib/order-complaints-client'
import { useAutoResizeTextarea } from '@/lib/use-auto-resize-textarea'
import { ComplaintPanel } from '@/components/chat/complaint-panel'
import { ComplaintTile } from '@/components/chat/complaint-tile'
import { ChatPhotoGallery, PhotoAttachmentStrip } from '@/components/chat/chat-photo'
import { BarCustomerAccountDialog, BarSendPerkDialog } from '@/components/chat/bar-chat-actions'
import { ReportForm } from '@/components/complaints/report-form'
import { prepareChatPhotos, uploadChatImages, type CompressedChatImage } from '@/lib/compress-chat-image'
import { CUSTOMER_ORDERS_KEY } from '@/lib/use-customer-orders'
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

/** Open conversations with unread counts. Staff get live updates; customers refresh via their order signal, push messages and focus. */
export function useChatUnread({ staff = false, enabled = true, asCustomer = false }: { staff?: boolean; enabled?: boolean; asCustomer?: boolean } = {}) {
  const unreadKey = asCustomer ? CHAT_UNREAD_CUSTOMER_KEY : CHAT_UNREAD_KEY
  useBroadcastRefresh('workshop:chat', UNREAD_KEYS, staff && enabled)
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'chat-push') void globalMutate(unreadKey)
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [enabled, unreadKey])
  const { data } = useSWR<{ chats: ChatUnread[] }>(enabled ? unreadKey : null, fetchJson, { revalidateOnFocus: true, dedupingInterval: 2000 })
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

function clearChatParamFromUrl(orderId: string) {
  const current = new URL(window.location.href)
  if (current.searchParams.get(CHAT_PARAM) !== orderId) return
  current.searchParams.delete(CHAT_PARAM)
  window.history.replaceState(window.history.state, '', current)
}

const activeChatParams = new Map<string, number>()

function useChatParam(orderId: string) {
  useEffect(() => {
    const count = (activeChatParams.get(orderId) ?? 0) + 1
    activeChatParams.set(orderId, count)
    // Delay slightly so parent useBackButtonClose pushes its modal history entry first.
    const addTimer = window.setTimeout(() => {
      if ((activeChatParams.get(orderId) ?? 0) <= 0) return
      const url = new URL(window.location.href)
      if (url.searchParams.get(CHAT_PARAM) === orderId) return
      url.searchParams.set(CHAT_PARAM, orderId)
      window.history.replaceState(window.history.state, '', url)
    }, 25)
    return () => {
      window.clearTimeout(addTimer)
      const next = Math.max(0, (activeChatParams.get(orderId) ?? 1) - 1)
      if (next === 0) activeChatParams.delete(orderId)
      else activeChatParams.set(orderId, next)
      if (next > 0) return
      clearChatParamFromUrl(orderId)
      // Also clear after useBackButtonClose's async history.go(-1) settles.
      window.setTimeout(() => {
        if (!activeChatParams.has(orderId)) clearChatParamFromUrl(orderId)
      }, 40)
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

function SenderAvatar({ side, label }: { side: ChatSide; label?: string }) {
  if (side === 'bar') {
    return (
      <img
        src="/club-icon-192.png"
        alt=""
        width={16}
        height={16}
        className="size-4 shrink-0 rounded-full object-cover"
      />
    )
  }
  if (side === 'driver') {
    return (
      <span className="grid size-4 shrink-0 place-items-center rounded-full bg-zinc-800 text-white" aria-hidden="true">
        <Bike className="size-2.5" />
      </span>
    )
  }
  const initial = (label ?? 'K').trim().charAt(0).toUpperCase() || 'K'
  return (
    <span className="grid size-4 shrink-0 place-items-center rounded-full bg-zinc-200 text-[9px] font-bold text-zinc-700" aria-hidden="true">
      {initial}
    </span>
  )
}

function HeaderAvatar({ thread, restaurantOpen }: { thread?: ChatThread; restaurantOpen?: boolean }) {
  if (!thread || thread.side !== 'customer') return null
  return (
    <div className="relative shrink-0">
      <img
        src="/club-icon-192.png"
        alt="Yummy"
        width={40}
        height={40}
        className="size-10 rounded-full object-cover ring-1 ring-zinc-200/80"
      />
      {restaurantOpen && thread.open && (
        <span className="absolute bottom-0 right-0 size-3 rounded-full bg-emerald-500 ring-2 ring-white" aria-hidden="true" />
      )}
    </div>
  )
}

/** Tracks mobile soft-keyboard height so the composer stays flush above the keyboard on iOS & Android. */
export function useVisualViewportMetrics(active = true) {
  const [metrics, setMetrics] = useState<{ height: number | null; keyboardOpen: boolean }>({ height: null, keyboardOpen: false })
  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) return
    const vv = window.visualViewport
    const update = () => {
      const keyboardOpen = window.innerHeight - vv.height > 120
      setMetrics({ height: keyboardOpen ? Math.round(vv.height) : null, keyboardOpen })
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [active])
  return metrics
}

function ThreadStartBadge({ number }: { number: number | string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f1efec] px-3 py-1 text-[11px] font-semibold text-zinc-600">
      <Sparkles className="size-3 text-[#d71f16]" aria-hidden="true" />
      Czat dla zamówienia {formatOrderNumber(number)}
    </span>
  )
}

function MessageList({ thread, keyboardOpen = false }: { thread: ChatThread; theme?: 'default' | 'driver'; keyboardOpen?: boolean }) {
  const endRef = useRef<HTMLDivElement>(null)
  const lastId = thread.messages.at(-1)?.id
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [lastId, keyboardOpen])

  const lastMine = [...thread.messages].reverse().find((message) => isMine(message, thread.side))
  const seen = lastMine && thread.otherReadAt && thread.otherReadAt >= lastMine.at
  const milestones = thread.milestones ?? []

  const timeline = useMemo(() => {
    const entries: ({ kind: 'message'; at: number; message: ChatMessage } | { kind: 'milestone'; at: number; id: string; label: string; iso: string })[] = [
      ...thread.messages.map((message) => ({ kind: 'message' as const, at: Date.parse(message.at) || 0, message })),
      ...milestones.map((ms) => ({ kind: 'milestone' as const, at: Date.parse(ms.at) || 0, id: ms.id, label: ms.label, iso: ms.at })),
    ]
    entries.sort((a, b) => (a.at !== b.at ? a.at - b.at : a.kind === 'milestone' ? -1 : 1))
    return entries
  }, [milestones, thread.messages])

  if (!thread.messages.length && !milestones.length) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-between bg-white px-6 py-4 text-center">
        <ThreadStartBadge number={thread.number} />
        <div className="flex flex-col items-center gap-2">
          <span className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="size-5" aria-hidden="true" /></span>
          <p className="text-sm font-semibold text-zinc-800">{thread.side === 'customer' ? 'Masz pytanie o zamówienie?' : 'Brak wiadomości'}</p>
          <p className="text-pretty text-xs leading-relaxed text-zinc-400">{thread.side === 'customer' ? 'Napisz, jeśli coś się spóźnia albo chcesz zgłosić problem. Odpiszemy tutaj.' : 'Możesz napisać do klienta pierwszy.'}</p>
        </div>
        <span aria-hidden="true" />
      </div>
    )
  }

  return (
    <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain bg-white px-4 py-4" aria-label="Wiadomości">
      <li className="my-1 flex justify-center">
        <ThreadStartBadge number={thread.number} />
      </li>
      {timeline.map((entry, index) => {
        if (entry.kind === 'milestone') {
          return (
            <li key={entry.id} className="my-1 flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f7f5f2] px-3 py-1 text-[11px] font-medium text-zinc-500 ring-1 ring-zinc-200/70">
                {entry.label} · {formatTime(entry.iso)}
              </span>
            </li>
          )
        }
        const message = entry.message
        const mine = isMine(message, thread.side)
        const previousEntry = timeline[index - 1]
        const previousSide = previousEntry?.kind === 'message' ? previousEntry.message.side : null
        const showName = !mine && previousSide !== message.side
        if (message.kind === 'complaint' || message.kind === 'resolution') {
          return (
            <li key={message.id} className={cn('flex w-full max-w-[92%] flex-col sm:max-w-[85%]', mine ? 'items-end self-end' : 'items-start self-start')}>
              <ComplaintTile message={message} thread={thread} mine={mine} />
              <span className="mt-0.5 px-1 text-[10.5px] tabular-nums text-zinc-400">{sideLabel(message)} · {formatTime(message.at)}</span>
            </li>
          )
        }
        const photoSrcs = (message.imageFiles ?? []).map((file) =>
          chatImageUrl(thread.orderId, file, thread.guest ? guestTokenFor(thread.orderId) : null),
        )
        return (
          <li key={message.id} className={cn('flex max-w-[82%] flex-col', mine ? 'items-end self-end' : 'items-start self-start')}>
            {showName && (
              <span className="mb-1 flex items-center gap-1.5 px-0.5 text-[11px] font-semibold text-zinc-500">
                <SenderAvatar side={message.side} label={message.name} />
                <span>{sideLabel(message)}</span>
              </span>
            )}
            <div
              className={cn(
                'flex flex-col gap-1.5 rounded-2xl',
                message.body ? 'px-3.5 py-2' : 'p-1.5',
                mine
                  ? 'rounded-br-md bg-primary text-primary-foreground'
                  : 'rounded-bl-md bg-[#f1efec] text-zinc-900',
              )}
            >
              <ChatPhotoGallery srcs={photoSrcs} alt="Zdjęcie w czacie" className="self-start" />
              {message.body && (
                <p className="whitespace-pre-wrap break-words text-sm leading-snug">
                  {message.body}
                </p>
              )}
            </div>
            <span className="mt-0.5 px-1 text-[10.5px] tabular-nums text-zinc-400">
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

function Composer({ thread, asCustomer = false, keyboardOpen = false }: { thread: ChatThread; theme?: 'default' | 'driver'; asCustomer?: boolean; keyboardOpen?: boolean }) {
  const [value, setValueState] = useState(() => readDraft(thread.orderId))
  const setValue = (next: string) => { setValueState(next); writeDraft(thread.orderId, next) }
  const [pending, setPending] = useState(false)
  const [compressing, setCompressing] = useState(false)
  const [photos, setPhotos] = useState<CompressedChatImage[]>([])
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const photosRef = useRef<CompressedChatImage[]>([])
  photosRef.current = photos
  useAutoResizeTextarea(textareaRef, value, 144)
  const key = chatKey(thread.orderId, asCustomer)

  useEffect(() => {
    return () => {
      for (const item of photosRef.current) URL.revokeObjectURL(item.previewUrl)
    }
  }, [])

  const removePhoto = (id: string) => {
    setPhotos((current) => {
      const target = current.find((item) => item.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return current.filter((item) => item.id !== id)
    })
  }

  const openPhotoPicker = () => {
    if (photos.length >= CHAT_MAX_IMAGES_PER_ORDER) {
      toast.info(`Możesz załączyć maksymalnie ${CHAT_MAX_IMAGES_PER_ORDER} zdjęć.`)
      return
    }
    fileInputRef.current?.click()
  }

  const onSelectPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!picked.length) return
    setCompressing(true)
    setError(null)
    try {
      const { photos: next, limitExceeded } = await prepareChatPhotos(picked, photos.length)
      if (next.length) setPhotos((current) => [...current, ...next])
      if (limitExceeded) toast.info(`Możesz załączyć maksymalnie ${CHAT_MAX_IMAGES_PER_ORDER} zdjęć.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się przygotować zdjęcia.')
    } finally {
      setCompressing(false)
    }
  }

  const sendBody = async (rawBody: string, clearDraft: boolean, attachedPhotos: CompressedChatImage[] = []) => {
    const body = rawBody.trim()
    if ((!body && !attachedPhotos.length) || pending || compressing) return
    setPending(true)
    setError(null)
    let imageFiles: string[] = []
    if (attachedPhotos.length) {
      try {
        imageFiles = await uploadChatImages(thread.orderId, attachedPhotos, orderAuthHeaders(thread.orderId), asCustomer)
      } catch (err) {
        setPending(false)
        setError(err instanceof Error ? err.message : 'Nie udało się wysłać zdjęć.')
        return
      }
    }

    const response = await fetch(key, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...orderAuthHeaders(thread.orderId) },
      body: JSON.stringify({ body, ...(imageFiles.length ? { images: imageFiles } : {}) }),
    }).catch(() => null)
    setPending(false)
    if (!response?.ok) {
      const data = (await response?.json().catch(() => null)) as { error?: string } | null
      setError(data?.error ?? 'Brak połączenia. Spróbuj ponownie.')
      if (response?.status === 403 || response?.status === 429) void globalMutate(key)
      return
    }
    const message = (await response.json()) as ChatMessage
    if (clearDraft) {
      setValue('')
      for (const item of attachedPhotos) URL.revokeObjectURL(item.previewUrl)
      setPhotos([])
    }
    void globalMutate<ChatThread>(key, (current) => current && !current.messages.some((item) => item.id === message.id) ? { ...current, messages: [...current.messages, message] } : current, { revalidate: false })
    void globalMutate(asCustomer ? CHAT_UNREAD_CUSTOMER_KEY : CHAT_UNREAD_KEY)
  }

  const send = (event?: FormEvent) => {
    event?.preventDefault()
    void sendBody(value, true, photos)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void sendBody(value, true, photos)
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
    <form autoComplete="off" onSubmit={send} className="flex shrink-0 flex-col gap-1.5 border-t border-zinc-100 bg-white">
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
      {error && <p role="alert" className="mx-4 mt-1 rounded-lg bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive">{error}</p>}
      <PhotoAttachmentStrip
        photos={photos}
        disabled={pending || compressing}
        onRemove={removePhoto}
        onAddMore={openPhotoPicker}
        className="mx-4 mt-2.5"
      />
      <div
        className={cn(
          'flex items-end gap-2 px-4',
          thread.side === 'driver' ? 'pt-1.5' : 'pt-2.5',
          keyboardOpen ? 'pb-2.5' : 'pb-[max(env(safe-area-inset-bottom),0.75rem)]',
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
          onChange={onSelectPhotos}
          className="sr-only"
          aria-hidden="true"
        />
        <button
          type="button"
          disabled={pending || compressing}
          onClick={openPhotoPicker}
          aria-label="Dodaj zdjęcia"
          title="Dodaj zdjęcia"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          <ImagePlus className="size-[18px]" aria-hidden="true" />
        </button>
        <label htmlFor={`chat-input-${thread.orderId}`} className="sr-only">Wiadomość</label>
        <textarea
          ref={textareaRef}
          id={`chat-input-${thread.orderId}`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={CHAT_TEXT_MAX}
          enterKeyHint="send"
          autoComplete="off"
          autoCapitalize="sentences"
          data-form-type="other"
          data-lpignore="true"
          data-1p-ignore="true"
          data-bwignore="true"
          placeholder="Wiadomość…"
          className="max-h-36 min-h-11 flex-1 resize-none rounded-2xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-base leading-relaxed text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white sm:text-sm"
        />
        <button
          type="submit"
          disabled={pending || compressing || (!value.trim() && !photos.length)}
          aria-label="Wyślij"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-40"
        >
          <Send className="size-4" aria-hidden="true" />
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

/** Staff "more" menu in the chat header, like Messenger: customer account, perks, block, close & delete. */
function ChatMoreMenu({ thread, iconButton }: { thread: ChatThread; iconButton: string }) {
  const [confirming, setConfirming] = useState<StaffAction | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const [perkOpen, setPerkOpen] = useState(false)
  const { pending, moderate, close } = useStaffActions(thread)
  const copy = confirming ? CONFIRM_COPY[confirming] : null
  const isBar = thread.side === 'bar'
  const hasMemberAccount = Boolean(thread.customerId)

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
          {isBar && (
            <>
              <DropdownMenuItem
                className="min-h-10 gap-2.5 px-2.5"
                disabled={!hasMemberAccount}
                onClick={() => { if (hasMemberAccount) setAccountOpen(true) }}
              >
                <UserRound aria-hidden="true" />
                <span>{hasMemberAccount ? 'Sprawdź konto klienta' : 'Gość (brak konta Club)'}</span>
              </DropdownMenuItem>
              {thread.open && (
                <DropdownMenuItem className="min-h-10 gap-2.5 px-2.5" onClick={() => setPerkOpen(true)}>
                  <Gift aria-hidden="true" />
                  Wyślij bonus klientowi
                </DropdownMenuItem>
              )}
              {(thread.canModerate || thread.canClose) && <DropdownMenuSeparator />}
            </>
          )}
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

      {isBar && thread.customerId && (
        <BarCustomerAccountDialog
          customerId={thread.customerId}
          name={thread.orderSummary?.customer ?? undefined}
          open={accountOpen}
          onOpenChange={setAccountOpen}
        />
      )}
      {isBar && (
        <BarSendPerkDialog
          orderId={thread.orderId}
          hasCustomer={hasMemberAccount}
          open={perkOpen}
          onOpenChange={setPerkOpen}
        />
      )}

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
export function OrderChatThread({ orderId, theme = 'default', asCustomer = false, keyboardOpen = false }: { orderId: string; theme?: 'default' | 'driver'; asCustomer?: boolean; keyboardOpen?: boolean }) {
  const key = chatKey(orderId, asCustomer)
  const unreadKey = asCustomer ? CHAT_UNREAD_CUSTOMER_KEY : CHAT_UNREAD_KEY
  const keys = useMemo(() => [key], [key])
  useChatParam(orderId)
  const { data: thread, error } = useSWR<ChatThread>(key, fetchThread, { revalidateOnFocus: true })
  // Members listen on their authorized topic; guests on the empty-ping guest topic. No polling either way.
  const loadedAs = thread ? (thread.guest ? 'guest' : 'member') : null
  useBroadcastRefresh(`order-chat:${orderId}`, keys, loadedAs === 'member', thread?.side !== 'bar')
  useBroadcastRefresh(`guest-order:${orderId}`, keys, loadedAs === 'guest' && thread?.open !== false, true)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'chat-push' && (!event.data.orderId || event.data.orderId === orderId)) {
        void globalMutate(key)
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [key, orderId])

  // Depends on the last message only: the thread object also changes on the other side's read receipt,
  // and re-marking on that bounced read signals between two open chats forever.
  const lastId = thread?.messages.at(-1)?.id
  const loaded = Boolean(thread)
  useEffect(() => {
    if (!loaded) return
    void fetch(key, { method: 'PUT', headers: orderAuthHeaders(orderId) })
      .then((response) => response.json() as Promise<{ changed?: boolean }>)
      .then((result) => { if (result.changed) void globalMutate(unreadKey) })
      .catch(() => {})
  }, [key, unreadKey, lastId, loaded, orderId])

  if (error) return <p role="alert" className="flex flex-1 items-center justify-center bg-white px-6 text-center text-sm text-zinc-500">Nie udało się wczytać rozmowy.</p>
  if (!thread) return <p className="flex flex-1 items-center justify-center bg-white text-sm text-zinc-400">Wczytywanie…</p>

  return (
    <>
      {thread.side === 'bar' && thread.complaint && <ComplaintPanel orderId={orderId} complaint={thread.complaint as StaffComplaint} />}
      <BlockBanner thread={thread} />
      <MessageList thread={thread} theme={theme} keyboardOpen={keyboardOpen} />
      <Composer thread={thread} theme={theme} asCustomer={asCustomer} keyboardOpen={keyboardOpen} />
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

const formatMoney = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`

function OrderSummaryView({ number, summary, onBackToChat }: { number: number | string; summary: ChatOrderSummary; onBackToChat: () => void }) {
  const current = trackingStepIndex({ status: summary.status, type: summary.type, out_for_delivery_at: summary.outForDeliveryAt })
  const steps = trackingSteps(summary.type)
  const cancelled = summary.status === 'cancelled'
  const finished = summary.status === 'handed_off'
  const at = (value: string | null, index: number) => (value ? formatTime(value) : index === current ? 'Teraz' : '-')
  const times = summary.type === 'Dostawa'
    ? [formatTime(summary.createdAt), current > 1 ? '✓' : at(null, 1), at(summary.readyAt, 2), at(summary.outForDeliveryAt, 3), at(summary.handedOffAt, 4)]
    : [formatTime(summary.createdAt), current > 1 ? '✓' : at(null, 1), at(summary.readyAt, 2), at(summary.handedOffAt, 3)]

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-zinc-50/60">
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
        <div className="flex flex-col gap-3.5">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-500">
                  {`Zamówienie ${formatOrderNumber(number)} · ${summary.type}`}
                </p>
                <p className="mt-0.5 text-base font-bold text-zinc-900">{summary.customer}</p>
              </div>
              <div className="text-right">
                <p className={cn('text-base font-black tabular-nums text-zinc-900', cancelled && 'text-zinc-400 line-through')}>
                  {formatMoney(summary.total)}
                </p>
                <span className={cn('mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold', summary.paid ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-600')}>
                  {summary.paid ? 'Opłacone' : 'Nieopłacone'}
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
              <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium', summary.scheduledFor ? 'bg-amber-50 text-amber-800' : 'bg-zinc-100 text-zinc-700')}>
                <Clock className="size-3.5" aria-hidden="true" />
                {summary.scheduledFor ? `Na godzinę: ${formatScheduledFor(summary.scheduledFor)}` : `Złożone ${formatTime(summary.createdAt)}`}
              </span>
              {summary.paymentLabel && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 font-medium text-zinc-700">
                  {summary.paymentLabel.toLowerCase().includes('karta') ? <CreditCard className="size-3.5" aria-hidden="true" /> : <Banknote className="size-3.5" aria-hidden="true" />}
                  {summary.paymentLabel}
                </span>
              )}
              {summary.driverName && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 font-medium text-zinc-700">
                  <Truck className="size-3.5" aria-hidden="true" />
                  {`Kierowca: ${summary.driverName}`}
                </span>
              )}
            </div>

            {(summary.phone || summary.address) && (
              <div className="mt-2.5 flex flex-col gap-1.5 border-t border-zinc-100 pt-2.5 text-xs text-zinc-600">
                {summary.phone && (
                  <a href={`tel:${summary.phone.replace(/\s+/g, '')}`} className="inline-flex items-center gap-2 font-semibold text-zinc-800 hover:text-primary">
                    <Phone className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                    {summary.phone}
                  </a>
                )}
                {summary.address && (
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                    <span>{summary.address}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-3.5">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Przebieg realizacji</p>
            {cancelled ? (
              <div className="rounded-xl bg-red-50 px-3 py-2.5 text-xs text-red-900">
                <p className="flex items-center gap-1.5 font-bold">
                  <XCircle className="size-4 shrink-0" aria-hidden="true" />
                  {summary.cancelledBy === 'customer' ? 'Klient anulował zamówienie' : 'Zamówienie anulowane'}
                  {summary.cancelledAt ? ` · ${formatTime(summary.cancelledAt)}` : ''}
                </p>
                {summary.cancelReason && <p className="mt-1">{`Powód: ${summary.cancelReason}`}</p>}
              </div>
            ) : (
              <>
                <ol className={cn('grid', steps.length === 5 ? 'grid-cols-5' : 'grid-cols-4')} aria-label="Etapy realizacji">
                  {steps.map((step, index) => {
                    const state = index < current || (finished && index === current) ? 'done' : index === current ? 'active' : 'todo'
                    const StepIcon = step.icon
                    return (
                      <li key={step.label} className="relative flex min-w-0 flex-col items-center text-center">
                        {index > 0 && (
                          <span
                            aria-hidden="true"
                            className={cn('absolute right-1/2 top-4 z-0 h-0.5 w-full -translate-y-1/2', state === 'todo' ? 'bg-zinc-200' : 'bg-emerald-500')}
                          />
                        )}
                        <span
                          className={cn(
                            'relative z-10 grid size-8 place-items-center rounded-full ring-4 ring-white transition-colors',
                            state === 'done' && 'bg-emerald-500 text-white',
                            state === 'active' && 'bg-amber-500 text-white',
                            state === 'todo' && 'bg-zinc-100 text-zinc-400',
                          )}
                        >
                          <StepIcon className="size-4" aria-hidden="true" />
                        </span>
                        <span className={cn('mt-1.5 text-[10px] font-semibold leading-tight', state === 'active' && 'text-amber-700', state === 'todo' && 'text-zinc-400')}>
                          {step.label}
                        </span>
                        <span className="mt-0.5 text-[10px] tabular-nums text-zinc-500">{times[index]}</span>
                      </li>
                    )
                  })}
                </ol>
                {steps[current] && (
                  <p className="mt-3 rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
                    {steps[current].hint}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-3.5">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Co zamówiono</p>
            <ul className="flex flex-col divide-y divide-zinc-100">
              {summary.items.length === 0 ? (
                <li className="py-2 text-xs text-zinc-400">Brak szczegółów pozycji</li>
              ) : summary.items.map((item, index) => (
                <li key={`${item.name}-${index}`} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold leading-snug text-zinc-900">
                      <span className="tabular-nums text-primary">{item.quantity}×</span> {item.name}
                    </p>
                    {item.options && <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">{item.options}</p>}
                  </div>
                  {item.unitPrice !== null && (
                    <p className="shrink-0 text-[13px] font-semibold tabular-nums text-zinc-700">{formatMoney(item.unitPrice * item.quantity)}</p>
                  )}
                </li>
              ))}
            </ul>

            {summary.note && (
              <p className="mt-2.5 rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
                <span className="font-semibold text-zinc-800">Uwagi: </span>
                {summary.note}
              </p>
            )}

            <dl className="mt-3 flex flex-col gap-1 border-t border-dashed border-zinc-200 pt-2.5 text-xs">
              <div className="flex justify-between gap-3 text-zinc-500">
                <dt>Produkty</dt>
                <dd className="tabular-nums">{formatMoney(summary.subtotal > 0 ? summary.subtotal : summary.total)}</dd>
              </div>
              {summary.discount > 0 && (
                <div className="flex justify-between gap-3 font-semibold text-emerald-700">
                  <dt>Rabat</dt>
                  <dd className="tabular-nums">-{formatMoney(summary.discount)}</dd>
                </div>
              )}
              {summary.deliveryFee > 0 && (
                <div className="flex justify-between gap-3 text-zinc-500">
                  <dt>Dostawa</dt>
                  <dd className="tabular-nums">{formatMoney(summary.deliveryFee)}</dd>
                </div>
              )}
              <div className="mt-1 flex justify-between gap-3 text-sm font-black text-zinc-900">
                <dt>Razem</dt>
                <dd className="tabular-nums">{formatMoney(summary.total)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <div className="border-t border-zinc-100 bg-white px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <button
          type="button"
          onClick={onBackToChat}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-zinc-800"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Wróć do rozmowy
        </button>
      </div>
    </div>
  )
}

/** Header + live thread. `onBack` shows an arrow (inside the inbox), `onClose` shows an X (standalone). */
export function OrderChatPanel({ orderId, onBack, onClose, titleAs: Title = 'h2', theme = 'default', asCustomer = false, keyboardOpen = false }: { orderId: string; onBack?: () => void; onClose?: () => void; titleAs?: React.ElementType; theme?: 'default' | 'driver'; asCustomer?: boolean; keyboardOpen?: boolean }) {
  const key = chatKey(orderId, asCustomer)
  const { data: thread } = useSWR<ChatThread>(key, fetchThread)
  const { status: restaurantStatus } = useRestaurantStatus({ enabled: asCustomer || thread?.side === 'customer' })
  const restaurantOpen = restaurantStatus?.acceptingOrders === true
  const [showOrder, setShowOrder] = useState(false)
  const [showReport, setShowReport] = useState(false)
  useEffect(() => {
    setShowOrder(false)
    setShowReport(false)
  }, [orderId])
  useBackButtonClose(showReport, (next) => {
    if (!next) setShowReport(false)
  })
  useBackButtonClose(showOrder, (next) => {
    if (!next) setShowOrder(false)
  })
  const canInspectOrder = Boolean(thread?.orderSummary)
  const isCustomerHeader = thread?.side === 'customer' || asCustomer
  const unreadKey = asCustomer ? CHAT_UNREAD_CUSTOMER_KEY : CHAT_UNREAD_KEY
  const iconButton = 'grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <header className="flex items-center gap-3 border-b border-zinc-200/80 px-4 py-3">
        {(onBack || showReport) && (
          <button
            type="button"
            onClick={() => {
              if (showReport) { setShowReport(false); return }
              if (showOrder) { setShowOrder(false); return }
              onBack?.()
            }}
            aria-label={showOrder || showReport ? 'Wróć do rozmowy' : 'Wróć do listy rozmów'}
            className={cn(iconButton, '-ml-1.5')}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </button>
        )}
        <HeaderAvatar thread={thread} restaurantOpen={restaurantOpen} />
        {canInspectOrder ? (
          <button
            type="button"
            onClick={() => setShowOrder((value) => !value)}
            aria-expanded={showOrder}
            title="Kliknij, żeby podejrzeć zamówienie i przebieg dostawy"
            className="group flex min-w-0 flex-1 flex-col rounded-xl px-1.5 py-0.5 text-left transition-colors hover:bg-zinc-100/80"
          >
            <span className="flex items-center gap-1.5">
              <Title className="truncate text-[16px] font-semibold leading-tight tracking-tight text-zinc-900">
                {thread?.title ?? 'Rozmowa'}
              </Title>
              <span className={cn('inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold transition-colors', showOrder ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 group-hover:bg-zinc-200')}>
                <ReceiptText className="size-2.5" aria-hidden="true" />
                <span>{showOrder ? 'Ukryj' : 'Zamówienie'}</span>
                <ChevronDown className={cn('size-2.5 transition-transform', showOrder && 'rotate-180')} aria-hidden="true" />
              </span>
            </span>
            <p className="truncate text-xs leading-relaxed text-zinc-500">{thread?.subtitle ?? ' '}</p>
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col">
            <Title className={cn(
              'truncate leading-tight tracking-tight text-zinc-900',
              isCustomerHeader ? 'text-sm font-extrabold' : 'text-[16px] font-semibold',
            )}>
              {showReport ? 'Zgłoś problem' : (thread?.title ?? 'Rozmowa')}
            </Title>
            {showReport ? (
              <p className="truncate text-xs leading-relaxed text-zinc-500">
                {`Zamówienie #${thread?.number ?? ''} · obsłużymy najpóźniej do 48h`}
              </p>
            ) : isCustomerHeader && thread?.open && restaurantOpen ? (
              <p className="truncate text-[11px] font-medium text-emerald-700">
                Lokal otwarty · odpisuje w ok. 2 min
              </p>
            ) : (
              <p className="truncate text-xs leading-relaxed text-zinc-500">{thread?.subtitle ?? ' '}</p>
            )}
          </div>
        )}
        {!showReport && thread?.side === 'customer' && thread.open && <CustomerChatPushButton orderId={orderId} className="shrink-0" />}
        {!showReport && thread && thread.side !== 'customer' && <ChatMoreMenu thread={thread} iconButton={iconButton} />}
        {(onClose || showReport) && (
          <button
            type="button"
            onClick={() => {
              if (showReport) { setShowReport(false); return }
              onClose?.()
            }}
            aria-label={showReport ? 'Zamknij zgłoszenie i wróć do czatu' : 'Zamknij rozmowę'}
            className={cn(
              isCustomerHeader
                ? 'grid size-9 shrink-0 place-items-center rounded-full bg-zinc-100 text-zinc-700 transition-colors hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                : cn(iconButton, '-mr-1.5'),
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </header>
      {showReport && thread?.canReportProblem ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-zinc-50/60 p-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
            <ReportForm
              orderId={orderId}
              guest={Boolean(thread.guest)}
              asCustomer={asCustomer}
              onDone={() => {
                setShowReport(false)
                void globalMutate(key)
                void globalMutate(unreadKey)
                void globalMutate(CUSTOMER_ORDERS_KEY)
              }}
            />
          </div>
        </div>
      ) : (
        <>
          {showOrder && thread?.orderSummary && (
            <OrderSummaryView number={thread.number} summary={thread.orderSummary} onBackToChat={() => setShowOrder(false)} />
          )}
          <div className={cn('min-h-0 flex-1 flex-col', showOrder && thread?.orderSummary ? 'hidden' : 'flex')}>
            {thread?.canReportProblem && (
              <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-zinc-100 bg-zinc-50/90 px-4 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <CircleAlert className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <p className="truncate text-xs font-medium text-zinc-700">Coś nie tak z Twoim zamówieniem?</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReport(true)}
                  className="inline-flex h-7 shrink-0 items-center rounded-full bg-ink px-3 text-[11px] font-bold text-ink-foreground transition-colors hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                >
                  Zgłoś problem
                </button>
              </div>
            )}
            <OrderChatThread orderId={orderId} theme={theme} asCustomer={asCustomer} keyboardOpen={keyboardOpen} />
          </div>
        </>
      )}
    </div>
  )
}

/** Full screen on phones, a right-side sheet on larger screens (or bottom sheet in driver mode). */
export function OrderChatDialog({
  orderId,
  open,
  onOpenChange,
  theme = 'default',
  presentation,
  asCustomer = false,
}: {
  orderId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  theme?: 'default' | 'driver'
  presentation?: 'dialog' | 'bottom' | 'right'
  asCustomer?: boolean
}) {
  const layout = presentation ?? 'right'
  const viewport = useVisualViewportMetrics(open && layout !== 'dialog')
  useBackButtonClose(open, onOpenChange)

  if (layout === 'bottom') {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          style={viewport.height ? { height: `${Math.min(viewport.height, Math.round(viewport.height * 0.92))}px` } : undefined}
          className="mx-auto flex w-full max-w-md flex-col gap-0 overflow-hidden rounded-t-[22px] border-t border-zinc-200/80 bg-white p-0 shadow-2xl data-[side=bottom]:h-[80dvh] data-[side=bottom]:sm:bottom-6 data-[side=bottom]:sm:h-[620px] sm:rounded-[22px] sm:border"
        >
          <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-200 sm:hidden" />
          <SheetTitle className="sr-only">Rozmowa o zamówieniu</SheetTitle>
          <SheetDescription className="sr-only">Wiadomości między klientem a Yummy.</SheetDescription>
          {open && <OrderChatPanel orderId={orderId} theme={theme} asCustomer={asCustomer} keyboardOpen={viewport.keyboardOpen} onClose={() => onOpenChange(false)} titleAs="p" />}
        </SheetContent>
      </Sheet>
    )
  }
  if (layout === 'dialog') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="left-0 top-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 pt-[env(safe-area-inset-top)] sm:left-1/2 sm:top-1/2 sm:h-[min(680px,85dvh)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:pt-0"
        >
          <DialogTitle className="sr-only">Rozmowa o zamówieniu</DialogTitle>
          <DialogDescription className="sr-only">Wiadomości między klientem a Yummy.</DialogDescription>
          {open && <OrderChatPanel orderId={orderId} theme={theme} asCustomer={asCustomer} onClose={() => onOpenChange(false)} titleAs="p" />}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        style={viewport.height ? { height: `${viewport.height}px` } : undefined}
        className="flex h-dvh w-full max-w-none flex-col gap-0 border-l-0 bg-white p-0 pt-[env(safe-area-inset-top)] shadow-2xl data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:max-w-none sm:border-l sm:border-zinc-200/80 sm:pt-0 data-[side=right]:sm:max-w-md"
      >
        <SheetTitle className="sr-only">Rozmowa o zamówieniu</SheetTitle>
        <SheetDescription className="sr-only">Wiadomości między klientem a Yummy.</SheetDescription>
        {open && <OrderChatPanel orderId={orderId} theme={theme} asCustomer={asCustomer} keyboardOpen={viewport.keyboardOpen} onClose={() => onOpenChange(false)} titleAs="p" />}
      </SheetContent>
    </Sheet>
  )
}

/** Button with an unread badge that opens the order's conversation. */
export function OrderChatButton({
  orderId,
  unread = 0,
  label = 'Czat',
  className,
  onClosed,
  iconOnly = false,
  theme = 'default',
  presentation,
  asCustomer = false,
}: {
  orderId: string
  unread?: number
  label?: string
  className?: string
  onClosed?: () => void
  iconOnly?: boolean
  theme?: 'default' | 'driver'
  presentation?: 'dialog' | 'bottom' | 'right'
  asCustomer?: boolean
}) {
  const [open, setOpen] = useState(false)
  const dialog = <OrderChatDialog orderId={orderId} open={open} theme={theme} presentation={presentation} asCustomer={asCustomer} onOpenChange={(next) => { setOpen(next); if (!next) onClosed?.() }} />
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
export function OrderChatDeepLink({ theme = 'default', asCustomer = false }: { theme?: 'default' | 'driver'; asCustomer?: boolean }) {
  const [orderId, setOrderId] = useState<string | null>(null)
  useEffect(() => {
    const url = new URL(window.location.href)
    const id = url.searchParams.get(CHAT_PARAM)
    if (id && isUuid(id)) {
      url.searchParams.delete(CHAT_PARAM)
      window.history.replaceState(window.history.state, '', url)
      setOrderId(id)
    }
  }, [])
  if (!orderId) return null
  return <OrderChatDialog orderId={orderId} open theme={theme} asCustomer={asCustomer} onOpenChange={(next) => { if (!next) setOrderId(null) }} />
}
