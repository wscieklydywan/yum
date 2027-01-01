import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { decryptKsefSecret } from '@/lib/ksef-crypto'
import type {
  KsefEnvironment,
  KsefInvoiceStatus,
  KsefInvoiceSummary,
  KsefLineCalculated,
  KsefPaymentMethod,
  KsefSettingsPublic,
} from '@/lib/ksef-types'

export type KsefSettingsRow = {
  id: number
  enabled: boolean
  environment: KsefEnvironment
  seller_nip: string
  seller_name: string
  seller_address_line1: string
  seller_address_line2: string
  seller_country: string
  seller_email: string
  seller_phone: string
  seller_bank_account: string
  invoice_prefix: string
  invoice_city: string
  ksef_token_encrypted: string | null
  token_hint: string | null
  token_expires_at: string | null
  last_test_at: string | null
  last_test_ok: boolean | null
  last_test_message: string | null
}

export type KsefInvoiceRow = {
  id: string
  order_id: string | null
  order_number: number | null
  invoice_number: string
  invoice_kind?: 'VAT' | 'KOR' | null
  original_invoice_id?: string | null
  original_ksef_number?: string | null
  original_invoice_number?: string | null
  original_issue_date?: string | null
  correction_reason?: string | null
  issue_date: string
  sale_date: string
  environment: KsefEnvironment
  seller_nip: string
  seller_name: string
  seller_address_line1: string
  seller_address_line2: string
  buyer_nip: string
  buyer_name: string
  buyer_address_line1: string
  buyer_address_line2: string
  buyer_email: string
  currency: string
  net_total: number | string
  vat_total: number | string
  gross_total: number | string
  payment_method: KsefPaymentMethod
  paid: boolean
  payment_due_date: string | null
  items: KsefLineCalculated[]
  xml_content: string
  status: KsefInvoiceStatus
  ksef_session_ref: string | null
  ksef_invoice_ref: string | null
  ksef_number: string | null
  qr_url: string | null
  error_message: string | null
  created_at: string
  sent_at: string | null
  accepted_at: string | null
}

export function toPublicSettings(row: KsefSettingsRow): KsefSettingsPublic {
  return {
    enabled: Boolean(row.enabled),
    environment: row.environment,
    sellerNip: row.seller_nip,
    sellerName: row.seller_name,
    sellerAddressLine1: row.seller_address_line1,
    sellerAddressLine2: row.seller_address_line2,
    sellerCountry: row.seller_country || 'PL',
    sellerEmail: row.seller_email,
    sellerPhone: row.seller_phone,
    sellerBankAccount: row.seller_bank_account,
    invoicePrefix: row.invoice_prefix || 'FV',
    invoiceCity: row.invoice_city,
    hasToken: Boolean(row.ksef_token_encrypted),
    tokenHint: row.token_hint,
    tokenExpiresAt: row.token_expires_at,
    lastTestAt: row.last_test_at,
    lastTestOk: row.last_test_ok,
    lastTestMessage: row.last_test_message,
  }
}

export function toInvoiceSummary(row: KsefInvoiceRow): KsefInvoiceSummary {
  return {
    id: row.id,
    orderId: row.order_id,
    orderNumber: row.order_number,
    invoiceNumber: row.invoice_number,
    invoiceKind: row.invoice_kind ?? 'VAT',
    originalInvoiceId: row.original_invoice_id ?? null,
    originalKsefNumber: row.original_ksef_number ?? null,
    originalInvoiceNumber: row.original_invoice_number ?? null,
    originalIssueDate: row.original_issue_date ?? null,
    correctionReason: row.correction_reason ?? null,
    issueDate: row.issue_date,
    saleDate: row.sale_date,
    environment: row.environment,
    sellerNip: row.seller_nip,
    sellerName: row.seller_name,
    sellerAddressLine1: row.seller_address_line1,
    sellerAddressLine2: row.seller_address_line2,
    buyerNip: row.buyer_nip,
    buyerName: row.buyer_name,
    buyerAddressLine1: row.buyer_address_line1,
    buyerAddressLine2: row.buyer_address_line2,
    buyerEmail: row.buyer_email,
    currency: row.currency,
    netTotal: Number(row.net_total),
    vatTotal: Number(row.vat_total),
    grossTotal: Number(row.gross_total),
    paymentMethod: row.payment_method,
    paid: Boolean(row.paid),
    paymentDueDate: row.payment_due_date,
    items: Array.isArray(row.items) ? row.items : [],
    status: row.status,
    ksefSessionRef: row.ksef_session_ref,
    ksefInvoiceRef: row.ksef_invoice_ref,
    ksefNumber: row.ksef_number,
    qrUrl: row.qr_url,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    sentAt: row.sent_at,
    acceptedAt: row.accepted_at,
  }
}

export async function loadKsefSettingsRow(): Promise<KsefSettingsRow | null> {
  const admin = createAdminClient()
  const { data, error } = await admin.from('ksef_settings').select('*').eq('id', 1).maybeSingle()
  if (error) throw error
  return (data as KsefSettingsRow | null) ?? null
}

export function getDecryptedToken(row: KsefSettingsRow): string {
  if (!row.ksef_token_encrypted) {
    throw new Error('Brak zapisanego tokena KSeF. Wklej go w Ustawieniach -> KSeF.')
  }
  return decryptKsefSecret(row.ksef_token_encrypted)
}

export function isMissingKsefTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: string; message?: string }
  return (
    e.code === '42P01' ||
    e.code === 'PGRST205' ||
    String(e.message ?? '').includes('ksef_settings') ||
    String(e.message ?? '').includes('ksef_invoices')
  )
}
