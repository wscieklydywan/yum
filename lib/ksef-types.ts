export type KsefEnvironment = 'test' | 'demo' | 'prod'
export type KsefInvoiceKind = 'VAT' | 'KOR'
export type KsefInvoiceStatus = 'draft' | 'sending' | 'sent' | 'accepted' | 'rejected'
export type KsefVatRate = '23' | '8' | '5' | '0' | 'zw'
export type KsefPaymentMethod = 'cash' | 'card' | 'transfer'

export const KSEF_ENV_URLS: Record<KsefEnvironment, { api: string; qr: string; label: string; hint: string }> = {
  test: {
    api: 'https://api-test.ksef.mf.gov.pl/v2',
    qr: 'https://qr-test.ksef.mf.gov.pl/invoice',
    label: 'Testowe (bezpieczne)',
    hint: 'Do testów bez skutków podatkowych. Dane nie trafiają do Urzędu Skarbowego.',
  },
  demo: {
    api: 'https://api-demo.ksef.mf.gov.pl/v2',
    qr: 'https://qr-demo.ksef.mf.gov.pl/invoice',
    label: 'Demo (przedprodukcyjne)',
    hint: 'Środowisko weryfikacyjne MF z prawdziwymi uprawnieniami testowymi.',
  },
  prod: {
    api: 'https://api.ksef.mf.gov.pl/v2',
    qr: 'https://qr.ksef.mf.gov.pl/invoice',
    label: 'Produkcyjne (prawdziwe faktury)',
    hint: 'Oficjalny KSeF Ministerstwa Finansów. Każda przyjęta faktura ma moc prawną.',
  },
}

export const KSEF_VAT_RATES: KsefVatRate[] = ['23', '8', '5', '0', 'zw']

export const KSEF_STATUS_LABELS: Record<KsefInvoiceStatus, string> = {
  draft: 'Szkic',
  sending: 'Wysyłanie',
  sent: 'Wysłana (oczekuje)',
  accepted: 'Przyjęta w KSeF',
  rejected: 'Odrzucona',
}

export const KSEF_PAYMENT_LABELS: Record<KsefPaymentMethod, string> = {
  cash: 'Gotówka',
  card: 'Karta płatnicza',
  transfer: 'Przelew / online',
}

export type KsefSettingsPublic = {
  enabled: boolean
  environment: KsefEnvironment
  sellerNip: string
  sellerName: string
  sellerAddressLine1: string
  sellerAddressLine2: string
  sellerCountry: string
  sellerEmail: string
  sellerPhone: string
  sellerBankAccount: string
  invoicePrefix: string
  invoiceCity: string
  hasToken: boolean
  tokenHint: string | null
  tokenExpiresAt: string | null
  lastTestAt: string | null
  lastTestOk: boolean | null
  lastTestMessage: string | null
}

export type KsefLineInput = {
  name: string
  unit: string
  quantity: number
  /** Gross unit price in PLN (easier for restaurants where menu prices are gross). */
  unitPriceGross: number
  vatRate: KsefVatRate
}

export type KsefLineCalculated = KsefLineInput & {
  grossTotal: number
  netTotal: number
  vatTotal: number
  unitPriceNet: number
}

export type KsefInvoiceSummary = {
  id: string
  orderId: string | null
  orderNumber: number | null
  invoiceNumber: string
  invoiceKind?: KsefInvoiceKind
  originalInvoiceId?: string | null
  originalKsefNumber?: string | null
  originalInvoiceNumber?: string | null
  originalIssueDate?: string | null
  correctionReason?: string | null
  issueDate: string
  saleDate: string
  environment: KsefEnvironment
  sellerNip: string
  sellerName: string
  sellerAddressLine1: string
  sellerAddressLine2: string
  buyerNip: string
  buyerName: string
  buyerAddressLine1: string
  buyerAddressLine2: string
  buyerEmail: string
  currency: string
  netTotal: number
  vatTotal: number
  grossTotal: number
  paymentMethod: KsefPaymentMethod
  paid: boolean
  paymentDueDate: string | null
  items: KsefLineCalculated[]
  status: KsefInvoiceStatus
  ksefSessionRef: string | null
  ksefInvoiceRef: string | null
  ksefNumber: string | null
  qrUrl: string | null
  errorMessage: string | null
  createdAt: string
  sentAt: string | null
  acceptedAt: string | null
}

export function normalizeNip(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 10)
}

/** Validates Polish 10-digit NIP using the official modulo-11 checksum. */
export function isValidPolishNip(raw: string): boolean {
  const nip = raw.replace(/[\s-]/g, '')
  if (!/^\d{10}$/.test(nip)) return false
  if (nip === '0000000000') return false
  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7]
  let sum = 0
  for (let i = 0; i < 9; i += 1) {
    sum += Number(nip[i]) * weights[i]
  }
  const check = sum % 11
  if (check === 10) return false
  return check === Number(nip[9])
}

export function formatNip(raw: string): string {
  const digits = normalizeNip(raw)
  if (digits.length !== 10) return raw
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 8)}-${digits.slice(8, 10)}`
}

export function normalizePrefix(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12)
  return clean || 'FV'
}

export function vatRatePercent(rate: KsefVatRate): number {
  if (rate === '23') return 23
  if (rate === '8') return 8
  if (rate === '5') return 5
  return 0
}

export function vatLetterToKsefRate(letter?: string | null): KsefVatRate {
  switch (String(letter ?? '').toUpperCase()) {
    case 'A':
    case '23':
      return '23'
    case 'B':
    case '8':
      return '8'
    case 'C':
    case '5':
      return '5'
    case 'D':
    case '0':
      return '0'
    case 'ZW':
      return 'zw'
    default:
      return '8'
  }
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** Formats ISO date `YYYY-MM-DD` to `DD-MM-YYYY` required by official KSeF QR verification URLs. */
export function formatDateForQr(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return isoDate
  return `${match[3]}-${match[2]}-${match[1]}`
}
