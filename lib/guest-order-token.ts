import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { isUuid } from '@/lib/order-chat'

/** Header a guest browser sends to prove it placed the order (it has no account). */
export const GUEST_TOKEN_HEADER = 'x-order-token'

function signingKey() {
  const secret = process.env.YUMMY_SUPABASE_SECRET_KEY
  if (!secret) throw new Error('Missing YUMMY_SUPABASE_SECRET_KEY')
  return createHmac('sha256', secret).update('yummy:guest-order-token:v1').digest()
}

const sign = (orderId: string) => createHmac('sha256', signingKey()).update(orderId).digest('base64url')

/** `<orderId>.<signature>` – stateless, so tracking needs no extra table or session. */
export function createGuestOrderToken(orderId: string) {
  return `${orderId}.${sign(orderId)}`
}

/** The order id when the token is genuine, otherwise null. */
export function verifyGuestOrderToken(token: string | null | undefined) {
  if (typeof token !== 'string' || token.length > 200) return null
  const [orderId, signature] = token.split('.')
  if (!orderId || !signature || !isUuid(orderId)) return null
  const expected = Buffer.from(sign(orderId))
  const received = Buffer.from(signature)
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null
  return orderId
}
