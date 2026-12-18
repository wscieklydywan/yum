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

/** Only reports that are still valid – an expired one is as good as gone (the nightly job deletes it). */
export async function loadComplaint(orderId: string) {
  const { data } = await createAdminClient().from('order_complaints').select(COMPLAINT_FIELDS)
    .eq('order_id', orderId).gt('expires_at', new Date().toISOString()).maybeSingle<ComplaintRow>()
  return data ?? null
}

export async function loadComplaints(orderIds: string[]) {
  if (!orderIds.length) return new Map<string, ComplaintRow>()
  const { data } = await createAdminClient().from('order_complaints').select(COMPLAINT_FIELDS)
    .in('order_id', orderIds).gt('expires_at', new Date().toISOString())
  return new Map((data as ComplaintRow[] | null ?? []).map((row) => [row.order_id, row]))
}

export function toCustomerComplaint(row: ComplaintRow): CustomerComplaint {
  return {
    category: row.category,
    status: row.status,
    resolution: row.resolution,
    detail: row.resolution_detail ?? {},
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
