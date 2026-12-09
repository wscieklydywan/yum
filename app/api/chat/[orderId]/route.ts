import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { activeChatBlock, chatError, isOnRoute, loadChatAccess, type ChatBlockRow, type ChatOrder } from '@/lib/order-chat-server'
import { sendChatPush } from '@/lib/push'
import { CHAT_MAX_LENGTH, type ChatMessage, type ChatMessageKind, type ChatSide, type ChatThread } from '@/lib/order-chat'
import { toCustomerComplaint, toStaffComplaint } from '@/lib/order-complaints-server'

/** Customer anti-spam: minimum gap, burst limit and duplicate check. Each burst adds a strike; mutes grow 2 → 10 → 30 min. */
const CUSTOMER_MIN_GAP_MS = 1500
const CUSTOMER_BURST = { count: 5, windowMs: 30_000 }
const DUPLICATE_WINDOW_MS = 2 * 60_000
const MUTE_STEPS_MIN = [2, 10, 30]

const warsawTime = (value: string) => new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })
const canModerate = (side: ChatSide, order: ChatOrder) => side === 'bar' || (side === 'driver' && isOnRoute(order))

const noStore = { 'Cache-Control': 'private, no-store' }
type Params = { params: Promise<{ orderId: string }> }

async function driverName(order: ChatOrder) {
  if (!order.driver_id) return ''
  const { data } = await createAdminClient().from('profiles').select('full_name').eq('id', order.driver_id).maybeSingle()
  return (data?.full_name as string | undefined)?.trim().split(/\s+/)[0] ?? ''
}

function subtitleFor(side: ChatSide, order: ChatOrder, open: boolean, driver: string) {
  if (!open) return 'Rozmowa jest zamknięta.'
  const onRoute = isOnRoute(order)
  if (side === 'customer') return 'Czat z Yummy'
  if (side === 'driver') return 'Piszesz jako Kierowca – klient i bar widzą rozmowę.'
  return onRoute ? `W trasie${driver ? ` z kierowcą ${driver}` : ''} – kierowca też widzi rozmowę.` : 'Odpowiadasz jako Yummy.'
}

export async function GET(request: Request, { params }: Params) {
  const access = await loadChatAccess((await params).orderId, request)
  if ('response' in access) return access.response
  const { order, side, open, closesAt, closedByStaff, complaint, guest, blockRow } = access
  const admin = createAdminClient()
  const [{ data: rows }, { data: reads }, driver] = closedByStaff
    ? [{ data: [] }, { data: [] }, '']
    : await Promise.all([
        admin.from('order_messages').select('id, sender_side, sender_name, body, created_at, kind').eq('order_id', order.id).order('created_at', { ascending: true }).limit(300),
        admin.from('order_chat_reads').select('side, read_at').eq('order_id', order.id),
        driverName(order),
      ])
  const block = open ? activeChatBlock(blockRow) : null
  const otherReadAt = (reads ?? []).filter((read) => read.side !== side).map((read) => read.read_at as string).sort().at(-1) ?? null
  const messages: ChatMessage[] = (rows ?? []).map((row) => ({ id: row.id, side: row.sender_side as ChatSide, name: row.sender_name, body: row.body, at: row.created_at, kind: row.kind as ChatMessageKind }))
  const thread: ChatThread = {
    orderId: order.id,
    number: order.number,
    side,
    title: side === 'customer' ? `Zamówienie #${order.number}` : `#${order.number} · ${order.customer?.trim() || 'Klient'}`,
    subtitle: closedByStaff ? 'Rozmowa została zamknięta przez obsługę.' : subtitleFor(side, order, open, driver),
    open,
    canClose: side === 'bar' && !closedByStaff,
    canWrite: open && (side !== 'driver' || isOnRoute(order)) && !(side === 'customer' && block),
    canModerate: open && canModerate(side, order),
    block,
    closesAt: new Date(closesAt).toISOString(),
    otherReadAt,
    messages,
    guest,
    complaint: complaint ? (side === 'customer' ? toCustomerComplaint(complaint) : toStaffComplaint(complaint)) : null,
  }
  return NextResponse.json(thread, { headers: noStore })
}

/**
 * Marks the conversation as read for this side (shared by all bar devices).
 * Writes only when a message from another side is newer than our last read: every write broadcasts a read
 * receipt, and an unconditional write let two open threads re-mark each other in an endless loop.
 */
export async function PUT(request: Request, { params }: Params) {
  const access = await loadChatAccess((await params).orderId, request)
  if ('response' in access) return access.response
  const { order, side } = access
  const admin = createAdminClient()
  const [{ data: latest }, { data: read }] = await Promise.all([
    admin.from('order_messages').select('created_at').eq('order_id', order.id).neq('sender_side', side).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('order_chat_reads').select('read_at').eq('order_id', order.id).eq('side', side).maybeSingle(),
  ])
  const unread = latest && (!read || new Date(read.read_at as string).getTime() < new Date(latest.created_at as string).getTime())
  if (!unread) return NextResponse.json({ ok: true, changed: false }, { headers: noStore })
  await admin.from('order_chat_reads').upsert({ order_id: order.id, side, read_at: new Date().toISOString() }, { onConflict: 'order_id,side' })
  return NextResponse.json({ ok: true, changed: true }, { headers: noStore })
}

export async function POST(request: Request, { params }: Params) {
  const access = await loadChatAccess((await params).orderId, request)
  if ('response' in access) return access.response
  const { order, side, open, viewer } = access
  const senderId = viewer?.userId ?? null
  if (!open) return chatError('Rozmowa jest już zamknięta.', 409)
  if (side === 'driver' && !isOnRoute(order)) return chatError('Możesz pisać do klienta tylko w trakcie kursu.', 403)

  const payload = (await request.json().catch(() => null)) as { body?: unknown } | null
  const body = typeof payload?.body === 'string' ? payload.body.replace(/\r\n/g, '\n').trim() : ''
  if (!body) return chatError('Wpisz wiadomość.', 400)
  if (body.length > CHAT_MAX_LENGTH) return chatError(`Wiadomość może mieć najwyżej ${CHAT_MAX_LENGTH} znaków.`, 400)

  const admin = createAdminClient()
  if (side === 'customer') {
    const rejected = await customerSpamCheck(order.id, body, access.blockRow)
    if (rejected) return rejected
  } else {
    const { count } = await admin.from('order_messages').select('id', { count: 'exact', head: true })
      .eq('order_id', order.id).eq('sender_id', senderId).gte('created_at', new Date(Date.now() - 60_000).toISOString())
    if ((count ?? 0) >= 15) return chatError('Za dużo wiadomości naraz. Spróbuj za chwilę.', 429)
  }

  const name = side === 'bar' ? 'Yummy' : side === 'driver' ? 'Kierowca' : (order.customer?.trim() || viewer?.name || 'Klient')
  const { data: inserted, error } = await admin.from('order_messages')
    .insert({ order_id: order.id, sender_id: senderId, sender_side: side, sender_name: name.slice(0, 60), body })
    .select('id, sender_side, sender_name, body, created_at').single()
  if (error || !inserted) return chatError('Nie udało się wysłać wiadomości.', 503)

  await admin.from('order_chat_reads').upsert({ order_id: order.id, side, read_at: inserted.created_at }, { onConflict: 'order_id,side' })

  const preview = body.length > 140 ? `${body.slice(0, 139)}…` : body
  if (side === 'customer') {
    const title = `Wiadomość od klienta · #${order.number}`
    const pushes = [sendChatPush({ kind: 'bar', adminsOnly: order.is_test }, order.id, { title, body: `${name}: ${preview}` })]
    if (isOnRoute(order) && order.driver_id) pushes.push(sendChatPush({ kind: 'driver', userId: order.driver_id }, order.id, { title, body: preview }))
    await Promise.all(pushes)
  } else {
    await sendChatPush({ kind: 'customer', userId: order.customer_id ?? null, orderId: order.id }, order.id, {
      title: side === 'driver' ? `Kierowca · zamówienie #${order.number}` : `Yummy · zamówienie #${order.number}`,
      body: preview,
    })
  }

  const message: ChatMessage = { id: inserted.id, side, name: inserted.sender_name, body: inserted.body, at: inserted.created_at }
  return NextResponse.json(message, { status: 201, headers: noStore })
}

/** Returns an error response when the customer may not send this message right now. */
async function customerSpamCheck(orderId: string, body: string, blockRow: ChatBlockRow | null) {
  const admin = createAdminClient()
  const now = Date.now()
  // One customer per order, so the side is enough – it also covers guests, who have no user id.
  const { data: recent } = await admin.from('order_messages').select('body, created_at').eq('order_id', orderId).eq('sender_side', 'customer')
    .gte('created_at', new Date(now - DUPLICATE_WINDOW_MS).toISOString()).order('created_at', { ascending: false }).limit(20)
  const block = activeChatBlock(blockRow, now)
  if (block?.kind === 'blocked') return chatError('Obsługa zablokowała czat dla tego zamówienia. W razie potrzeby zadzwoń do lokalu.', 403)
  if (block?.kind === 'muted') return chatError(`Za dużo wiadomości. Możesz pisać ponownie o ${warsawTime(block.until)}.`, 429)

  const messages = recent ?? []
  const lastAt = messages[0] ? new Date(messages[0].created_at).getTime() : 0
  if (now - lastAt < CUSTOMER_MIN_GAP_MS) return chatError('Zwolnij trochę – poczekaj chwilę przed kolejną wiadomością.', 429)

  const normalized = body.toLocaleLowerCase('pl-PL').replace(/\s+/g, ' ')
  if (messages.some((message) => message.body.toLocaleLowerCase('pl-PL').replace(/\s+/g, ' ') === normalized)) {
    return chatError('Ta wiadomość została już wysłana. Odpiszemy najszybciej, jak się da.', 429)
  }

  const inBurst = messages.filter((message) => now - new Date(message.created_at).getTime() < CUSTOMER_BURST.windowMs).length
  if (inBurst < CUSTOMER_BURST.count) return null

  const strikes = (blockRow?.strikes ?? 0) + 1
  const minutes = MUTE_STEPS_MIN[Math.min(strikes, MUTE_STEPS_MIN.length) - 1]
  const until = new Date(now + minutes * 60_000).toISOString()
  await admin.from('order_chat_blocks').upsert({ order_id: orderId, muted_until: until, strikes, updated_at: new Date(now).toISOString() }, { onConflict: 'order_id' })
  return chatError(`Za dużo wiadomości naraz. Czat wstrzymany do ${warsawTime(until)}.`, 429)
}

/** Staff block (until the chat closes) or unblock the customer. Unblocking also lifts an anti-spam mute. */
export async function PATCH(request: Request, { params }: Params) {
  const access = await loadChatAccess((await params).orderId, request)
  if ('response' in access) return access.response
  const { order, side, open, viewer } = access
  if (!viewer || !canModerate(side, order)) return chatError('Brak uprawnień do blokowania w tej rozmowie.', 403)
  if (!open) return chatError('Rozmowa jest już zamknięta.', 409)

  const payload = (await request.json().catch(() => null)) as { action?: unknown } | null
  const action = payload?.action
  if (action !== 'block' && action !== 'unblock') return chatError('Nieznana akcja.', 400)

  const now = new Date().toISOString()
  const row: Record<string, string | null> = action === 'block'
    ? { order_id: order.id, blocked_at: now, blocked_by: viewer.userId, blocked_by_side: side, updated_at: now }
    : { order_id: order.id, blocked_at: null, blocked_by: null, blocked_by_side: null, muted_until: null, updated_at: now }
  const { error } = await createAdminClient().from('order_chat_blocks').upsert(row, { onConflict: 'order_id' })
  if (error) return chatError('Nie udało się zapisać blokady.', 503)
  return NextResponse.json({ ok: true, block: action === 'block' ? { kind: 'blocked', by: side } : null }, { headers: noStore })
}

/**
 * Bar closes the conversation for good: messages, read receipts and the problem report are deleted now.
 * One upsert on order_chat_blocks marks it closed and sends the single refresh signal to both sides.
 */
export async function DELETE(request: Request, { params }: Params) {
  const access = await loadChatAccess((await params).orderId, request)
  if ('response' in access) return access.response
  const { order, side, viewer, closedByStaff } = access
  if (!viewer || side !== 'bar') return chatError('Tylko obsługa baru może zamknąć rozmowę.', 403)
  if (closedByStaff) return NextResponse.json({ ok: true }, { headers: noStore })

  const admin = createAdminClient()
  const results = await Promise.all([
    admin.from('order_messages').delete().eq('order_id', order.id),
    admin.from('order_chat_reads').delete().eq('order_id', order.id),
    admin.from('order_complaints').delete().eq('order_id', order.id),
  ])
  if (results.some((result) => result.error)) return chatError('Nie udało się usunąć rozmowy.', 503)

  const now = new Date().toISOString()
  const { error } = await admin.from('order_chat_blocks').upsert(
    { order_id: order.id, closed_at: now, closed_by: viewer.userId, blocked_at: null, blocked_by: null, blocked_by_side: null, muted_until: null, strikes: 0, updated_at: now },
    { onConflict: 'order_id' },
  )
  if (error) return chatError('Nie udało się zamknąć rozmowy.', 503)
  return NextResponse.json({ ok: true }, { headers: noStore })
}
