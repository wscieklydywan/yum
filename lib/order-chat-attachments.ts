import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { CHAT_IMAGE_FILE_PATTERN, CHAT_IMAGE_MAX_BYTES, chatClosesAt, isUuid, lastMessageTimes } from '@/lib/order-chat'

export const CHAT_ATTACHMENTS_BUCKET = 'chat-attachments'
const PURGE_THROTTLE_MS = 6 * 60 * 60 * 1000

let bucketReady = false
let lastPurgeAt = 0

export const attachmentPath = (orderId: string, file: string) => `${orderId}/${file}`

export function isValidChatImageName(value: unknown): value is string {
  return typeof value === 'string' && CHAT_IMAGE_FILE_PATTERN.test(value)
}

/** Creates the private WebP-only bucket on first use so deployments need no manual Storage setup. */
export async function ensureChatAttachmentsBucket(admin = createAdminClient()) {
  if (bucketReady) return
  const { data } = await admin.storage.getBucket(CHAT_ATTACHMENTS_BUCKET)
  if (!data) {
    await admin.storage.createBucket(CHAT_ATTACHMENTS_BUCKET, {
      public: false,
      fileSizeLimit: CHAT_IMAGE_MAX_BYTES,
      allowedMimeTypes: ['image/webp'],
    })
  }
  bucketReady = true
}

/** Verifies an uploaded attachment actually exists inside this order's private folder. */
export async function attachmentExists(orderId: string, file: string, admin = createAdminClient()) {
  if (!isValidChatImageName(file)) return false
  await ensureChatAttachmentsBucket(admin)
  const { data } = await admin.storage.from(CHAT_ATTACHMENTS_BUCKET).list(orderId, { search: file, limit: 10 })
  return Boolean(data?.some((item) => item.name === file))
}

/** Deletes all photos uploaded for an order's chat (called immediately when Bar closes a conversation). */
export async function deleteOrderChatAttachments(orderId: string, admin = createAdminClient()) {
  if (!isUuid(orderId)) return
  const { data } = await admin.storage.from(CHAT_ATTACHMENTS_BUCKET).list(orderId, { limit: 100 })
  const files = (data ?? []).filter((entry) => entry.id !== null && entry.name).map((entry) => attachmentPath(orderId, entry.name))
  if (files.length) await admin.storage.from(CHAT_ATTACHMENTS_BUCKET).remove(files)
}

/** Removes attachments belonging to expired, manually closed, or purged chats (throttled every 6 h). */
export async function purgeExpiredChatAttachments() {
  const now = Date.now()
  if (now - lastPurgeAt < PURGE_THROTTLE_MS) return
  lastPurgeAt = now

  const admin = createAdminClient()
  const { data: bucket } = await admin.storage.getBucket(CHAT_ATTACHMENTS_BUCKET)
  if (!bucket) return

  const orderIds: string[] = []
  for (let offset = 0; offset < 1000; offset += 100) {
    const { data: folders } = await admin.storage.from(CHAT_ATTACHMENTS_BUCKET).list('', { limit: 100, offset })
    if (!folders?.length) break
    for (const entry of folders) if (isUuid(entry.name)) orderIds.push(entry.name)
    if (folders.length < 100) break
  }
  if (!orderIds.length) return

  const [{ data: orders }, { data: complaints }, { data: closed }, { data: messageTimes }] = await Promise.all([
    admin.from('orders').select('id, status, created_at, handed_off_at, cancelled_at').in('id', orderIds),
    admin.from('order_complaints').select('order_id, expires_at').in('order_id', orderIds),
    admin.from('order_chat_blocks').select('order_id').in('order_id', orderIds).not('closed_at', 'is', null),
    admin.from('order_messages').select('order_id, created_at').in('order_id', orderIds),
  ])

  const orderMap = new Map((orders ?? []).map((row) => [row.id as string, row]))
  const complaintMap = new Map((complaints ?? []).map((row) => [row.order_id as string, row.expires_at as string]))
  const closedSet = new Set((closed ?? []).map((row) => row.order_id as string))
  const lastMsgMap = lastMessageTimes(messageTimes as { order_id: string; created_at: string }[] | null)

  for (const orderId of orderIds) {
    const order = orderMap.get(orderId)
    const expired = !order
      || closedSet.has(orderId)
      || now >= chatClosesAt(order, complaintMap.get(orderId), lastMsgMap.get(orderId))
    if (expired) await deleteOrderChatAttachments(orderId, admin)
  }
}
