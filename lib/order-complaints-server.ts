import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import type { ComplaintCategory, ComplaintDetail, ComplaintResolution, ComplaintStatus, CustomerComplaint, StaffComplaint } from '@/lib/order-complaints'

export type ComplaintRow = {
  order_id: string
  customer_id: string | null
  contact_name: string
  contact_phone: string
  contact_email: string
  category: ComplaintCategory
  body: string
  status: ComplaintStatus
  resolution: ComplaintResolution | null
  resolution_detail: ComplaintDetail | null
  created_at: string
  expires_at: string
}

export const COMPLAINT_FIELDS = 'order_id, customer_id, contact_name, contact_phone, contact_email, category, body, status, resolution, resolution_detail, created_at, expires_at'

/** Marks any overdue open complaints (past 48h SLA) as resolved automatically so none hang unresolved. */
export async function autoResolveExpiredComplaints(orderIds?: string[]) {
  if (orderIds && orderIds.length === 0) return
  const nowIso = new Date().toISOString()
  let query = createAdminClient()
    .from('order_complaints')
    .update({ status: 'resolved', resolution: 'reply', resolution_detail: { autoClosed: true }, resolved_at: nowIso })
    .eq('status', 'open')
    .lte('expires_at', nowIso)
  if (orderIds) query = query.in('order_id', orderIds)
  await query
}

/** Only reports that are still valid - an expired one auto-closes at 48 h and is cleaned up nightly. */
export async function loadComplaint(orderId: string) {
  await autoResolveExpiredComplaints([orderId])
  const { data } = await createAdminClient().from('order_complaints').select(COMPLAINT_FIELDS)
    .eq('order_id', orderId).gt('expires_at', new Date().toISOString()).maybeSingle<ComplaintRow>()
  return data ?? null
}

export async function loadComplaints(orderIds: string[]) {
  if (!orderIds.length) return new Map<string, ComplaintRow>()
  await autoResolveExpiredComplaints(orderIds)
  const { data } = await createAdminClient().from('order_complaints').select(COMPLAINT_FIELDS)
    .in('order_id', orderIds).gt('expires_at', new Date().toISOString())
  return new Map((data as ComplaintRow[] | null ?? []).map((row) => [row.order_id, row]))
}

export function toCustomerComplaint(row: ComplaintRow): CustomerComplaint {
  const overdue = row.status === 'open' && new Date(row.expires_at).getTime() <= Date.now()
  return {
    category: row.category,
    status: overdue ? 'resolved' : row.status,
    resolution: overdue ? 'reply' : row.resolution,
    detail: overdue ? { ...(row.resolution_detail ?? {}), autoClosed: true } : (row.resolution_detail ?? {}),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }
}

export function toStaffComplaint(row: ComplaintRow): StaffComplaint {
  return {
    ...toCustomerComplaint(row),
    body: row.body,
    member: Boolean(row.customer_id),
    contact: row.customer_id ? null : { name: row.contact_name, phone: row.contact_phone, email: row.contact_email },
  }
}
