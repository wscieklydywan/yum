import { randomInt } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { BAR_CHAT_ROLES, chatError, chatViewer } from '@/lib/order-chat-server'
import { GUEST_TOKEN_HEADER, verifyGuestOrderToken } from '@/lib/guest-order-token'
import { loadComplaint, toCustomerComplaint, toStaffComplaint } from '@/lib/order-complaints-server'
import { isUuid } from '@/lib/order-chat'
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
} from '@/lib/order-complaints'

const noStore = { 'Cache-Control': 'private, no-store' }
type Params = { params: Promise<{ orderId: string }> }

type ComplaintOrder = { id: string; number: number | string; status: string; customer: string | null; customer_id: string | null; handed_off_at: string | null; is_test: boolean }
const ORDER_FIELDS = 'id, number, status, customer, customer_id, handed_off_at, is_test'

/** Compensation codes stay valid for 30 days – long enough to come back for another order. */
const CODE_VALID_DAYS = 30
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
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
  const body = text(payload?.body, COMPLAINT_BODY_MAX)
  if (!category) return chatError('Wybierz, co było nie tak.', 400)
  if (body.length < 5) return chatError('Opisz krótko, co się stało.', 400)

  const contact = { name: text(payload?.name, 80), phone: text(payload?.phone, 20), email: text(payload?.email, 120).toLowerCase() }
  if (isGuest) {
    if (contact.name.length < 2) return chatError('Podaj imię.', 400)
    if (!PHONE_PATTERN.test(contact.phone)) return chatError('Podaj poprawny numer telefonu.', 400)
    if (!EMAIL_PATTERN.test(contact.email)) return chatError('Podaj poprawny adres e-mail.', 400)
  }

  const admin = createAdminClient()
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
    body: `${complaintCategoryLabel(category)}\n${body}`,
    kind: 'complaint',
  })
  await sendChatPush({ kind: 'bar', adminsOnly: order.is_test }, order.id, {
    title: `Zgłoszenie problemu · #${order.number}`,
    body: `${complaintCategoryLabel(category)}: ${body.slice(0, 120)}`,
  })

  return NextResponse.json({ complaint: toCustomerComplaint(row) }, { status: 201, headers: noStore })
}

function compensationCode() {
  return `YUM-${Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}`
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
  const detail: ComplaintDetail = {}
  const expiresAt = new Date(Date.now() + CODE_VALID_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const promoBase = { max_uses: 1, per_user_limit: 1, expires_at: expiresAt, active: true, coupon_hours: 48, members_only: false, points: 0, cost_value: 0 }

  if (resolution === 'free_item') {
    const productId = text(payload?.productId, 80)
    const { data: product } = await admin.from('menu_products').select('id, name').eq('id', productId).maybeSingle()
    if (!product) return chatError('Wybierz produkt z menu.', 400)
    detail.productName = product.name as string
  }
  if (resolution === 'discount') {
    const discountType = payload?.discountType === 'percent' ? 'percent' : 'amount'
    const discountValue = Math.round(Number(payload?.discountValue) * 100) / 100
    const max = discountType === 'percent' ? 50 : 200
    if (!Number.isFinite(discountValue) || discountValue <= 0 || discountValue > max) {
      return chatError(discountType === 'percent' ? 'Rabat procentowy: od 1 do 50%.' : 'Rabat kwotowy: od 1 do 200 zł.', 400)
    }
    detail.discountType = discountType
    detail.discountValue = discountValue
  }
  if (resolution === 'points') {
    if (!order.customer_id) return chatError('Stars można dodać tylko członkom Yummy Club.', 400)
    const points = Math.round(Number(payload?.points))
    if (!Number.isInteger(points) || points < 1 || points > 1000) return chatError('Liczba Stars: od 1 do 1000.', 400)
    const { error } = await admin.rpc('staff_add_points', { target: order.customer_id, amount: points, actor: viewer.userId, note: `Rekompensata · zamówienie #${order.number}` })
    if (error) return chatError('Nie udało się dodać Stars.', 503)
    detail.points = points
  }

  if (resolution === 'free_item' || resolution === 'discount') {
    let created = false
    for (let attempt = 0; attempt < 4 && !created; attempt += 1) {
      const code = compensationCode()
      const { error } = await admin.from('promo_codes').insert({
        ...promoBase,
        code,
        description: `Rekompensata · zamówienie #${order.number}`,
        reward_type: resolution === 'free_item' ? 'free_item' : detail.discountType === 'percent' ? 'discount_percent' : 'discount_amount',
        product_id: resolution === 'free_item' ? text(payload?.productId, 80) : null,
        product_name: detail.productName ?? '',
        discount_value: detail.discountValue ?? 0,
      })
      if (!error) { created = true; detail.code = code; detail.codeExpiresAt = expiresAt }
      else if (error.code !== '23505') return chatError('Nie udało się utworzyć kodu.', 503)
    }
    if (!created) return chatError('Nie udało się utworzyć kodu. Spróbuj ponownie.', 503)
  }

  const now = new Date().toISOString()
  const { data: updated, error: updateError } = await admin.from('order_complaints')
    .update({ status: resolution === 'reject' ? 'rejected' : 'resolved', resolution, resolution_detail: detail, resolved_by: viewer.userId, resolved_at: now })
    .eq('order_id', order.id).eq('status', 'open')
    .select('order_id, customer_id, contact_name, contact_phone, contact_email, category, body, status, resolution, resolution_detail, created_at, expires_at').maybeSingle()
  if (updateError || !updated) return chatError('Zgłoszenie zostało już rozpatrzone na innym urządzeniu.', 409)

  const summary = describeCompensation(resolution, detail)
  const codeLine = detail.code ? `\nKod: ${detail.code} (ważny do ${new Date(expiresAt).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' })}, wpisz go w koszyku)` : ''
  const body = [summary, message].filter(Boolean).join('\n') + codeLine
  await admin.from('order_messages').insert({ order_id: order.id, sender_id: viewer.userId, sender_side: 'bar', sender_name: 'Yummy', body: body.slice(0, 1000), kind: 'resolution' })
  await sendChatPush({ kind: 'customer', userId: order.customer_id ?? null, orderId: order.id }, order.id, { title: `Yummy · zgłoszenie #${order.number}`, body: summary ?? 'Odpowiedzieliśmy na Twoje zgłoszenie.' })

  return NextResponse.json({ complaint: toStaffComplaint(updated) }, { headers: noStore })
}
