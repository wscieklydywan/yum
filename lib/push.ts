import webpush from 'web-push'
import { formatOrderNumber } from '@/lib/order-number'
import { createAdminClient } from '@/lib/supabase/server'

export type PushStation = 'kitchen' | 'cashier' | 'driver'

type VapidKeys = { publicKey: string; privateKey: string }

let cachedKeys: VapidKeys | null = null

/** The key pair lives in the database (service-role only) so push works without extra env setup. */
export async function getVapidKeys(): Promise<VapidKeys> {
  if (cachedKeys) return cachedKeys
  const admin = createAdminClient()
  const { data } = await admin.from('push_vapid_keys').select('public_key, private_key').eq('id', 1).maybeSingle()
  if (data) return (cachedKeys = { publicKey: data.public_key, privateKey: data.private_key })

  const generated = webpush.generateVAPIDKeys()
  await admin.from('push_vapid_keys').upsert({ id: 1, public_key: generated.publicKey, private_key: generated.privateKey }, { onConflict: 'id', ignoreDuplicates: true })
  const { data: stored } = await admin.from('push_vapid_keys').select('public_key, private_key').eq('id', 1).single()
  return (cachedKeys = { publicKey: stored!.public_key, privateKey: stored!.private_key })
}

type PushPayload = { title: string; body: string; tag: string }
type Subscription = { endpoint: string; p256dh: string; auth: string }
type DeliverResult = { delivered: number; expired: string[]; failed: number }

/** Sends one encrypted payload to every subscription; returns delivery counts and gone endpoints (404/410). */
async function deliver(subscriptions: Subscription[], payload: Record<string, unknown> & { tag: string }, ttl: number): Promise<DeliverResult> {
  const keys = await getVapidKeys()
  const body = JSON.stringify(payload)
  const options = {
    vapidDetails: { subject: 'mailto:kontakt@yummy.pl', publicKey: keys.publicKey, privateKey: keys.privateKey },
    TTL: ttl,
    urgency: 'high' as const,
    topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32),
  }
  const expired: string[] = []
  let delivered = 0
  let failed = 0
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, body, options)
      delivered += 1
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) expired.push(subscription.endpoint)
      else failed += 1
    }
  }))
  return { delivered, expired, failed }
}

/** Sends a "new order" push to every device registered for the station; dead subscriptions are removed. */
export async function sendStationPush(station: PushStation, payload: PushPayload) {
  try {
    const admin = createAdminClient()
    const { data: subscriptions } = await admin.from('push_subscriptions').select('endpoint, p256dh, auth').eq('station', station)
    if (!subscriptions?.length) return
    const { expired } = await deliver(subscriptions, { ...payload, url: '/warsztat' }, 15 * 60)
    if (expired.length) await admin.from('push_subscriptions').delete().in('endpoint', expired)
  } catch (error) {
    console.error('Push send failed', error)
  }
}

export type ChatPushTarget =
  | { kind: 'bar'; adminsOnly?: boolean }
  | { kind: 'driver'; userId: string }
  | { kind: 'customer'; userId: string | null; orderId: string }

/**
 * New chat message. The service worker shows it only when no visible window has this chat open
 * (the open chat keeps `?czat=<orderId>` in the page URL).
 */
export async function sendChatPush(target: ChatPushTarget, orderId: string, payload: { title: string; body: string }) {
  try {
    const admin = createAdminClient()
    let adminIds: string[] | null = null
    if (target.kind === 'bar' && target.adminsOnly) {
      const { data: admins } = await admin.from('profiles').select('id').eq('role', 'admin')
      adminIds = (admins ?? []).map((profile) => profile.id as string)
      if (!adminIds.length) return
    }
    const barQuery = admin.from('push_subscriptions').select('endpoint, p256dh, auth').eq('station', 'cashier')
    const query = target.kind === 'customer'
      ? target.userId
        ? admin.from('public_push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', target.userId)
        : admin.from('public_push_subscriptions').select('endpoint, p256dh, auth').eq('order_id', target.orderId)
      : target.kind === 'driver'
        ? admin.from('push_subscriptions').select('endpoint, p256dh, auth').eq('station', 'driver').eq('user_id', target.userId)
        : adminIds ? barQuery.in('user_id', adminIds) : barQuery
    const { data: subscriptions } = await query
    if (!subscriptions?.length) return
    const url = target.kind === 'customer' ? (target.userId ? `/yummy-club?czat=${orderId}` : `/?czat=${orderId}`) : target.kind === 'driver' ? `/kierowca?czat=${orderId}` : `/warsztat?czat=${orderId}`
    const { expired } = await deliver(subscriptions, { ...payload, audience: 'chat', chat: orderId, tag: `chat-${orderId}`, url }, 60 * 60)
    if (expired.length) {
      const table = target.kind === 'customer' ? 'public_push_subscriptions' : 'push_subscriptions'
      await admin.from(table).delete().in('endpoint', expired)
    }
  } catch (error) {
    console.error('Chat push failed', error)
  }
}

export type CustomerPushAudience = 'all' | 'club' | 'test'

export type CustomerPushTarget =
  | { audience: 'all' }
  | { audience: 'club' }
  | { audience: 'test'; userId: string }

export type CustomerPushDeliveryReport = {
  targeted: number
  delivered: number
  expired: number
  failed: number
}

/** Sends a public Yummy Club / marketing Web Push to customers and removes gone (404/410) subscriptions. */
export async function sendCustomerCampaignPush(params: {
  title: string
  body: string
  url: string
  tag: string
  target: CustomerPushTarget
  campaignId?: string
}): Promise<CustomerPushDeliveryReport> {
  const admin = createAdminClient()
  let query = admin.from('public_push_subscriptions').select('endpoint, p256dh, auth')
  if (params.target.audience === 'club') query = query.not('user_id', 'is', null)
  else if (params.target.audience === 'test') query = query.eq('user_id', params.target.userId)

  const { data: subscriptions, error } = await query
  if (error) throw new Error(error.message)
  if (!subscriptions?.length) return { targeted: 0, delivered: 0, expired: 0, failed: 0 }

  const ttl = params.target.audience === 'test' ? 5 * 60 : 24 * 60 * 60
  const result = await deliver(
    subscriptions,
    {
      audience: 'public',
      title: params.title,
      body: params.body,
      url: params.url,
      tag: params.tag,
      ...(params.campaignId ? { campaignId: params.campaignId } : {}),
    },
    ttl,
  )

  if (result.expired.length) {
    await admin.from('public_push_subscriptions').delete().in('endpoint', result.expired)
  }

  return {
    targeted: subscriptions.length,
    delivered: result.delivered,
    expired: result.expired.length,
    failed: result.failed,
  }
}

/** Sends a direct order status push to the customer (Club member or guest device linked to this order). */
export async function sendCustomerOrderPush(target: { userId: string | null; orderId: string }, payload: PushPayload) {
  try {
    const admin = createAdminClient()
    const query = target.userId
      ? admin.from('public_push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', target.userId)
      : admin.from('public_push_subscriptions').select('endpoint, p256dh, auth').eq('order_id', target.orderId)
    const { data: subscriptions } = await query
    if (!subscriptions?.length) return
    const url = target.userId ? '/yummy-club#sledzenie' : '/#sledzenie'
    const { expired } = await deliver(subscriptions, { ...payload, audience: 'public', url }, 30 * 60)
    if (expired.length) await admin.from('public_push_subscriptions').delete().in('endpoint', expired)
  } catch (error) {
    console.error('Customer order push failed', error)
  }
}

export const newOrderPush = (number: number | string, description: string): PushPayload => ({
  title: `Nowe zamówienie ${formatOrderNumber(number)}`,
  body: description,
  tag: `new-#${number}`,
})

export const kitchenOrderPush = (number: number | string, description: string): PushPayload => ({
  title: `Do zrobienia: ${formatOrderNumber(number)}`,
  body: description,
  tag: `kitchen-#${number}`,
})

export const orderOnRoutePush = (number: number | string, orderId: string): PushPayload => ({
  title: `Zamówienie ${formatOrderNumber(number)} jedzie!`,
  body: 'Twoje zamówienie jest w drodze do Ciebie.',
  tag: `delivery-${orderId}`,
})
