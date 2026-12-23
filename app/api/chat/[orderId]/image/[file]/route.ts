import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { GUEST_TOKEN_HEADER } from '@/lib/guest-order-token'
import { chatError, loadChatAccess } from '@/lib/order-chat-server'
import { CHAT_ATTACHMENTS_BUCKET, attachmentPath, isValidChatImageName } from '@/lib/order-chat-attachments'

type Params = { params: Promise<{ orderId: string; file: string }> }

export async function GET(request: Request, { params }: Params) {
  const { orderId, file } = await params
  if (!isValidChatImageName(file)) return chatError('Nie znaleziono zdjęcia.', 404)

  // Browser <img> elements cannot attach custom headers, so guests pass their signed order token via ?t=...
  const queryToken = new URL(request.url).searchParams.get('t')
  const authReq = queryToken && !request.headers.get(GUEST_TOKEN_HEADER)
    ? new Request(request.url, { headers: { ...Object.fromEntries(request.headers), [GUEST_TOKEN_HEADER]: queryToken } })
    : request

  const access = await loadChatAccess(orderId, authReq)
  if ('response' in access) return access.response

  const { data, error } = await createAdminClient()
    .storage
    .from(CHAT_ATTACHMENTS_BUCKET)
    .download(attachmentPath(access.order.id, file))
  if (error || !data) return chatError('Nie znaleziono zdjęcia.', 404)

  const buffer = await data.arrayBuffer()
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
