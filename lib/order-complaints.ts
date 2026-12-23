export type ComplaintCategory = 'missing' | 'wrong' | 'quality' | 'late' | 'other'
export type ComplaintStatus = 'open' | 'resolved' | 'rejected'
export type ComplaintResolution = 'free_item' | 'discount' | 'points' | 'reply' | 'reject'
export type PerkKind = Extract<ComplaintResolution, 'free_item' | 'discount' | 'points'>

export const COMPLAINT_CATEGORIES: { value: ComplaintCategory; label: string }[] = [
  { value: 'missing', label: 'Czegoś brakowało' },
  { value: 'wrong', label: 'Dostałem coś innego' },
  { value: 'quality', label: 'Jedzenie było zimne lub nieświeże' },
  { value: 'late', label: 'Duże opóźnienie' },
  { value: 'other', label: 'Coś innego' },
]

export const complaintCategoryLabel = (value: string) => COMPLAINT_CATEGORIES.find((item) => item.value === value)?.label ?? 'Inny problem'

export const COMPLAINT_VALID_HOURS = 48
/** How long after receiving the food the customer can still report a problem. */
export const COMPLAINT_REPORT_WINDOW_MS = 3 * 60 * 60 * 1000
export const COMPLAINT_BODY_MAX = 1000

export type ComplaintDetail = {
  code?: string
  productName?: string
  discountType?: 'percent' | 'amount'
  discountValue?: number
  points?: number
  codeExpiresAt?: string
  autoClosed?: boolean
}

/** What the customer sees about their report. */
export type CustomerComplaint = {
  category: ComplaintCategory
  status: ComplaintStatus
  resolution: ComplaintResolution | null
  detail: ComplaintDetail
  createdAt: string
  expiresAt: string
}

/** What the bar sees: the report plus contact details for guests. */
export type StaffComplaint = CustomerComplaint & {
  body: string
  member: boolean
  contact: { name: string; phone: string; email: string } | null
}

export function describeCompensation(resolution: ComplaintResolution | null, detail: ComplaintDetail) {
  if (detail.autoClosed) return 'Zgłoszenie rozwiązane automatycznie po 48 h'
  if (resolution === 'free_item') return `Darmowa pozycja: ${detail.productName ?? 'produkt'}`
  if (resolution === 'discount') return detail.discountType === 'percent' ? `Kod rabatowy -${detail.discountValue}%` : `Kod rabatowy -${detail.discountValue} zł`
  if (resolution === 'points') return `${detail.points} Stars na konto`
  if (resolution === 'reject') return 'Zgłoszenie odrzucone'
  if (resolution === 'reply') return 'Odpowiedź w czacie'
  return null
}

/** Order is in hand and the report window is still open. */
export function canReportProblem(order: { status: string; handed_off_at?: string | null }, now = Date.now()) {
  if (order.status !== 'handed_off' || !order.handed_off_at) return false
  return now - new Date(order.handed_off_at).getTime() < COMPLAINT_REPORT_WINDOW_MS
}

export const isComplaintActive = (complaint: Pick<CustomerComplaint, 'expiresAt'> | null | undefined, now = Date.now()) =>
  Boolean(complaint && new Date(complaint.expiresAt).getTime() > now)
