import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { CHAT_IMAGE_MAX_BYTES, CHAT_MAX_IMAGES_PER_ORDER } from '@/lib/order-chat'
import { chatError, isOnRoute, loadChatAccess } from '@/lib/order-chat-server'
import { CHAT_ATTACHMENTS_BUCKET, attachmentPath, ensureChatAttachmentsBucket, purgeExpiredChatAttachments } from '@/lib/order-chat-attachments'

const noStore = { 'Cache-Control': 'private, no-store' }
type Params = { params: Promise<{ orderId: string }> }

export async function POST(request: Request, { params }: Params) {
  const access = await loadChatAccess((await params).orderId, request)
  if ('response' in access) return access.response
  const { order, side, open, blockRow } = access
  if (!open) return chatError('Rozmowa jest już zamknięta.', 409)
  if (side === 'driver' && !isOnRoute(order)) return chatError('Możesz wysłać zdjęcie tylko w trakcie kursu.', 403)
  if (side === 'customer' && blockRow?.blocked_at) return chatError('Czat dla tego zamówienia został zablokowany.', 403)

  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof Blob) || file.type !== 'image/webp' || file.size === 0 || file.size > CHAT_IMAGE_MAX_BYTES) {
    return chatError('Nieprawidłowy plik zdjęcia (dozwolony WebP do 512 KB).', 400)
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const isWebp = String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  if (!isWebp) return chatError('Plik nie jest poprawnym obrazem WebP.', 400)

  const admin = createAdminClient()
  await ensureChatAttachmentsBucket(admin)
  void purgeExpiredChatAttachments().catch(() => {})

  if (side === 'customer') {
    const { data: existing } = await admin.storage.from(CHAT_ATTACHMENTS_BUCKET).list(order.id, { limit: CHAT_MAX_IMAGES_PER_ORDER + 5 })
    const count = (existing ?? []).filter((entry) => entry.id !== null).length
    if (count >= CHAT_MAX_IMAGES_PER_ORDER) {
      return chatError(`Możesz wysłać maksymalnie ${CHAT_MAX_IMAGES_PER_ORDER} zdjęć w jednym zamówieniu.`, 429)
    }
  }

  const fileName = `${crypto.randomUUID()}.webp`
  const { error } = await admin.storage
    .from(CHAT_ATTACHMENTS_BUCKET)
    .upload(attachmentPath(order.id, fileName), bytes, { contentType: 'image/webp', cacheControl: '3600' })
  if (error) return chatError('Nie udało się wysłać zdjęcia.', 503)

  return NextResponse.json({ file: fileName }, { status: 201, headers: noStore })
}
