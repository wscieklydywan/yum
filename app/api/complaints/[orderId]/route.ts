import { NextResponse } from 'next/server'
import { formatOrderNumber } from '@/lib/order-number'
import { createAdminClient } from '@/lib/supabase/server'
import { BAR_CHAT_ROLES, chatError, chatViewer } from '@/lib/order-chat-server'
import { GUEST_TOKEN_HEADER, verifyGuestOrderToken } from '@/lib/guest-order-token'
import { loadComplaint, toCustomerComplaint, toStaffComplaint } from '@/lib/order-complaints-server'
import { createOrderPerk, formatPerkMessageBody } from '@/lib/order-perks-server'
import { CHAT_MAX_IMAGES_PER_ORDER, CHAT_TEXT_MAX, encodeChatImages, isUuid } from '@/lib/order-chat'
import { attachmentExists, isValidChatImageName } from '@/lib/order-chat-attachments'
import { sendChatPush } from '@/lib/push'
import {
  COMPLAINT_BODY_MAX,
  COMPLAINT_CATEGORIES,
  canReportProblem,
  complaintCategoryLabel,
  describeCompensation,
  type ComplaintCategory,
  type ComplaintDetail,
  type ComplaintResolution,
  type PerkKind,
} from '@/lib/order-complaints'

const noStore = { 'Cache-Control': 'private, no-store' }
type Params = { params: Promise<{ orderId: string }> }

type ComplaintOrder = { id: string; number: number | string; status: string; customer: string | null; customer_id: string | null; handed_off_at: string | null; is_test: boolean }
const ORDER_FIELDS = 'id, number, status, customer, customer_id, handed_off_at, is_test'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PHONE_PATTERN = /^\+?[0-9 ()-]{9,20}$/

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, max) : '')

async function loadOrder(orderId: string) {
  const { data } = await createAdminClient().from('orders').select(ORDER_FIELDS).eq('id', orderId).maybeSingle<ComplaintOrder>()
  return data ?? null
}

async function staffViewer() {
  const viewer = await chatViewer()
  return viewer && (BAR_CHAT_ROLES as readonly string[]).includes(viewer.role) ? viewer : null
}

/** Bar: products to offer as a free item. */
export async function GET(_request: Request, { params }: Params) {
  const orderId = (await params).orderId
  if (!isUuid(orderId)) return chatError('Nie znaleziono zgłoszenia.', 404)
  if (!(await staffViewer())) return chatError('Brak uprawnień.', 403)
  const { data } = await createAdminClient().from('menu_products').select('id, name, price').eq('available', true).order('name').limit(300)
  const products = (data ?? []).map((row) => ({ id: row.id as string, name: row.name as string, price: Number(row.price ?? 0) }))
  return NextResponse.json({ products }, { headers: noStore })
}

/** Customer (Yummy Club session) or guest (signed order token) reports a problem with a received order. */
export async function POST(request: Request, { params }: Params) {
  const orderId = (await params).orderId
  if (!isUuid(orderId)) return chatError('Nie znaleziono zamówienia.', 404)

  const isGuest = verifyGuestOrderToken(request.headers.get(GUEST_TOKEN_HEADER)) === orderId
  const viewer = isGuest ? null : await chatViewer()
  if (!isGuest && !viewer) return chatError('Zaloguj się ponownie.', 401)

  const order = await loadOrder(orderId)
  if (!order) return chatError('Nie znaleziono zamówienia.', 404)
  if (isGuest ? order.customer_id !== null : order.customer_id !== viewer!.userId) return chatError('Nie znaleziono zamówienia.', 404)
  if (!canReportProblem(order)) return chatError('Zgłoszenie można wysłać tylko w ciągu 3 godzin od odebrania zamówienia.', 409)
  const [existing, { data: closedRow }] = await Promise.all([
    loadComplaint(order.id),
    createAdminClient().from('order_chat_blocks').select('closed_at').eq('order_id', order.id).not('closed_at', 'is', null).maybeSingle(),
  ])
  if (closedRow) return chatError('Obsługa zamknęła już rozmowę o tym zamówieniu.', 409)
  if (existing) return chatError('To zamówienie ma już zgłoszenie. Napisz w czacie, jeśli chcesz coś dodać.', 409)

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const category = COMPLAINT_CATEGORIES.some((item) => item.value === payload?.category) ? (payload!.category as ComplaintCategory) : null
  const body = text(payload?.body, CHAT_TEXT_MAX)
  const rawImages = Array.isArray(payload?.images) ? payload.images : payload?.image ? [payload.image] : []
  const images: string[] = []
  for (const candidate of rawImages) {
    if (!isValidChatImageName(candidate)) return chatError('Nieprawidłowy załącznik zdjęcia.', 400)
    if (!images.includes(candidate)) images.push(candidate)
  }
  if (images.length > CHAT_MAX_IMAGES_PER_ORDER) return chatError(`Możesz dodać maksymalnie ${CHAT_MAX_IMAGES_PER_ORDER} zdjęć.`, 400)
  if (!category) return chatError('Wybierz, co było nie tak.', 400)
  if (body.length < 5) return chatError('Opisz krótko, co się stało.', 400)

  const contact = { name: text(payload?.name, 80), phone: text(payload?.phone, 20), email: text(payload?.email, 120).toLowerCase() }
  if (isGuest) {
    if (contact.name.length < 2) return chatError('Podaj imię.', 400)
    if (!PHONE_PATTERN.test(contact.phone)) return chatError('Podaj poprawny numer telefonu.', 400)
    if (!EMAIL_PATTERN.test(contact.email)) return chatError('Podaj poprawny adres e-mail.', 400)
  }

  const admin = createAdminClient()
  if (images.length) {
    const checks = await Promise.all(images.map((file) => attachmentExists(order.id, file, admin)))
    if (checks.some((ok) => !ok)) return chatError('Nie znaleziono wysłanego zdjęcia. Spróbuj dodać je ponownie.', 400)
  }
  const { data: row, error } = await admin.from('order_complaints').insert({
    order_id: order.id,
    customer_id: order.customer_id,
    contact_name: isGuest ? contact.name : '',
    contact_phone: isGuest ? contact.phone : '',
    contact_email: isGuest ? contact.email : '',
    category,
    body,
  }).select('order_id, customer_id, contact_name, contact_phone, contact_email, category, body, status, resolution, resolution_detail, created_at, expires_at').single()
  if (error?.code === '23505') return chatError('To zamówienie ma już zgłoszenie.', 409)
  if (error || !row) return chatError('Nie udało się wysłać zgłoszenia. Spróbuj ponownie.', 503)

  const name = (isGuest ? contact.name : order.customer?.trim() || viewer?.name || 'Klient').slice(0, 60)
  await admin.from('order_messages').insert({
    order_id: order.id,
    sender_id: viewer?.userId ?? null,
    sender_side: 'customer',
    sender_name: name,
    body: encodeChatImages(`${complaintCategoryLabel(category)}\n${body}`, images),
    kind: 'complaint',
  })
  await sendChatPush({ kind: 'bar', adminsOnly: order.is_test }, order.id, {
    title: `Zgłoszenie problemu · ${formatOrderNumber(order.number)}`,
    body: `${complaintCategoryLabel(category)}: ${body.slice(0, 120)}`,
  })

  return NextResponse.json({ complaint: toCustomerComplaint(row) }, { status: 201, headers: noStore })
}

/** Bar resolves the report: free item, discount code, Stars, a plain reply or a rejection. */
export async function PATCH(request: Request, { params }: Params) {
  const orderId = (await params).orderId
  if (!isUuid(orderId)) return chatError('Nie znaleziono zgłoszenia.', 404)
  const viewer = await staffViewer()
  if (!viewer) return chatError('Brak uprawnień.', 403)

  const [order, complaint] = await Promise.all([loadOrder(orderId), loadComplaint(orderId)])
  if (!order || !complaint) return chatError('Zgłoszenie wygasło albo nie istnieje.', 404)
  if (complaint.status !== 'open') return chatError('To zgłoszenie jest już rozpatrzone.', 409)

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const resolution = payload?.resolution as ComplaintResolution
  if (!['free_item', 'discount', 'points', 'reply', 'reject'].includes(resolution)) return chatError('Wybierz formę rozwiązania.', 400)
  const message = text(payload?.message, 600)
  if ((resolution === 'reply' || resolution === 'reject') && message.length < 2) return chatError('Napisz odpowiedź dla klienta.', 400)

  const admin = createAdminClient()
  let detail: ComplaintDetail = {}
  let summary: string | null = null
  let codeExpiresAt = ''

  if (resolution === 'free_item' || resolution === 'discount' || resolution === 'points') {
    const perk = await createOrderPerk({
      admin,
      order,
      actorId: viewer.userId,
      resolution: resolution as PerkKind,
      productId: text(payload?.productId, 80),
      discountType: payload?.discountType === 'percent' ? 'percent' : 'amount',
      discountValue: Number(payload?.discountValue),
      points: Number(payload?.points),
      reasonLabel: 'Rekompensata',
    })
    if ('error' in perk) return chatError(perk.error, perk.status)
    detail = perk.detail
    summary = perk.summary
    codeExpiresAt = perk.codeExpiresAt
  } else {
    summary = describeCompensation(resolution, detail)
  }

  const now = new Date().toISOString()
  const { data: updated, error: updateError } = await admin.from('order_complaints')
    .update({ status: resolution === 'reject' ? 'rejected' : 'resolved', resolution, resolution_detail: detail, resolved_by: viewer.userId, resolved_at: now })
    .eq('order_id', order.id).eq('status', 'open')
    .select('order_id, customer_id, contact_name, contact_phone, contact_email, category, body, status, resolution, resolution_detail, created_at, expires_at').maybeSingle()
  if (updateError || !updated) return chatError('Zgłoszenie zostało już rozpatrzone na innym urządzeniu.', 409)

  const body = formatPerkMessageBody(summary, message, detail.code, codeExpiresAt)
  await admin.from('order_messages').insert({ order_id: order.id, sender_id: viewer.userId, sender_side: 'bar', sender_name: 'Yummy', body, kind: 'resolution' })
  await sendChatPush({ kind: 'customer', userId: order.customer_id ?? null, orderId: order.id }, order.id, { title: `Yummy · zgłoszenie ${formatOrderNumber(order.number)}`, body: summary ?? 'Odpowiedzieliśmy na Twoje zgłoszenie.' })

  return NextResponse.json({ complaint: toStaffComplaint(updated) }, { headers: noStore })
}
