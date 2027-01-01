'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { splitAddress } from '@/lib/delivery-zone'

type DeliveryZoneStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'ok'; fee: number; distanceKm: number }
  | { state: 'error'; message: string }
import { Bike, CalendarClock, Check, ChevronDown, Zap, ChevronLeft, ChevronRight, Crown, FileCheck2, Gift, LoaderCircle, MessageSquareText, Plus, RotateCcw, Settings2, ShoppingBag, Store, Ticket, UtensilsCrossed, Wallet, X } from 'lucide-react'
import { isValidPolishNip, normalizeNip } from '@/lib/ksef-types'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import useSWR from 'swr'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { isValidPhone, normalizePhone } from '@/lib/phone'
import { codeDiscount, describeCodeBenefit, freeCouponItems } from '@/lib/checkout-codes'
import { clubPricing } from '@/lib/club-pricing'
import { hasConfigurator, resolveSelection } from '@/lib/menu-config'
import { buildMenuProductOrderItems } from '@/lib/box-items'
import type { Product } from '@/lib/menu'
import { cn } from '@/lib/utils'
import { WorkshopLineConfigurator, type LineSelection } from './workshop-line-configurator'
import { WorkshopOrderTypePicker } from './workshop-order-type-picker'
import { quickAddSteps, WorkshopQuickAdd } from './workshop-quick-add'
import { ReceiptExtra, ReceiptNoteInput, ReceiptPackaging, ReceiptRow, ReceiptStepper } from './workshop-receipt'
import { autoPackaging, packagingCount, packagingItems, packagingTotal, PACKAGING_KINDS, type PackagingCounts, type PackagingKind } from '@/lib/packaging'
import { newRequestId, postOrder, removePendingOrder, savePendingOrder, type OrderDraft, type PendingOrder } from './pending-orders'
import { orderSources, orderTypeMeta, type KitchenOrder, type OrderItem, type OrderSource, type OrderType } from './order-data'
import { useGroupedMenu } from './use-grouped-menu'
import { WorkshopClubOrderField, type ClubMember } from './workshop-club-order-field'
import { fetchWorkshopCode, normalizeCodeInput, type WorkshopCodePreview } from './workshop-code'
import { discountLabel, inStoreChannel, isPromotionRunning, promotionDiscount, promotionsFor } from '@/lib/promotions'
import { usePromotions } from '@/lib/use-promotions'
import { getTier } from '@/lib/loyalty'
import { useClubTiers } from '@/lib/use-public-loyalty'
import { tierBadge } from '@/lib/club-tier-badge'
import { TRAINING_NOTE, useTrainingSandbox } from './training/training-sandbox'

type ManualSource = Exclude<OrderSource, 'yummy'>
type Line = { key: number; productId: string; quantity: number; note: string } & Partial<LineSelection>

const sourceOptions: ManualSource[] = ['own', 'glovo', 'pyszne']
const typeOptions: OrderType[] = ['Na miejscu', 'Odbiór osobisty', 'Dostawa']
const typeIcons = { 'Na miejscu': Store, 'Odbiór osobisty': ShoppingBag, Dostawa: Bike } satisfies Record<OrderType, unknown>
const MAX_QUANTITY = 20
const fieldClass = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-normal outline-none transition focus-visible:ring-2 focus-visible:ring-ring'
const money = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`
const pickerHours = Array.from({ length: 24 }, (_, index) => index + 1)
const pickerMinutes = Array.from({ length: 12 }, (_, index) => index * 5)
const toTimeValue = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

function roundedFromNow(minutes: number) {
  const date = new Date(Date.now() + minutes * 60_000)
  date.setMinutes(Math.ceil(date.getMinutes() / 5) * 5, 0, 0)
  return toTimeValue(date)
}

const PICKER_DAYS = 7
const weekdayShort = new Intl.DateTimeFormat('pl-PL', { weekday: 'short' })
const dayMonth = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'numeric' })
const longDate = new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })

function addDays(offset: number) {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + offset)
  return date
}

/** "dziś" / "jutro" / "pojutrze" / "piątek, 16 października" for a scheduled ISO date. */
function scheduledDayLabel(iso: string) {
  const date = new Date(iso)
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  const offset = Math.round((start.getTime() - addDays(0).getTime()) / 86_400_000)
  if (offset === 0) return 'dziś'
  if (offset === 1) return 'jutro'
  if (offset === 2) return 'pojutrze'
  return longDate.format(date)
}

/** The chosen day at the chosen time. For today, a time that has already passed rolls over to tomorrow. */
function scheduledIso(time: string, dayOffset: number) {
  const [hours, minutes] = time.split(':').map(Number)
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null
  const date = addDays(dayOffset)
  date.setHours(hours, minutes, 0, 0)
  if (dayOffset === 0 && date.getTime() < Date.now() - 5 * 60_000) date.setDate(date.getDate() + 1)
  return date.toISOString()
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialCode?: WorkshopCodePreview | null
  /** Called after the order is saved, so the parent can start a fresh draft. */
  onSubmitted?: () => void
  /** When set, the dialog edits this order: existing items can be changed and new ones added. */
  editOrder?: KitchenOrder | null
  /** True while checking/voiding an unprinted receipt in the background after opening the editor immediately. */
  checkingReceipt?: boolean
  /** Opens the off-menu item form for the edited order. */
  onCustomItem?: () => void
  /** „Dodaj i rozlicz”: hands the not-yet-saved order to the parent, which opens the payment at once and saves in the background. */
  onPayStart?: (entry: PendingOrder) => void
  /** Reopens a draft whose save failed, exactly as it was typed. */
  initialDraft?: OrderDraft | null
}

type ExistingLine = { index: number; item: OrderItem; quantity: number; options: string; cancelled: boolean }

const initialExisting = (order: KitchenOrder | null | undefined): ExistingLine[] =>
  (order?.items ?? []).flatMap((item, index) => item.cancelled ? [] : [{ index, item, quantity: item.quantity, options: item.options ?? '', cancelled: false }])

const DEFAULT_NAMES = ['Klient', 'Klient stacjonarny', 'Klient Glovo', 'Klient Pyszne.pl', 'Klient Kiosk']

/** Type, time and customer fields of an order being edited, as the form shows them. */
function initialDetails(order: KitchenOrder) {
  const scheduled = order.scheduledFor ? new Date(order.scheduledFor) : null
  let dayOffset = 0
  if (scheduled) {
    const start = new Date(scheduled)
    start.setHours(0, 0, 0, 0)
    dayOffset = Math.min(PICKER_DAYS - 1, Math.max(0, Math.round((start.getTime() - addDays(0).getTime()) / 86_400_000)))
  }
  return {
    type: order.type,
    customer: DEFAULT_NAMES.includes(order.customer) ? '' : order.customer,
    phone: order.phone ?? '',
    address: order.address ?? '',
    when: scheduled ? 'scheduled' as const : 'asap' as const,
    time: scheduled ? toTimeValue(scheduled) : '',
    dayOffset,
    wantInvoice: Boolean(order.buyerInvoiceRequested),
    buyerNip: order.buyerNip ?? '',
    buyerName: order.buyerName ?? '',
  }
}

export function WorkshopNewOrderDialog({ open, onOpenChange, initialCode = null, onSubmitted, editOrder = null, checkingReceipt = false, onCustomItem, onPayStart, initialDraft = null }: Props) {
  const editing = Boolean(editOrder)
  const sandbox = useTrainingSandbox()
  const [original] = useState(() => editOrder ? initialDetails(editOrder) : null)
  const [existing, setExisting] = useState<ExistingLine[]>(() => initialExisting(editOrder))
  useEffect(() => {
    if (!editOrder || checkingReceipt) return
    setExisting((current) => current.map((line) => {
      const updated = editOrder.items[line.index]
      if (!updated || updated.receipted === line.item.receipted) return line
      return { ...line, item: updated }
    }))
  }, [editOrder, checkingReceipt])
  const { products, groups, isLoading } = useGroupedMenu({ includeUnavailable: true })
  const { promotions, now } = usePromotions()
  const [mobileStep, setMobileStep] = useState<'menu' | 'summary'>(initialDraft ? 'summary' : 'menu')
  // One id per draft: every retry of this order is recognised by the server, so it is never saved twice.
  const [clientRequestId] = useState(() => initialDraft?.clientRequestId ?? newRequestId())
  const [source, setSource] = useState<ManualSource>(initialDraft?.source ?? 'own')
  const [type, setType] = useState<KitchenOrder['type']>(original?.type ?? initialDraft?.type ?? ((initialDraft?.source ?? 'own') === 'own' ? 'Na miejscu' : 'Odbiór osobisty'))
  const [customer, setCustomer] = useState(original?.customer ?? initialDraft?.customer ?? '')
  const [phone, setPhone] = useState(original?.phone ?? initialDraft?.phone ?? '')
  const [address, setAddress] = useState(original?.address ?? initialDraft?.address ?? '')
  const [wantInvoice, setWantInvoice] = useState(original?.wantInvoice ?? initialDraft?.wantInvoice ?? false)
  const [buyerNip, setBuyerNip] = useState(original?.buyerNip ?? initialDraft?.buyerNip ?? '')
  const [buyerName, setBuyerName] = useState(original?.buyerName ?? initialDraft?.buyerName ?? '')
  const [externalNumber, setExternalNumber] = useState(initialDraft?.externalNumber ?? '')
  const [note, setNote] = useState(initialDraft?.note ?? '')
  const [lines, setLines] = useState<Line[]>(initialDraft?.lines ?? [])
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [code, setCode] = useState<WorkshopCodePreview | null>(initialDraft ? initialDraft.code : initialCode)
  const [codeInput, setCodeInput] = useState('')
  const [checkingCode, setCheckingCode] = useState(false)
  const [codeError, setCodeError] = useState('')
  const [clubMember, setClubMember] = useState<ClubMember | null>(initialDraft?.clubMember ?? null)
  const [declinedClubPhone, setDeclinedClubPhone] = useState('')
  const typedPhone = normalizePhone(phone)
  const autoClubPhone = source === 'own' && !original && !clubMember && isValidPhone(typedPhone) && typedPhone !== declinedClubPhone ? typedPhone : null
  useSWR(autoClubPhone ? ['club-by-phone', autoClubPhone] : null, () => fetchClubMemberByPhone(autoClubPhone!), {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
    onSuccess: (member) => {
      if (!member) return
      setClubMember((current) => current ?? member)
      toast.success(`Podpięto Yummy Club: ${member.full_name || member.email.split('@')[0]}`)
    },
  })
  const clubTiers = useClubTiers()
  const clubTier = getTier(clubMember?.status_points ?? 0, clubTiers)
  const changeClubMember = (member: ClubMember | null) => {
    if (!member && clubMember) setDeclinedClubPhone(normalizePhone(clubMember.phone))
    setClubMember(member)
  }
  const [submitting, setSubmitting] = useState(false)
  const [when, setWhen] = useState<'asap' | 'scheduled'>(original?.when ?? initialDraft?.when ?? 'asap')
  const [time, setTime] = useState(original?.time ?? initialDraft?.time ?? '')
  const [dayOffset, setDayOffset] = useState(original?.dayOffset ?? initialDraft?.dayOffset ?? 0)
  const [timePickerOpen, setTimePickerOpen] = useState(!original?.time)
  const [activeKey, setActiveKey] = useState<number | null>(null)
  const [openExisting, setOpenExisting] = useState<number | null>(null)
  const [stage, setStage] = useState<'type' | 'order'>(editOrder || initialDraft ? 'order' : 'type')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [quickAddId, setQuickAddId] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [packagingAdjust, setPackagingAdjust] = useState<PackagingCounts>(initialDraft?.packagingAdjust ?? {})
  const [zone, setZone] = useState<DeliveryZoneStatus>({ state: 'idle' })
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustKind, setAdjustKind] = useState<'discount' | 'surcharge'>('surcharge')
  const [adjustInput, setAdjustInput] = useState('')
  const [adjustReason, setAdjustReason] = useState('')
  const zoneTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const zoneRequest = useRef(0)
  const orderSource: OrderSource = editing ? editOrder?.source ?? 'yummy' : source
  const platform = orderSource === 'glovo' || orderSource === 'pyszne'
  // When editing, the zone is checked only for a new delivery address; an unchanged one keeps its fee.
  const needsZone = (value: string, nextType = type) => nextType === 'Dostawa' && (editing
    ? !platform && (editOrder?.type !== 'Dostawa' || value.trim() !== (editOrder?.address ?? '').trim())
    : source === 'own')
  const checksZone = needsZone(address)
  const deliveryFee = !editing
    ? checksZone && zone.state === 'ok' ? zone.fee : 0
    : platform ? editOrder?.deliveryFee ?? 0
    : type !== 'Dostawa' ? 0
    : checksZone ? zone.state === 'ok' ? zone.fee : 0
    : editOrder?.deliveryFee ?? 0
  const settled = Boolean(editOrder?.paidAt) || Boolean(editOrder?.items.some((item) => (item.receipted ?? 0) > 0))
  const feeBlocked = editing && settled && Math.round(deliveryFee * 100) !== Math.round((editOrder?.deliveryFee ?? 0) * 100)

  const checkZone = async (value: string) => {
    const requestId = ++zoneRequest.current
    const { street, city } = splitAddress(value)
    if (street.length < 3) {
      setZone({ state: 'idle' })
      return
    }
    setZone({ state: 'checking' })
    try {
      const response = await fetch('/api/delivery/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ street, city }) })
      const result = (await response.json()) as { ok: boolean; distanceKm?: number; fee?: number; message?: string }
      if (requestId !== zoneRequest.current) return
      setZone(result.ok
        ? { state: 'ok', fee: result.fee ?? 0, distanceKm: result.distanceKm ?? 0 }
        : { state: 'error', message: result.message ?? 'Nie dowozimy pod ten adres.' })
    } catch {
      if (requestId === zoneRequest.current) setZone({ state: 'error', message: 'Nie udało się sprawdzić adresu.' })
    }
  }

  const changeAddress = (value: string) => {
    setAddress(value)
    if (zoneTimer.current) clearTimeout(zoneTimer.current)
    if (!needsZone(value)) {
      zoneRequest.current++
      setZone({ state: 'idle' })
      return
    }
    zoneRequest.current++
    setZone({ state: value.trim().length >= 3 ? 'checking' : 'idle' })
    if (value.trim().length >= 3) zoneTimer.current = setTimeout(() => void checkZone(value), 700)
  }

  const canSchedule = true
  const scheduleUntouched = Boolean(original && editOrder?.scheduledFor && when === original.when && time === original.time && dayOffset === original.dayOffset)
  const scheduledFor = canSchedule && when === 'scheduled' ? scheduleUntouched ? editOrder!.scheduledFor! : scheduledIso(time, dayOffset) : null
  const finalAddress = (value: string, forType: OrderType) => forType === 'Dostawa' ? value.trim() : ''
  const detailsChanged = Boolean(original && editOrder) && (
    type !== original!.type
    || (scheduledFor ? Date.parse(scheduledFor) : null) !== (editOrder!.scheduledFor ? Date.parse(editOrder!.scheduledFor) : null)
    || customer.trim() !== original!.customer.trim()
    || phone.trim() !== original!.phone.trim()
    || finalAddress(address, type) !== finalAddress(original!.address, original!.type)
    || wantInvoice !== original!.wantInvoice
    || (wantInvoice && (normalizeNip(buyerNip) !== normalizeNip(original!.buyerNip) || buyerName.trim() !== original!.buyerName.trim()))
  )

  const productById = new Map(products.map((product) => [product.id, product]))
  const resolveLine = (line: Line, product: Product | undefined) => product && hasConfigurator(product) ? resolveSelection(product, { variantId: line.variantId, modifiers: line.modifiers ?? {} }) : null
  const unitPriceOf = (line: Line) => {
    const product = productById.get(line.productId)
    const resolved = resolveLine(line, product)
    return resolved?.ok ? resolved.unitPrice : product?.price ?? 0
  }
  const existingSubtotal = existing.reduce((sum, line) => line.cancelled ? sum : sum + (line.item.unitPrice ?? 0) * (line.quantity - (line.item.refunded ?? 0)), 0)
  const existingChanges = existing.filter((line) => line.cancelled || line.quantity !== line.item.quantity || line.options.trim() !== (line.item.options ?? ''))
  const foodSubtotal = lines.reduce((sum, line) => sum + unitPriceOf(line) * line.quantity, 0) + existingSubtotal
  // Own takeaway/delivery orders get packaging automatically (same rules as the website); the bar can change or remove each line.
  // Platform orders are retyped to match Glovo/Pyszne totals, and edits keep the packaging already on the order.
  const packagingAuto: PackagingCounts = editing || source !== 'own'
    ? {}
    : autoPackaging(lines.flatMap((line) => {
      const product = productById.get(line.productId)
      return product ? [{ product, quantity: line.quantity }] : []
    }), type)
  const packaging: PackagingCounts = Object.fromEntries(PACKAGING_KINDS.map((kind) => [kind, Math.max(0, (packagingAuto[kind] ?? 0) + (packagingAdjust[kind] ?? 0))]))
  const packagingSum = packagingTotal(packaging)
  const subtotal = foodSubtotal + packagingSum
  const invalidLine = lines.find((line) => resolveLine(line, productById.get(line.productId))?.ok === false)
  const quickAddProduct = quickAddId ? productById.get(quickAddId) : undefined
  const promotionsApply = source === 'own' && !editing
  const promotionChannel = inStoreChannel(type === 'Dostawa')
  const runningPromotions = promotionsApply && now ? promotionsFor(promotions, Boolean(clubMember)).filter((promotion) => isPromotionRunning(promotion, now, promotionChannel)) : []
  const pricedLines = lines.map((line) => ({ productId: line.productId, category: productById.get(line.productId)?.category, amount: unitPriceOf(line) * line.quantity, quantity: line.quantity }))
  const giftItems = freeCouponItems(code?.items)
  const promotion = runningPromotions.length && now
    ? promotionDiscount(pricedLines, runningPromotions, promotionChannel, now)
    : { discount: 0, applied: [] }
  // A code or club account added while editing is previewed here; the server recalculates it on save.
  const canAddPricing = editing && orderSource === 'own' && !settled
  const canAddCode = canAddPricing && !/(?:^| · )Kod [^:]+:/.test(editOrder?.note ?? '')
  const canAddClub = canAddPricing && !editOrder?.customerId
  const newClub = canAddClub && Boolean(clubMember)
  const pricingAdded = editing && (Boolean(code && canAddCode) || newClub)
  const editDiscount = Math.min(editOrder?.discount ?? 0, subtotal)
  const discount = editing
    ? pricingAdded
      ? Math.min(subtotal, clubPricing({ productsValue: foodSubtotal, promotionDiscount: Math.min(editDiscount, foodSubtotal), code: canAddCode ? code : null, tierPercent: newClub ? clubTier.percent : 0, lines: pricedLines }).discount)
      : editDiscount
    : Math.round(Math.min(foodSubtotal, promotion.discount + codeDiscount(foodSubtotal - promotion.discount, code, pricedLines)) * 100) / 100
  const codeDiscountAmount = Math.round((discount - promotion.discount) * 100) / 100
  const adjustValue = editing && adjustOpen ? Math.round((Number(adjustInput.replace(',', '.')) || 0) * 100) / 100 : 0
  const adjustTooBig = adjustKind === 'discount' && adjustValue > 0 && Math.round((discount + adjustValue) * 100) > Math.round(subtotal * 100)
  const adjustInvalid = adjustOpen && adjustInput.trim() !== '' && (!(adjustValue >= 0.01 && adjustValue <= 1000) || adjustTooBig)
  const adjustment = adjustValue >= 0.01 && !adjustInvalid ? { kind: adjustKind, amount: adjustValue, reason: adjustReason.trim() } : null
  const adjustDelta = adjustment ? adjustment.kind === 'surcharge' ? adjustment.amount : -adjustment.amount : 0
  const total = subtotal - discount + deliveryFee + adjustDelta
  const liveExisting = existing.filter((line) => !line.cancelled).length
  const hasItems = lines.length > 0 || giftItems.length > 0 || liveExisting > 0
  const itemsChanged = lines.length > 0 || existingChanges.length > 0 || packagingCount(packaging) > 0 || Boolean(adjustment) || pricingAdded
  const invoiceInvalid = orderSource === 'own' && wantInvoice && (!isValidPolishNip(buyerNip) || buyerName.trim().length < 2)
  const canSubmit = editing ? (itemsChanged || detailsChanged) && hasItems && !feeBlocked && !invoiceInvalid && !(checksZone && zone.state === 'checking') : hasItems && !invoiceInvalid
  const category = groups.find((group) => group.id === categoryId) ?? null
  const linesCountKey = lines.map((line) => `${line.productId}:${line.quantity}`).join(',')
  const countsByProduct = useMemo(() => {
    const counts = new Map<string, number>()
    for (const line of lines) counts.set(line.productId, (counts.get(line.productId) ?? 0) + line.quantity)
    return counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesCountKey])
  const quantityOf = (productId: string) => countsByProduct.get(productId) ?? 0
  const typeMeta = orderTypeMeta[type]
  const TypeIcon = typeIcons[type]
  // Glovo/Pyszne orders are paid in the platform app, so only own orders can be settled right away.
  const canPayNow = !editing && source === 'own' && Boolean(onPayStart)

  function chooseType(next: OrderType) {
    setType(next)
    if (!editing) return
    if (zoneTimer.current) clearTimeout(zoneTimer.current)
    zoneRequest.current++
    setZone({ state: 'idle' })
    if (needsZone(address, next) && address.trim().length >= 3) void checkZone(address)
  }

  function chooseSource(next: ManualSource) {
    setSource(next)
    if (next !== 'own') {
      if (type === 'Na miejscu') setType('Dostawa')
      setCode(null)
    }
  }

  function addProduct(productId: string) {
    if (quantityOf(productId) >= MAX_QUANTITY) return
    const product = productById.get(productId)
    if (product && hasConfigurator(product)) {
      // Size, set and required choices are asked right away; optional extras live on the receipt line.
      if (quickAddSteps(product).length > 0) {
        setQuickAddId(productId)
        return
      }
      addConfigured(productId, { variantId: product.variants?.[0]?.id, modifiers: {} })
      return
    }
    setLines((current) => {
      const plain = current.find((line) => line.productId === productId && !line.note.trim())
      if (plain) return current.map((line) => line.key === plain.key ? { ...line, quantity: line.quantity + 1 } : line)
      return [...current, { key: Date.now(), productId, quantity: 1, note: '' }]
    })
  }

  function addConfigured(productId: string, selection: LineSelection) {
    const signature = JSON.stringify(selection.modifiers)
    setLines((current) => {
      const same = current.find((line) => line.productId === productId && !line.note.trim() && line.variantId === selection.variantId && JSON.stringify(line.modifiers ?? {}) === signature)
      if (same) return current.map((line) => line.key === same.key ? { ...line, quantity: line.quantity + 1 } : line)
      return [...current, { key: Date.now(), productId, quantity: 1, note: '', ...selection }]
    })
  }

  function pickType(next: OrderType, nextSource: ManualSource) {
    setSource(nextSource)
    if (nextSource !== 'own') setCode(null)
    setType(next)
    setStage('order')
  }

  function updateLine(key: number, patch: Partial<Line>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line))
  }

  function serializeLines() {
    return lines.map(({ productId, quantity, note: lineNote, variantId, modifiers }) => ({ productId, quantity, note: lineNote.trim(), ...(variantId || modifiers ? { selection: { variantId, modifiers: modifiers ?? {} } } : {}) }))
  }

  function adjustPackaging(kind: PackagingKind, delta: number) {
    setPackagingAdjust((current) => {
      const auto = packagingAuto[kind] ?? 0
      const effective = Math.max(0, auto + (current[kind] ?? 0))
      return { ...current, [kind]: Math.max(0, effective + delta) - auto }
    })
  }

  function updateExisting(index: number, patch: Partial<ExistingLine>) {
    setExisting((current) => current.map((line) => line.index === index ? { ...line, ...patch } : line))
  }

  function clearAll() {
    setExisting(initialExisting(editOrder))
    setLines([])
    setActiveKey(null)
    setPackagingAdjust({})
    setCode(null)
    setCodeInput('')
    setCodeError('')
    setClubMember(null)
    setCustomer(original?.customer ?? '')
    setPhone(original?.phone ?? '')
    setAddress(original?.address ?? '')
    setExternalNumber('')
    setNote('')
    if (original) setType(original.type)
    setZone({ state: 'idle' })
    setWhen(original?.when ?? 'asap')
    setTime(original?.time ?? '')
    setDayOffset(original?.dayOffset ?? 0)
    setTimePickerOpen(!original?.time)
    setCategoryId(null)
    setMobileStep('menu')
    setConfirmClear(false)
  }

  async function applyCode() {
    if (codeInput.length < 3 || checkingCode) return
    setCheckingCode(true)
    setCodeError('')
    try {
      setCode(await fetchWorkshopCode(codeInput))
      setCodeInput('')
    } catch (error) {
      setCodeError(error instanceof Error ? error.message : 'Nie udało się sprawdzić kodu.')
    } finally {
      setCheckingCode(false)
    }
  }

  function codeKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void applyCode()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (editOrder) {
      if (!canSubmit || invalidLine || adjustInvalid || (canSchedule && when === 'scheduled' && !scheduledFor)) return
      if (sandbox) {
        toast.info('Edycja nie jest zapisywana w szkoleniu', { description: TRAINING_NOTE })
        onOpenChange(false)
        return
      }
      setSubmitting(true)
      const response = await fetch(`/api/workshop/orders/${encodeURIComponent(editOrder.databaseId ?? editOrder.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          changes: existingChanges.map((line) => line.cancelled ? { index: line.index, cancelled: true } : { index: line.index, quantity: line.quantity, options: line.options.trim() }),
          lines: serializeLines(),
          packaging,
          ...(adjustment ? { adjustment } : {}),
          ...(detailsChanged ? { details: { type, scheduledFor, customer, phone, address, ...(orderSource === 'own' && !settled ? { wantInvoice, buyerNip: wantInvoice ? normalizeNip(buyerNip) : null, buyerName: wantInvoice ? buyerName.trim() : null } : {}) } } : {}),
          ...(code && canAddCode ? { code: code.code } : {}),
          ...(newClub && clubMember ? { clubPhone: clubMember.phone } : {}),
        }),
      }).catch(() => null)
      setSubmitting(false)
      const result = (await response?.json().catch(() => null)) as { error?: string; codeSkipped?: boolean } | null
      if (!response?.ok) {
        toast.error(result?.error ?? 'Nie udało się zapisać zmian.')
        return
      }
      toast.success(`Zapisano zmiany w zamówieniu ${editOrder.id}`, result?.codeSkipped ? { description: 'Rabat statusowy był korzystniejszy – kod nie został użyty.' } : undefined)
      onOpenChange(false)
      onSubmitted?.()
      return
    }
    if (!hasItems || invalidLine || invoiceInvalid || (canSchedule && when === 'scheduled' && !scheduledFor)) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const payAfter = canPayNow && submitter?.value === 'pay'
    const entry = buildPendingOrder(payAfter)
    if (sandbox) {
      if (payAfter && onPayStart) onPayStart(entry)
      else {
        const created = sandbox.createOrder(entry.provisional)
        toast.success(`Dodano zamówienie ${created.id}`, { description: TRAINING_NOTE })
      }
      onOpenChange(false)
      onSubmitted?.()
      return
    }
    // Backed up before the request leaves, so a crash or lost connection never loses what was typed.
    savePendingOrder(entry)
    if (payAfter && onPayStart) {
      onPayStart(entry)
      onOpenChange(false)
      onSubmitted?.()
      return
    }
    setSubmitting(true)
    const result = await postOrder(entry.payload)
    setSubmitting(false)
    if (!result.ok) {
      // The form is still open with everything filled in; the backup only matters if the request may have gone through.
      if (!result.retryable) removePendingOrder(clientRequestId)
      toast.error(result.error, { description: result.retryable ? 'Dane są zapisane – spróbuj ponownie, zamówienie nie doda się podwójnie.' : undefined })
      return
    }
    removePendingOrder(clientRequestId)
    const details = [code ? `Kod ${code.code} wykorzystany · ${describeCodeBenefit(code)}` : orderSources[source].label]
    if (clubMember && source === 'own' && !result.data.duplicate) {
      details.push('Yummy Club: Stars i rabat statusowy naliczone – punkty wpadną po wydaniu zamówienia')
    }
    toast.success(`Dodano zamówienie ${formatOrderNumber(result.data.orderNumber)}`, { description: details.join(' · ') })
    onOpenChange(false)
    onSubmitted?.()
  }

  function buildPendingOrder(payNow: boolean): PendingOrder {
    const clubPhone = source === 'own' ? clubMember?.phone : undefined
    const invoiceFields = source === 'own' && wantInvoice ? { wantInvoice: true, buyerNip: normalizeNip(buyerNip), buyerName: buyerName.trim() } : {}
    const payload = { clientRequestId, source, type, customer: source === 'glovo' ? '' : customer, phone: source === 'own' ? phone : '', address: source === 'glovo' ? '' : address, externalNumber, note, code: code?.code, scheduledFor, lines: serializeLines(), packaging, clubPhone, payNow, ...invoiceFields }
    const draft: OrderDraft = { clientRequestId, source, type, customer, phone, address, externalNumber, note, lines, packagingAdjust, code, clubMember, when, time, dayOffset, wantInvoice, buyerNip, buyerName }
    let position = 0
    const items: OrderItem[] = [
      ...lines.flatMap((line): OrderItem[] => {
        const product = productById.get(line.productId)
        const resolved = resolveLine(line, product)
        const station = (product as { station?: OrderItem['station'] } | undefined)?.station
        if (!product) {
          const options = line.note.trim()
          return [{ quantity: line.quantity, name: 'Pozycja', unitPrice: unitPriceOf(line), ...(station ? { station } : {}), ...(options ? { options } : {}) }]
        }
        const built = buildMenuProductOrderItems({
          product: { ...product, ...(station ? { station } : {}) },
          resolved: resolved?.ok ? resolved : null,
          note: line.note,
          quantity: line.quantity,
          startIndex: position,
        })
        position += built.length
        return built
      }),
      ...giftItems.map((item) => ({ quantity: item.quantity, name: item.name, unitPrice: 0 })),
      ...packagingItems(packaging),
    ]
    const provisional: KitchenOrder = {
      id: 'Nowe',
      status: 'new',
      customer: customer.trim() || code?.customer || clubMember?.full_name || 'Klient',
      phone,
      type,
      created: toTimeValue(new Date()),
      eta: '',
      items,
      source,
      discount,
      deliveryFee,
      total: Math.round(total * 100) / 100,
      ...(source === 'own' && wantInvoice ? { buyerInvoiceRequested: true, buyerNip: normalizeNip(buyerNip), buyerName: buyerName.trim() } : {}),
    }
    return { clientRequestId, payload, draft, provisional, createdAt: Date.now() }
  }

  const addProductRef = useRef(addProduct)
  addProductRef.current = addProduct
  const handleAddProduct = useCallback((productId: string) => addProductRef.current(productId), [])

  const existingItemCount = existing.reduce((sum, line) => line.cancelled || line.item.packaging ? sum : sum + line.quantity, 0)
  const newItemCount = lines.reduce((sum, line) => sum + line.quantity, 0) + giftItems.length
  const itemCount = existingItemCount + newItemCount
  const lastLine = lines.at(-1)
  const lastExisting = existing.filter((line) => !line.cancelled && !line.item.packaging).at(-1)
  const lastLineName = lastLine
    ? productById.get(lastLine.productId)?.name ?? 'Pozycja'
    : giftItems[0]?.name ?? lastExisting?.item.name ?? ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-keep-size
        showCloseButton={false}
        overlayClassName="backdrop-blur-none sm:supports-backdrop-filter:backdrop-blur-none"
        className="workshop-dashboard inset-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-4 overflow-hidden rounded-none p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] ring-0 duration-150 data-open:zoom-in-100 data-closed:zoom-out-100 sm:max-w-none sm:p-6 xl:px-8"
      >
        <div className="flex shrink-0 items-center justify-between gap-3">
          <DialogHeader className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <DialogTitle className="truncate text-base font-extrabold sm:text-lg md:text-xl">{editOrder ? `Edytuj zamówienie ${editOrder.id}` : 'Nowe zamówienie'}</DialogTitle>
              {checkingReceipt && (
                <span role="status" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                  <span className="hidden sm:inline">Sprawdzam paragon...</span>
                </span>
              )}
            </div>
            <DialogDescription className="sr-only">{editOrder ? 'Zmień typ, godzinę lub dane klienta. Pozycje poprawisz na paragonie, nowe dania dodasz z menu.' : 'Wybierz typ zamówienia, dodaj dania z menu i zatwierdź.'}</DialogDescription>
          </DialogHeader>
          <DialogClose aria-label="Zamknij" className="grid size-10 shrink-0 place-items-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition-colors hover:bg-red-100 hover:text-red-700 active:bg-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 md:size-11">
            <X className="size-5 md:size-6" strokeWidth={2.5} aria-hidden="true" />
          </DialogClose>
        </div>

        {stage === 'type' && <WorkshopOrderTypePicker onPick={pickType} />}

        {stage === 'order' && runningPromotions.length > 0 && (
          <div role="status" className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            <span className="font-bold">Aktywna promocja:</span>
            {runningPromotions.map((entry) => <span key={entry.id} className="font-semibold">{entry.title} <span className="font-black text-emerald-700">{discountLabel(entry)}</span></span>)}
            <span className="text-xs text-emerald-800/80">Rabat doliczy się automatycznie.</span>
          </div>
        )}

        <form onSubmit={submit} className={cn('-mx-4 min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 sm:-mx-6 sm:px-6 md:mx-0 md:gap-5 md:overflow-hidden md:px-0 lg:gap-6', stage === 'order' ? 'flex md:grid md:grid-cols-[minmax(0,1fr)_minmax(19rem,24rem)] lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)] xl:grid-cols-[minmax(0,1fr)_32rem]' : 'hidden')}>
          <div className={cn('flex-col gap-4 md:flex md:min-h-0 md:overflow-y-auto md:pr-1', mobileStep === 'menu' ? 'flex' : 'hidden')}>
            <div className="flex flex-col rounded-2xl border border-border bg-card">
              <button type="button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)} className="flex min-h-14 items-center gap-2 px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:px-4">
                <span className={cn(`type-${typeMeta.tone}`, 'type-badge inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-bold')}><TypeIcon className="size-4" aria-hidden="true" />{typeMeta.short}</span>
                <span className="inline-flex h-8 items-center gap-1 rounded-lg bg-muted px-2.5 text-sm font-semibold">{when === 'scheduled' && scheduledFor ? <><CalendarClock className="size-4" aria-hidden="true" />Na {time}{scheduledDayLabel(scheduledFor) !== 'dziś' ? ` · ${scheduledDayLabel(scheduledFor)}` : ''}</> : <><Zap className="size-4" aria-hidden="true" />Teraz</>}</span>
                {orderSource !== 'own' && orderSources[orderSource].logo && <img src={orderSources[orderSource].logo} alt={orderSources[orderSource].label} width={28} height={28} className="size-7 rounded-md" />}
                {customer.trim() && <span className="min-w-0 truncate text-sm font-semibold text-muted-foreground max-sm:hidden">{customer.trim()}</span>}
                <span className="ml-auto flex shrink-0 items-center gap-1 text-sm font-semibold text-muted-foreground">{detailsOpen ? 'Zwiń' : 'Zmień'}<ChevronDown className={cn('size-4 transition-transform', detailsOpen && 'rotate-180')} aria-hidden="true" /></span>
              </button>
              {detailsOpen && <div className="flex flex-col gap-4 border-t border-border p-3 md:p-4">
            {!editing && <fieldset className="flex flex-col">
              <legend className="mb-1.5 text-xs font-semibold">Źródło zamówienia</legend>
              <div className="grid grid-cols-3 gap-2">
                {sourceOptions.map((option) => {
                  const meta = orderSources[option]
                  return <label key={option} className={cn('flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 p-2 text-[11px] font-bold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', source === option ? `source-option-${option}` : 'border-border hover:border-muted-foreground/40')}>
                    <input type="radio" name="source" value={option} checked={source === option} onChange={() => chooseSource(option)} className="sr-only" />
                    {meta.logo ? <img src={meta.logo} alt="" width={28} height={28} className="size-6 shrink-0 sm:size-7" /> : <span className="grid size-6 shrink-0 sm:size-7 place-items-center rounded-[8px] bg-primary text-primary-foreground"><Store className="size-3.5" aria-hidden="true" /></span>}
                    <span className="truncate">{meta.label}</span>
                  </label>
                })}
              </div>
            </fieldset>}

            <fieldset className="flex flex-col">
              <legend className="mb-1.5 text-xs font-semibold">Typ zamówienia</legend>
              <div className="grid grid-cols-3 gap-2">
                {typeOptions.map((option) => {
                  const meta = orderTypeMeta[option]
                  const Icon = typeIcons[option]
                  const disabled = option === 'Na miejscu' && (editing ? platform : source !== 'own')
                  return <label key={option} className={cn(`type-${meta.tone}`, 'flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-2.5 text-xs font-bold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', type === option ? 'type-badge border-transparent' : 'border-border hover:border-muted-foreground/40', disabled && 'cursor-not-allowed opacity-40')}>
                    <input type="radio" name="type" value={option} checked={type === option} disabled={disabled} onChange={() => chooseType(option)} className="sr-only" />
                    <Icon className="size-4 shrink-0" aria-hidden="true" />{meta.short}
                  </label>
                })}
              </div>
            </fieldset>

            {canSchedule && <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-xs font-semibold">Na kiedy</legend>
              <div className="grid grid-cols-2 gap-2">
                <label className={cn('flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-2.5 text-xs font-bold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', when === 'asap' ? 'border-foreground bg-foreground text-background' : 'border-border hover:border-muted-foreground/40')}>
                  <input type="radio" name="when" checked={when === 'asap'} onChange={() => setWhen('asap')} className="sr-only" />
                  <Zap className="size-4 shrink-0" aria-hidden="true" />Jak najszybciej
                </label>
                <label className={cn('flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-2.5 text-xs font-bold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', when === 'scheduled' ? 'border-slate-900 bg-slate-900 text-white' : 'border-border hover:border-muted-foreground/40')}>
                  <input type="radio" name="when" checked={when === 'scheduled'} onChange={() => { setWhen('scheduled'); setTimePickerOpen(true); if (!time) setTime(roundedFromNow(60)) }} className="sr-only" />
                  <CalendarClock className="size-4 shrink-0" aria-hidden="true" />Na godzinę
                </label>
              </div>
              {when === 'scheduled' && !timePickerOpen && scheduledFor && <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <CalendarClock className="size-5 shrink-0 text-slate-600" aria-hidden="true" />
                <p className="flex-1 text-sm font-semibold text-slate-900">Na godzinę <span className="font-mono text-lg font-black tabular-nums">{time}</span> <span className="text-xs font-medium text-slate-600">· {scheduledDayLabel(scheduledFor)}</span></p>
                <button type="button" onClick={() => setTimePickerOpen(true)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Zmień</button>
              </div>}
              {when === 'scheduled' && (timePickerOpen || !scheduledFor) && <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 md:p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-700">Wybrana godzina <span className="ml-1 font-mono text-2xl font-black tabular-nums text-slate-900 md:text-3xl">{time || '--:--'}</span></p>
                  {scheduledFor && <span className="text-sm font-semibold text-slate-600">{scheduledDayLabel(scheduledFor)}</span>}
                </div>
                <div role="radiogroup" aria-label="Dzień" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
                  {Array.from({ length: PICKER_DAYS }, (_, offset) => {
                    const date = addDays(offset)
                    const selected = dayOffset === offset
                    const name = offset === 0 ? 'Dziś' : offset === 1 ? 'Jutro' : weekdayShort.format(date)
                    return <button key={offset} type="button" role="radio" aria-checked={selected} aria-label={longDate.format(date)} onClick={() => setDayOffset(offset)} className={cn('flex h-12 min-w-16 shrink-0 flex-col items-center justify-center rounded-lg border px-2 leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-14 md:flex-1', selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 shadow-sm hover:bg-slate-100')}>
                      <span className="text-sm font-black capitalize">{name}</span>
                      <span className={cn('text-[11px] font-semibold tabular-nums', selected ? 'text-slate-300' : 'text-slate-500')}>{dayMonth.format(date)}</span>
                    </button>
                  })}
                </div>
                <div role="radiogroup" aria-label="Godzina" className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 md:grid-cols-12">
                  {pickerHours.map((hour) => {
                    const value = hour === 24 ? '00' : String(hour).padStart(2, '0')
                    const selected = time.slice(0, 2) === value
                    return <button key={hour} type="button" role="radio" aria-checked={selected} onClick={() => setTime(`${value}:${time.slice(3, 5) || '00'}`)} className={cn('h-11 rounded-lg border text-base font-black tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-12 md:text-lg', selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 shadow-sm hover:bg-slate-100')}>{String(hour).padStart(2, '0')}</button>
                  })}
                </div>
                <div role="radiogroup" aria-label="Minuty" className="grid grid-cols-6 gap-1.5 md:grid-cols-12">
                  {pickerMinutes.map((minute) => {
                    const value = String(minute).padStart(2, '0')
                    const selected = time.slice(3, 5) === value
                    return <button key={minute} type="button" role="radio" aria-checked={selected} onClick={() => setTime(`${time.slice(0, 2) || '12'}:${value}`)} className={cn('h-11 rounded-lg border text-base font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-12 md:text-lg', selected ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200')}>:{value}</button>
                  })}
                </div>
                <button type="button" disabled={!scheduledFor} onClick={() => { setTimePickerOpen(false); setDetailsOpen(false) }} className="flex h-11 items-center justify-center gap-1.5 rounded-lg bg-slate-900 text-sm font-bold text-white shadow-sm transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:h-12"><Check className="size-4" aria-hidden="true" />Gotowe</button>
              </div>}
            </fieldset>}
              </div>}
            </div>

            {((!editing && source !== 'own') || orderSource !== 'glovo') && <div className="grid gap-3 sm:grid-cols-2">
              {!editing && source !== 'own' && <label className="flex flex-col gap-1.5 text-xs font-semibold">Nr zamówienia {orderSources[source].label}
                <input required={source === 'glovo'} value={externalNumber} onChange={(event) => setExternalNumber(event.target.value)} placeholder={source === 'glovo' ? 'np. A7F3K' : 'opcjonalnie'} maxLength={40} className={fieldClass} />
              </label>}
              {orderSource !== 'glovo' && <>
                <label className="flex flex-col gap-1.5 text-xs font-semibold">Imię klienta
                  <input required={orderSource === 'pyszne'} value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder={orderSource === 'pyszne' ? 'np. Anna' : code?.customer ?? 'opcjonalnie'} maxLength={120} className={fieldClass} />
                </label>
                {(editing ? !platform : source === 'own') && <label className="flex flex-col gap-1.5 text-xs font-semibold">Telefon
                    <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="opcjonalnie" maxLength={30} className={cn(fieldClass, clubMember && normalizePhone(clubMember.phone) === typedPhone && 'border-[#e0a21f] ring-1 ring-[#e0a21f]/40')} />
                    {clubMember && normalizePhone(clubMember.phone) === typedPhone && <span role="status" className="flex items-center gap-1.5 font-semibold text-[#a86f05]">
                      <Crown className="size-3.5 shrink-0 fill-[#f5c242] text-[#d99a0b]" aria-hidden="true" />
                      <span className="truncate">Yummy Club · {clubMember.full_name || clubMember.email.split('@')[0]} · {clubMember.points.toLocaleString('pl-PL')} pkt</span>
                    </span>}
                  </label>}
              </>}
              {orderSource !== 'glovo' && type === 'Dostawa' && <label className="flex flex-col gap-1.5 text-xs font-semibold sm:col-span-2">Adres dostawy
                <input required minLength={3} value={address} onChange={(event) => changeAddress(event.target.value)} onBlur={() => { if (checksZone && zone.state === 'idle') void checkZone(address) }} placeholder="ul. Przykładowa 1, Rybnik" maxLength={200} aria-describedby={checksZone ? 'workshop-zone-status' : undefined} className={fieldClass} />
                {checksZone && zone.state !== 'idle' && <span id="workshop-zone-status" role="status" className={cn('flex items-center gap-1.5 text-xs font-semibold', zone.state === 'ok' && 'text-emerald-700', zone.state === 'error' && 'text-destructive', zone.state === 'checking' && 'font-normal text-muted-foreground')}>
                  {zone.state === 'checking' && <><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />Sprawdzam strefę dostawy…</>}
                  {zone.state === 'ok' && <><Check className="size-3.5" aria-hidden="true" />Dowozimy · {zone.distanceKm.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km · dostawa {money(zone.fee)}</>}
                  {zone.state === 'error' && <><X className="size-3.5" aria-hidden="true" />{zone.message}</>}
                </span>}
              </label>}
              {orderSource === 'own' && !settled && !editOrder?.ksefInvoiceNumber && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/30 p-3 sm:col-span-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-foreground">
                    <input
                      type="checkbox"
                      checked={wantInvoice}
                      onChange={(event) => setWantInvoice(event.target.checked)}
                      className="size-4 shrink-0 accent-primary"
                    />
                    <FileCheck2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    Faktura KSeF (bez paragonu)
                  </label>
                  {wantInvoice && (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-xs font-semibold">
                        NIP firmy *
                        <input
                          required
                          inputMode="numeric"
                          value={buyerNip}
                          onChange={(event) => setBuyerNip(event.target.value)}
                          placeholder="np. 6423234493"
                          className={cn(fieldClass, buyerNip.trim().length > 0 && !isValidPolishNip(buyerNip) && 'border-destructive')}
                        />
                        {buyerNip.trim().length > 0 && !isValidPolishNip(buyerNip) && (
                          <span className="text-[11px] font-medium text-destructive">Niepoprawny NIP ({normalizeNip(buyerNip).length}/10 cyfr)</span>
                        )}
                      </label>
                      <label className="flex flex-col gap-1 text-xs font-semibold">
                        Nazwa firmy *
                        <input
                          required
                          minLength={2}
                          maxLength={200}
                          value={buyerName}
                          onChange={(event) => setBuyerName(event.target.value)}
                          placeholder="np. Firma Sp. z o.o."
                          className={fieldClass}
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>}
            {feeBlocked && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs font-semibold text-destructive">Zamówienie jest już rozliczone, a ta zmiana zmieniłaby opłatę za dostawę ({money(editOrder?.deliveryFee ?? 0)} → {money(deliveryFee)}). Zostaw typ i adres albo zrób zwrot i nowe zamówienie.</p>}

            {editing && onCustomItem && <Button type="button" variant="outline" className="h-11 justify-start self-start rounded-xl text-sm font-bold" onClick={onCustomItem}><Plus data-icon="inline-start" />Pozycja spoza menu</Button>}

            <MenuPickerGrid
              groups={groups}
              category={category}
              isLoading={isLoading}
              countsByProduct={countsByProduct}
              onSelectCategory={setCategoryId}
              onAddProduct={handleAddProduct}
            />

            <div className="sticky bottom-0 -mx-4 mt-auto bg-gradient-to-t from-background via-background to-background/0 px-3 pb-1 pt-4 sm:-mx-6 sm:px-6 md:hidden">
              <button type="button" onClick={() => setMobileStep('summary')} aria-label={`Otwórz koszyk: ${itemCount} poz., ${money(total)}`} className={cn('flex h-14 w-full items-center gap-3 rounded-2xl pl-2 pr-3 text-left shadow-[0_10px_30px_rgba(20,15,10,0.25)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', itemCount > 0 ? 'bg-foreground text-background' : 'border border-dashed border-border bg-card text-muted-foreground shadow-none')}>
                <span className={cn('relative grid size-10 shrink-0 place-items-center rounded-xl', itemCount > 0 ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
                  <ShoppingBag className="size-5" aria-hidden="true" />
                  {itemCount > 0 && <span key={itemCount} className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-background px-1 text-[11px] font-black tabular-nums text-foreground ring-2 ring-foreground animate-in zoom-in-50 duration-300">{itemCount}</span>}
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="text-sm font-extrabold">{itemCount > 0 ? 'Koszyk' : 'Koszyk jest pusty'}</span>
                  <span key={lastLineName} className={cn('truncate text-[11px] font-medium animate-in fade-in slide-in-from-bottom-1 duration-300', itemCount > 0 ? 'text-background/70' : 'text-muted-foreground')}>{itemCount > 0 ? `${newItemCount > 0 ? 'Ostatnio' : 'W zamówieniu'}: ${lastLineName}` : 'Dotknij dania, aby je dodać'}</span>
                </span>
                {itemCount > 0 && <span className="flex shrink-0 items-center gap-1 text-base font-black tabular-nums">{money(total)}<ChevronRight className="size-5" aria-hidden="true" /></span>}
              </button>
            </div>
          </div>

          <div className={cn(`type-${typeMeta.tone}`, mobileStep === 'summary' ? 'flex' : 'hidden', 'min-h-0 flex-1 flex-col overflow-hidden md:flex md:flex-none rounded-2xl border border-black/[0.07] bg-white shadow-[0_10px_32px_rgba(15,23,42,0.10)] md:min-h-0 max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0 max-sm:border-b-0 max-sm:shadow-none')}>
            <div className="type-band h-1.5 shrink-0" aria-hidden="true" />
            <button type="button" onClick={() => setMobileStep('menu')} className="flex h-11 shrink-0 items-center justify-center gap-1.5 border-b border-[#f0ece7] bg-primary/[0.06] text-sm font-bold text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:hidden">
              <Plus className="size-4" aria-hidden="true" />Dodaj więcej z menu
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0ece7] px-3 py-2.5 sm:px-4 sm:py-3">
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setMobileStep('menu')} className="-ml-1 grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden">
                  <ChevronLeft className="size-5" aria-hidden="true" /><span className="sr-only">Wróć do menu</span>
                </button>
                <h3 className="flex items-center gap-1.5 text-base font-black tracking-tight md:text-lg"><ShoppingBag className="size-4 text-primary md:hidden" aria-hidden="true" /><span className="md:hidden">Koszyk</span><span className="max-md:hidden">Zamówienie</span>{itemCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-black tabular-nums text-primary-foreground md:hidden">{itemCount}</span>}</h3>
                {(editing ? canSubmit || lines.length > 0 : hasItems) && (confirmClear ? <span className="ml-2 flex items-center gap-1">
                  <span className="text-xs font-semibold text-destructive">{editing ? 'Cofnąć zmiany?' : 'Usunąć wszystko?'}</span>
                  <Button type="button" size="sm" variant="destructive" onClick={clearAll}>{editing ? 'Tak, cofnij' : 'Tak, wyczyść'}</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>Nie</Button>
                </span> : <Button type="button" size="sm" variant="outline" className="ml-2 text-destructive hover:text-destructive" onClick={() => setConfirmClear(true)}><RotateCcw data-icon="inline-start" />{editing ? 'Cofnij zmiany' : <><span className="sm:hidden">Wyczyść</span><span className="max-sm:hidden">Wyczyść wszystko</span></>}</Button>)}
              </div>
              <div className="flex items-center gap-1.5">
                {scheduledFor && <span className="inline-flex h-7 items-center gap-1 rounded-lg bg-slate-900 px-2 text-[11px] font-bold text-white"><CalendarClock className="size-3.5" aria-hidden="true" />Na {time}{scheduledDayLabel(scheduledFor) !== 'dziś' ? ` · ${scheduledDayLabel(scheduledFor)}` : ''}</span>}
                {source !== 'own' && orderSources[source].logo && <img src={orderSources[source].logo} alt={orderSources[source].label} width={24} height={24} className="size-6 rounded-md" />}
                <span className="type-soft inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-bold uppercase tracking-wide"><TypeIcon className="size-3.5" aria-hidden="true" />{typeMeta.short}</span>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 sm:px-4">
              {!hasItems && <p className="py-10 text-center text-sm text-muted-foreground">Dotknij dania w menu, aby dodać je do zamówienia.</p>}
              {editing && existing.length > 0 && <ul className="divide-y divide-dashed divide-border" aria-label="Obecne pozycje">
                {existing.map((line) => {
                  const receipted = line.item.receipted ?? 0
                  const changed = line.quantity !== line.item.quantity || line.options.trim() !== (line.item.options ?? '')
                  const open = openExisting === line.index
                  const status = line.cancelled ? 'usunięte' : receipted > 0 ? `na paragonie: ${receipted} szt.` : line.item.packaging ? 'opakowanie' : line.item.done ? 'już wydane z kuchni' : ''
                  const details = [changed && !line.cancelled ? 'zmieniono' : '', line.options.trim(), status].filter(Boolean).join(' · ')
                  return <ReceiptRow key={`existing-${line.index}`} quantity={line.quantity} name={line.item.name} details={details || undefined} detailsTone={line.cancelled ? 'error' : changed ? 'accent' : 'muted'} price={typeof line.item.unitPrice === 'number' ? line.item.unitPrice * (line.cancelled ? 0 : line.quantity) : undefined} struck={line.cancelled} open={open} onToggle={() => setOpenExisting(open ? null : line.index)}>
                    {line.cancelled ? <Button type="button" variant="outline" className="h-11 self-start" onClick={() => updateExisting(line.index, { cancelled: false })}><RotateCcw data-icon="inline-start" />Przywróć</Button> : <>
                      <ReceiptStepper quantity={line.quantity} label={line.item.name} min={Math.max(1, receipted)} max={50} onChange={(delta) => updateExisting(line.index, { quantity: line.quantity + delta })} onRemove={() => { updateExisting(line.index, { cancelled: true }); setOpenExisting(null) }} removeDisabled={receipted > 0} removeTitle={receipted > 0 ? 'Pozycja jest na paragonie – zrób zwrot' : undefined} />
                      <ReceiptNoteInput label={`Opis pozycji ${line.item.name}`} value={line.options} disabled={receipted > 0} onChange={(value) => updateExisting(line.index, { options: value })} placeholder="Opcje / uwagi, np. double, bez cebuli" />
                    </>}
                  </ReceiptRow>
                })}
              </ul>}
              {editing && lines.length > 0 && <p className="border-t border-dashed border-border pt-3 text-[11px] font-bold uppercase tracking-wide text-primary">Nowe pozycje</p>}
              <ul className="divide-y divide-dashed divide-border" aria-label="Pozycje zamówienia">
                {giftItems.map((item) => <ReceiptRow key={`code-${item.name}`} quantity={item.quantity} name={item.name} details={`gratis · ${code?.code ?? ''}`} detailsTone="accent" price={0} />)}
                {lines.map((line) => {
                  const product = productById.get(line.productId)
                  const name = product?.name ?? 'Pozycja'
                  const configurable = Boolean(product && hasConfigurator(product))
                  const resolved = resolveLine(line, product)
                  const isActive = line.key === activeKey
                  const details = [resolved?.ok ? resolved.details.join(', ') : resolved?.error, line.note.trim() ? `„${line.note.trim()}”` : ''].filter(Boolean).join(' · ')
                  return <ReceiptRow key={line.key} quantity={line.quantity} name={name} details={details || undefined} detailsTone={resolved?.ok === false ? 'error' : 'muted'} price={unitPriceOf(line) * line.quantity} open={isActive} onToggle={() => setActiveKey(isActive ? null : line.key)}>
                    <ReceiptStepper quantity={line.quantity} label={name} max={line.quantity + MAX_QUANTITY - quantityOf(line.productId)} onChange={(delta) => updateLine(line.key, { quantity: line.quantity + delta })} onRemove={() => { setLines((current) => current.filter((entry) => entry.key !== line.key)); setActiveKey(null) }} />
                    {configurable && product && <WorkshopLineConfigurator product={product} value={{ variantId: line.variantId, modifiers: line.modifiers ?? {} }} onChange={(next) => updateLine(line.key, next)} />}
                    <ReceiptNoteInput label={`Uwagi do pozycji ${name}`} value={line.note} onChange={(value) => updateLine(line.key, { note: value })} />
                  </ReceiptRow>
                })}
              </ul>

              {hasItems && <div className="border-t border-dashed border-border py-1">
                <ReceiptPackaging counts={packaging} auto={packagingAuto} onChange={adjustPackaging} />
              </div>}

              <div className="mt-auto flex flex-col border-t border-dashed border-border pt-1">
                {(editing ? canAddCode : source === 'own') && <ReceiptExtra icon={Ticket} iconClassName="text-red-600" label="Kod rabatowy" summary={code ? `${code.code} · ${describeCodeBenefit(code)}` : undefined} defaultOpen={Boolean(code)}>
                  {code ? <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
                    <Ticket className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{code.code} <span className="font-semibold text-primary">{describeCodeBenefit(code)}</span></p>
                      <p className="truncate text-[11px] text-muted-foreground">{code.reward}{code.customer ? ` · ${code.customer}` : ''}</p>
                    </div>
                    <button type="button" aria-label="Usuń kod" onClick={() => setCode(null)} className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"><X className="size-4" aria-hidden="true" /></button>
                  </div> : <div className="flex flex-col gap-1.5">
                    <div className="flex gap-2">
                      <input aria-label="Kod rabatowy lub kupon" value={codeInput} onChange={(event) => { setCodeInput(normalizeCodeInput(event.target.value)); setCodeError('') }} onKeyDown={codeKeyDown} placeholder="np. FRYTKI lub 7F3A9C" autoComplete="off" spellCheck={false} className={cn(fieldClass, 'min-w-0 flex-1 font-mono uppercase tracking-wider')} />
                      <Button type="button" variant="outline" className="h-10" disabled={codeInput.length < 3 || checkingCode} onClick={() => void applyCode()}>{checkingCode ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : <Ticket data-icon="inline-start" />}Zastosuj</Button>
                    </div>
                    {codeError && <p role="alert" className="text-xs font-semibold text-destructive">{codeError}</p>}
                  </div>}
                </ReceiptExtra>}

                {(editing ? canAddClub : source === 'own') && <ReceiptExtra icon={Crown} iconClassName="fill-[#f5c242] text-[#d99a0b]" label="Yummy Club" summary={clubMember ? `${clubMember.full_name || clubMember.email.split('@')[0]} · ${clubTier.name}` : undefined}>
                  <WorkshopClubOrderField member={clubMember} onChange={changeClubMember} total={total} fieldClass={fieldClass} />
                </ReceiptExtra>}

                {!editing && <ReceiptExtra icon={MessageSquareText} label="Uwagi do zamówienia" summary={note.trim() || undefined} defaultOpen={Boolean(note.trim())}>
                  <textarea aria-label="Uwagi do całego zamówienia" value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={500} placeholder="np. sztućce, wszystko w jednej torbie" className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring" />
                </ReceiptExtra>}
              {editing && hasItems && <div className="flex flex-col gap-2 border-t border-[#f0ece7] py-3.5">
                {!adjustOpen ? <button type="button" onClick={() => setAdjustOpen(true)} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#d8d0c7] text-[12px] font-semibold text-[#514a45] transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <Settings2 className="size-4" aria-hidden="true" />Korekta ceny (dopłata / obniżka)
                </button> : <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#716962]" id="adjust-label">Korekta ceny końcowej</span>
                    <button type="button" aria-label="Usuń korektę" onClick={() => { setAdjustOpen(false); setAdjustInput(''); setAdjustReason('') }} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"><X className="size-4" aria-hidden="true" /></button>
                  </div>
                  <div role="radiogroup" aria-labelledby="adjust-label" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                    {([['surcharge', 'Dopłata +'], ['discount', 'Obniżka −']] as const).map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={adjustKind === value} onClick={() => setAdjustKind(value)} className={cn('h-9 rounded-md text-sm font-semibold transition-colors', adjustKind === value ? value === 'surcharge' ? 'bg-white text-foreground shadow-sm' : 'bg-white text-emerald-700 shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{label}</button>)}
                  </div>
                  <div className="flex gap-2">
                    <label className="relative w-32 shrink-0">
                      <span className="sr-only">Kwota korekty w złotych</span>
                      <input inputMode="decimal" value={adjustInput} onChange={(event) => setAdjustInput(event.target.value.replace(/[^\d.,]/g, '').slice(0, 7))} placeholder="0,00" aria-invalid={adjustInvalid} className={cn(fieldClass, 'pr-9 text-right font-semibold tabular-nums', adjustInvalid && 'border-destructive')} />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">zł</span>
                    </label>
                    <label className="min-w-0 flex-1">
                      <span className="sr-only">Powód korekty</span>
                      <input value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} maxLength={60} placeholder="Powód (opcjonalnie)" className={fieldClass} />
                    </label>
                  </div>
                  {adjustInvalid && <p role="alert" className="text-xs font-semibold text-destructive">{adjustTooBig ? 'Obniżka nie może być większa niż wartość pozycji.' : 'Kwota od 0,01 do 1000 zł.'}</p>}
                </>}
              </div>}
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-2 border-t border-black/[0.06] bg-white p-3 sm:flex-row sm:items-end sm:justify-between sm:gap-3 sm:p-4">
              <dl className="flex flex-col gap-0.5 text-xs text-muted-foreground" aria-live="polite">
                {discount > 0 && <>
                  <div className="flex gap-2"><dt>Suma:</dt><dd className="tabular-nums line-through">{money(subtotal)}</dd></div>
                  {promotion.applied.map((entry) => <div key={entry.promotion.id} className="flex gap-2 font-semibold text-emerald-700"><dt>Promocja {entry.promotion.title} {discountLabel(entry.promotion)}:</dt><dd className="tabular-nums">-{money(entry.amount)}</dd></div>)}
                  {codeDiscountAmount > 0 && <div className="flex gap-2 font-semibold text-primary"><dt>Rabat{editing ? '' : ` ${code?.code ?? ''}`}:</dt><dd className="tabular-nums">-{money(codeDiscountAmount)}</dd></div>}
                </>}
                {deliveryFee > 0 && <div className="flex gap-2 font-semibold"><dt>Dostawa:</dt><dd className="tabular-nums">+{money(deliveryFee)}</dd></div>}
                {adjustment && <div className={cn('flex gap-2 font-semibold', adjustment.kind === 'discount' && 'text-emerald-700')}><dt>{adjustment.kind === 'surcharge' ? 'Dopłata' : 'Obniżka'}:</dt><dd className="tabular-nums">{adjustment.kind === 'surcharge' ? '+' : '-'}{money(adjustment.amount)}</dd></div>}
                <div className="mt-1 flex flex-col"><dt className="text-sm font-semibold md:text-base">Do zapłaty</dt><dd className="whitespace-nowrap text-3xl font-black leading-tight tabular-nums text-foreground md:text-4xl">{money(total)}</dd></div>
              </dl>
              <div className="flex flex-wrap justify-end gap-2 self-end max-sm:grid max-sm:grid-cols-2 max-sm:self-stretch">
                {invalidLine && <span role="alert" className="self-center text-xs font-semibold text-destructive max-sm:order-first max-sm:col-span-2">Uzupełnij opcje: {productById.get(invalidLine.productId)?.name}</span>}
                <Button type="submit" variant={canPayNow ? 'outline' : 'default'} className={cn('max-sm:h-12 md:h-11 md:px-5 md:text-base', !canPayNow && 'max-sm:col-span-2')} disabled={submitting || checkingReceipt || !canSubmit || Boolean(invalidLine)}>{submitting || checkingReceipt ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : <Plus data-icon="inline-start" />}{editing ? checkingReceipt ? 'Sprawdzam paragon...' : 'Zapisz zmiany' : canPayNow ? 'Dodaj' : 'Dodaj zamówienie'}</Button>
                {canPayNow && <Button type="submit" name="intent" value="pay" className="bg-emerald-600 font-bold text-white hover:bg-emerald-700 max-sm:h-12 max-sm:text-base md:h-11 md:px-5 md:text-base" disabled={submitting || !canSubmit || Boolean(invalidLine)}><Wallet data-icon="inline-start" />Dodaj i rozlicz</Button>}
              </div>
            </div>
          </div>
        </form>
        {quickAddProduct && <WorkshopQuickAdd key={quickAddProduct.id} product={quickAddProduct} onCancel={() => setQuickAddId(null)} onDone={(selection) => { addConfigured(quickAddProduct.id, selection); setQuickAddId(null) }} />}
      </DialogContent>
    </Dialog>
  )
}

async function fetchClubMemberByPhone(phone: string): Promise<ClubMember | null> {
  const response = await fetch(`/api/workshop/customers?phone=${phone}`)
  if (!response.ok) return null
  const result = (await response.json().catch(() => null)) as { customer?: ClubMember | null } | null
  return result?.customer ?? null
}

type MenuGroup = ReturnType<typeof useGroupedMenu>['groups'][number]

/** Memoized menu grid so typing customer/address/note details never re-renders all product tiles. */
const MenuPickerGrid = memo(function MenuPickerGrid({
  groups,
  category,
  isLoading,
  countsByProduct,
  onSelectCategory,
  onAddProduct,
}: {
  groups: MenuGroup[]
  category: MenuGroup | null
  isLoading: boolean
  countsByProduct: Map<string, number>
  onSelectCategory: (id: string | null) => void
  onAddProduct: (productId: string) => void
}) {
  return (
    <section aria-labelledby="menu-picker-title" className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center gap-2 md:min-h-12">
        {category ? <>
          <button type="button" onClick={() => onSelectCategory(null)} className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-200 pl-2.5 pr-4 text-sm font-bold text-slate-700 shadow-sm transition-colors hover:bg-slate-300 active:bg-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:h-12 md:text-base">
            <ChevronLeft className="size-5" aria-hidden="true" />Kategorie
          </button>
          <span className="text-muted-foreground" aria-hidden="true">/</span>
          <h3 id="menu-picker-title" className="truncate text-base font-extrabold md:text-lg">{category.label}</h3>
        </> : <h3 id="menu-picker-title" className="text-xs font-semibold">Wybierz kategorię</h3>}
      </div>

      {isLoading && <p className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />Ładowanie menu…</p>}

      {!category && <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2 md:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] md:gap-2.5">
        {groups.map((group) => {
          const inOrder = group.products.reduce((sum, product) => sum + (countsByProduct.get(product.id) ?? 0), 0)
          return <li key={group.id}>
            <button type="button" onClick={() => onSelectCategory(group.id)} aria-label={`${group.label}, ${group.products.length} poz.${inOrder > 0 ? `, w zamówieniu: ${inOrder}` : ''}`} className={cn('group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-card text-left shadow-sm transition-[border-color,transform] duration-100 hover:border-primary active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none', inOrder > 0 ? 'border-primary ring-2 ring-primary/40' : 'border-border')}>
              <TilePhoto image={group.image ?? group.products.find((product) => product.image)?.image}>
                {inOrder > 0 && <span className="absolute right-2 top-2 grid h-8 min-w-8 place-items-center rounded-full bg-primary px-2 text-sm font-black tabular-nums text-primary-foreground shadow-md" aria-hidden="true">{inOrder}</span>}
              </TilePhoto>
              <span className="flex flex-1 items-center justify-between gap-2 p-2.5 md:p-3">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="line-clamp-2 text-sm font-extrabold leading-tight [hyphens:auto] md:text-base">{group.label}</span>
                  <span className="text-xs font-medium text-muted-foreground">{group.products.length} poz.</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </button>
          </li>
        })}
      </ul>}

      {category && <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2 md:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] md:gap-2.5">
        {category.products.map((product) => {
          const count = countsByProduct.get(product.id) ?? 0
          if (product.disabled) return <li key={product.id}>
            <div aria-disabled="true" className="flex h-full w-full cursor-not-allowed flex-col overflow-hidden rounded-2xl border border-red-200 bg-red-50/60 text-left">
              <TilePhoto image={product.image} className="opacity-50 grayscale">
                <span className="absolute left-2 top-2 rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">Wyłączone</span>
              </TilePhoto>
              <span className="flex flex-1 flex-col justify-between gap-1 p-2.5 md:p-3">
                <span className="line-clamp-2 text-sm font-bold leading-snug text-red-600 line-through decoration-2">{product.name}</span>
                <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-red-400 line-through">{money(product.price)}</span>
              </span>
            </div>
          </li>
          return <li key={product.id}>
            <button type="button" onClick={() => onAddProduct(product.id)} disabled={count >= MAX_QUANTITY} aria-label={`${product.name}, ${money(product.price)}${count > 0 ? `, w zamówieniu: ${count}` : ''}`} className={cn('group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-card text-left shadow-sm transition-[border-color,transform] duration-100 hover:border-primary active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 motion-reduce:transform-none', count > 0 ? 'border-primary ring-2 ring-primary/40' : 'border-border')}>
              <TilePhoto image={product.image}>
                {count > 0
                  ? <span key={count} className="absolute right-2 top-2 grid h-8 min-w-8 place-items-center rounded-full bg-primary px-2 text-sm font-black tabular-nums text-primary-foreground shadow-md animate-in zoom-in-50 duration-200" aria-hidden="true">{count}</span>
                  : <span className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-card/95 text-foreground shadow-md transition-colors group-hover:bg-primary group-hover:text-primary-foreground" aria-hidden="true"><Plus className="size-4" /></span>}
              </TilePhoto>
              <span className="flex flex-1 flex-col justify-between gap-1 p-2.5 md:p-3">
                <span className="line-clamp-2 text-sm font-bold leading-snug [hyphens:auto] md:text-[15px]">{product.name}</span>
                <span className="whitespace-nowrap font-mono text-sm font-bold tabular-nums text-foreground">{money(product.price)}</span>
              </span>
            </button>
          </li>
        })}
      </ul>}
    </section>
  )
})

function TilePhoto({ image, className, children }: { image?: string | null; className?: string; children?: ReactNode }) {
  return <span className={cn('relative block aspect-[4/3] w-full shrink-0 overflow-hidden bg-muted', className)}>
    {image
      ? <img src={image} alt="" width={320} height={240} loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />
      : <span className="grid size-full place-items-center text-muted-foreground" aria-hidden="true"><UtensilsCrossed className="size-8" /></span>}
    {children}
  </span>
}
