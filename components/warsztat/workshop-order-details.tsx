import { useState } from 'react'
import { BadgePercent, Bike, Check, ChevronRight, CircleCheck, Clock3, Copy, Crown, Eye, FileCheck2, MapPin, HandCoins, PackageCheck, Pencil, Phone, Plus, RotateCcw, ShoppingBag, Store, Trash2, TriangleAlert, Undo2, UserRound, Wallet, X } from 'lucide-react'
import { paidLabel } from './workshop-payment-dialog'
import { formatMoney, paymentLabels, type PaymentMethod } from '@/lib/fiscal-receipt'
import { hasPendingReceipt, hasRefundableItems, hasUnbilledItems, isCateringOrder, isDeliveryFailed, isInDelivery, isOrderPaid, isPaidOnline, orderDisplayId, orderSources, orderTypeLabel, orderTypeMeta, receiptedQuantity, splitOrderNote, statusLabels, type KitchenOrder, type OrderAction } from './order-data'
import { OrderNoteBlock, PreferredPaymentHint, StationChip, type OrderPermissions } from './workshop-order-card'
import { Button } from '@/components/ui/button'
import { OrderTimer, elapsedSeconds, formatElapsed } from './order-timer'
import { ScheduledCountdown, scheduledLabel } from './scheduled-countdown'
import { useNow } from './use-now'
import { useRestaurantStatus } from '@/lib/use-restaurant-status'
import { isFinishedOrderLocked } from '@/lib/business-day'
import { formatPhone, phoneHref } from '@/lib/phone'
import { usePosnetConfigured } from './workshop-daily-fiscal-report'
import { SourceMark } from './source-mark'
import { WorkshopOrderReceipt } from './workshop-order-receipt'
import { OrderChatButton, OrderChatSnippet, useChatUnread, useOrderChatSummary } from '@/components/chat/order-chat'
import { StaffNoteBlock, StaffNoteButton } from './staff-note-block'
import { useStaffNotes } from './use-staff-notes'
import { ClubCustomerDialog, prefetchClubCustomer } from './workshop-club-customer-dialog'
import { CustomerKindBadge } from './customer-kind-badge'
import { KsefInvoiceDialog } from './ksef/ksef-invoice-dialog'
import { useKsefCanSend } from './ksef/use-ksef-alert-count'
import { buildKsefLinesFromOrder } from '@/lib/ksef-xml'
import type { KsefPaymentMethod } from '@/lib/ksef-types'

const formatTime = (value?: string) => value ? new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }) : ''

const methodLabel = (value?: string) => value && value in paymentLabels ? paymentLabels[value as PaymentMethod] : null
const zl = (grosze: number) => `${formatMoney(grosze)} zł`

/** Bar decides about a delivery from its details: emergency hand-off, pull back from the route, or resend after a failed drop. */
function DeliveryDecisions({ order, onAction }: { order: KitchenOrder; onAction: (action: OrderAction, value?: string) => void }) {
  const onRoute = isInDelivery(order)
  const failed = isDeliveryFailed(order)
  const status = onRoute ? `W trasie od ${formatTime(order.outForDeliveryAt)}` : failed ? 'Kierowca zgłosił brak odbioru' : 'Czeka na kierowcę'
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3">
      <p className="flex items-center gap-1.5 text-[12px] font-bold text-sky-900"><Bike className="size-4" aria-hidden="true" />{status}</p>
      {order.deliveryNote && <p className="rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">{order.deliveryNote}</p>}
      <div className="grid grid-cols-2 gap-2">
        {failed
          ? <button type="button" onClick={() => onAction('resolve_no_pickup')} className="col-span-2 flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#211e1b] text-[13px] font-bold text-white transition-colors hover:bg-[#3a3531] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#211e1b] focus-visible:ring-offset-2"><RotateCcw className="size-4" aria-hidden="true" />Wyślij ponownie</button>
          : <button type="button" onClick={() => onAction('hand_off', 'emergency')} className={`flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-[13px] font-bold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 ${onRoute ? '' : 'col-span-2'}`}><PackageCheck className="size-4" aria-hidden="true" />Wydaj awaryjnie</button>}
        {onRoute && <button type="button" onClick={() => onAction('return_delivery', 'Cofnięte przez bar')} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#d8d0c7] bg-white text-[13px] font-bold text-[#211e1b] transition-colors hover:bg-[#f5f2ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><Undo2 className="size-4" aria-hidden="true" />Cofnij na bar</button>}
      </div>
    </div>
  )
}

type WorkshopOrderDetailsProps = {
  order: KitchenOrder
  permissions: OrderPermissions
  onClose?: () => void
  onAction: (action: OrderAction, value?: string) => void
  onCancelOrder: () => void
  onEditItem: (index: number | null) => void
  onRefund: () => void
  onSettle?: () => void
  onDelete?: () => void
  scrollWhole?: boolean
  previewTab?: boolean
  fullscreenMobile?: boolean
}

/** Unread messages get a full-width banner so the bar notices them; the contact row always has the chat icon. */
function BarOrderChatBanner({ orderId }: { orderId: string }) {
  const { byOrder } = useChatUnread({ staff: true })
  const unread = byOrder.get(orderId)?.unread ?? 0
  if (!unread) return null
  return <div className="border-b border-[#f0ece7] py-3"><OrderChatButton orderId={orderId} unread={unread} label="Wiadomość od klienta" className="w-full" theme="driver" presentation="right" /></div>
}

function BarOrderChatIcon({ orderId, customer }: { orderId: string; customer: string }) {
  const { byOrder } = useChatUnread({ staff: true })
  return <OrderChatButton iconOnly orderId={orderId} unread={byOrder.get(orderId)?.unread ?? 0} label={`Napisz do ${customer || 'klienta'}`} theme="driver" presentation="right" />
}

function BarOrderChatSnippet({ orderId }: { orderId: string }) {
  const chat = useOrderChatSummary(orderId)
  return chat ? <OrderChatSnippet chat={chat} className="mt-1" /> : null
}

export function WorkshopOrderDetails({ order, permissions, onClose, onAction, onCancelOrder, onEditItem, onRefund, onSettle, onDelete, scrollWhole = false, previewTab = false, fullscreenMobile = false }: WorkshopOrderDetailsProps) {
  const now = useNow()
  const [clubOpen, setClubOpen] = useState(false)
  const [ksefOpen, setKsefOpen] = useState(false)
  const ksefCanSend = useKsefCanSend(ksefOpen)
  const [noteEditing, setNoteEditing] = useState(false)

  const openKsefDialog = () => setKsefOpen(true)
  const canNote = Boolean(order.databaseId) && (permissions.canManage || permissions.canKitchen)
  const { data: staffNotes } = useStaffNotes()
  const hasNote = Boolean(order.databaseId && staffNotes?.[order.databaseId])
  const [addressCopied, setAddressCopied] = useState(false)
  const copyAddress = () => {
    void navigator.clipboard?.writeText([order.address, order.postcode].filter(Boolean).join(', ')).then(() => {
      setAddressCopied(true)
      setTimeout(() => setAddressCopied(false), 1500)
    })
  }
  const posnetConfigured = usePosnetConfigured()
  const isActive = ['new', 'preparing', 'ready'].includes(order.status)
  const canEdit = permissions.canManage && isActive
  const unbilled = hasUnbilledItems(order)
  const anyReceipted = order.items.some((item) => receiptedQuantity(item) > 0)
  const isDelivery = order.type === 'Dostawa'
  const isWalkIn = order.type === 'Na miejscu'
  const TypeIcon = isDelivery ? Bike : isWalkIn ? Store : ShoppingBag
  const typeMeta = orderTypeMeta[order.type]
  const sourceKey = order.source ?? 'yummy'
  const sourceMeta = sourceKey !== 'own' ? orderSources[sourceKey] : null
  const primary = order.status === 'new' && permissions.canManage
    ? { action: 'accept' as const, label: 'Akceptuj zamówienie', icon: Check, className: 'bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-primary' }
    : order.status === 'ready' && permissions.canHandOff && !isDelivery
      ? { action: 'hand_off' as const, label: 'Wydane', icon: PackageCheck, className: 'bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-emerald-600' }
      : null

  const paid = isOrderPaid(order)
  const { status: restaurant } = useRestaurantStatus({ realtime: true })
  const finishedAt = order.status === 'handed_off' ? order.handedOffAt : order.status === 'cancelled' ? order.cancelledAt : undefined
  // Finished orders from a closed working day are locked – no undo, restore or refund.
  const dayLocked = !isActive && (!restaurant || isFinishedOrderLocked(restaurant, finishedAt))
  const placedDate = order.receivedAt ? new Date(order.receivedAt).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' }) : ''
  const placedCaption = `Złożono o ${order.created}${placedDate ? ` · ${placedDate}` : ''}`
  const displayId = orderDisplayId(order)

  return (
    <div className={`type-${typeMeta.tone} flex flex-col ${scrollWhole ? '' : fullscreenMobile ? 'h-full min-h-0 md:h-auto md:max-h-full' : 'max-h-full min-h-0'}`}>
    {previewTab && <span className="selected-tab inline-flex items-center gap-1 self-start rounded-t-md px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase leading-none tracking-wider md:text-[11px]"><Eye className="size-3" aria-hidden="true" />Podgląd</span>}
    <section aria-label={`Szczegóły zamówienia ${displayId}, ${typeMeta.short}`} className={`flex flex-col bg-[#fffdfa] ${fullscreenMobile ? 'h-full rounded-none border-0 shadow-none md:h-auto md:rounded-2xl md:border md:border-[#e9e3dc] md:shadow-[0_8px_28px_rgba(33,25,20,0.06)]' : `rounded-2xl border border-[#e9e3dc] shadow-[0_8px_28px_rgba(33,25,20,0.06)] ${previewTab ? 'rounded-tl-none' : ''}`} ${scrollWhole ? '' : 'max-h-full min-h-0 overflow-hidden'}`}>
      <div className="type-band h-1.5 shrink-0" aria-hidden="true" />
      <div className={`flex items-center justify-between gap-3 border-b border-[#f0ece7] px-4 py-4 sm:px-5 ${fullscreenMobile ? 'pt-[max(env(safe-area-inset-top),0.875rem)] md:pt-4' : ''}`}>
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h2 className="text-[26px] font-black tracking-tight text-[#171514]">{displayId}</h2>
          <span className="type-soft inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold uppercase tracking-wide">
            <TypeIcon className="size-4" aria-hidden="true" />{orderTypeLabel(order, typeMeta.short)}
          </span>
          {isCateringOrder(order) && (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1f1c19] px-2.5 text-[11px] font-black uppercase tracking-wide text-amber-300">
              <PackageCheck className="size-3.5" aria-hidden="true" />
              Katering
            </span>
          )}
          {!isCateringOrder(order) && sourceMeta && <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#e9e3dc] bg-white pl-1 pr-2.5 text-[11px] font-bold text-[#25211f]">
            <SourceMark source={sourceKey} decorative className="size-6" />{sourceMeta.label}
          </span>}
          {canNote && <StaffNoteButton orderId={order.databaseId} orderLabel={order.id} onClick={() => setNoteEditing(true)} />}
        </div>
        {onClose && <button type="button" onClick={onClose} aria-label="Zamknij szczegóły" className="grid size-9 shrink-0 place-items-center rounded-full text-[#625b55] transition-colors hover:bg-[#f2eee9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:size-12"><X className="size-5 md:size-7" aria-hidden="true" /></button>}
      </div>

      <div className={`px-4 sm:px-5 ${scrollWhole ? '' : 'min-h-0 flex-1 overflow-y-auto overscroll-contain'}`}>
        {isActive ? <div className="flex flex-col gap-2.5 border-b border-border py-3.5">
          <div className="flex flex-col gap-1">
            <OrderTimer order={order} large />
            <p className="px-1 text-[12px] font-medium leading-snug text-[#756d66]"><span className="font-bold text-[#24201e]">{statusLabels[order.status]}{order.status === 'ready' ? ` ${formatElapsed(elapsedSeconds(order.readyAt, now))}` : ''}</span> · {placedCaption}</p>
          </div>
          <ScheduledCountdown order={order} variant="large" />
          <OrderNoteBlock note={order.note} show="remarks" large />
        </div> : <div className={`my-3.5 rounded-xl px-3 py-2.5 text-[12px] leading-relaxed ${order.status === 'cancelled' ? 'bg-red-50 text-red-800' : 'bg-[#f5f2ee] text-[#4a443f]'}`}>
          <p className="font-bold">{statusLabels[order.status]}{formatTime(order.status === 'cancelled' ? order.cancelledAt : order.handedOffAt) && ` o ${formatTime(order.status === 'cancelled' ? order.cancelledAt : order.handedOffAt)}`}</p>
          <p className="opacity-80">{placedCaption}</p>
          {order.status === 'cancelled' && order.cancelReason && <p>Powód: {order.cancelReason}</p>}
          {order.status === 'handed_off' && unbilled && <p className="text-amber-800">Wydano bez pełnego paragonu fiskalnego.</p>}
        </div>}
        {order.databaseId && <div className={noteEditing || hasNote ? 'pt-3.5' : ''}><StaffNoteBlock orderId={order.databaseId} orderLabel={order.id} canEdit={canNote} editing={noteEditing} onEditingChange={setNoteEditing} /></div>}
        {order.databaseId && <BarOrderChatBanner orderId={order.databaseId} />}
        {!isActive && <OrderNoteBlock note={order.note} show="remarks" large className="mb-3.5" />}

        <dl aria-label="Dane klienta" className="mt-3.5 flex flex-col divide-y divide-dashed divide-[#ebe5de] border-y border-[#ebe5de]">
          <div className="flex min-h-10 items-center gap-3 py-2">
            <dt className="w-14 shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#a39b94]">Klient</dt>
            <dd className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
              <div className="min-w-0 flex-1">
              {order.customerId ? <button type="button" onPointerEnter={() => prefetchClubCustomer(order.customerId!)} onPointerDown={() => prefetchClubCustomer(order.customerId!)} onFocus={() => prefetchClubCustomer(order.customerId!)} onClick={() => setClubOpen(true)} aria-label={`Pokaż konto Yummy Club: ${order.customer}`} className="group flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <span className="min-w-0 break-words text-[14px] font-bold leading-tight text-[#24201e] group-hover:text-primary">{order.customer}</span>
                <span className="inline-flex shrink-0 items-center gap-0.5"><CustomerKindBadge order={order} /><ChevronRight className="size-3.5 text-[#a39b94] group-hover:text-primary" aria-hidden="true" /></span>
              </button> : <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1"><span className="break-words text-[14px] font-bold leading-tight text-[#24201e]">{order.customer}</span><CustomerKindBadge order={order} /></p>}
              </div>
              {order.databaseId && (sourceKey === 'yummy' || sourceKey === 'app') && <BarOrderChatIcon orderId={order.databaseId} customer={order.customer} />}
              </div>
              {order.databaseId && <BarOrderChatSnippet orderId={order.databaseId} />}
            </dd>
          </div>
          <div className="flex min-h-10 items-center gap-3 py-1.5">
            <dt className="w-14 shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#a39b94]">Telefon</dt>
            <dd className="flex min-w-0 flex-1 items-center justify-between gap-2">
              {order.phone ? <span className="text-[13px] font-semibold tabular-nums tracking-wide text-[#2c2724]">{formatPhone(order.phone)}</span> : <span className={`text-[12px] font-medium ${isDelivery ? 'text-amber-700' : 'text-[#8d8780]'}`}>Brak telefonu</span>}
              <span className="flex shrink-0 items-center gap-2">
              {order.phone && <a href={phoneHref(order.phone)} aria-label={`Zadzwoń do ${order.customer}: ${formatPhone(order.phone)}`} title="Zadzwoń" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-emerald-50 transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"><Phone className="size-3.5" aria-hidden="true" /></a>}
              </span>
            </dd>
          </div>
          {isDelivery && order.address && <div className="flex min-h-10 items-start gap-3 py-2">
            <dt className="w-14 shrink-0 pt-0.5 text-[10px] font-bold uppercase leading-4 tracking-wider text-[#a39b94]">Adres</dt>
            <dd className="flex min-w-0 flex-1 items-start justify-between gap-2">
              <p className="min-w-0 break-words text-[13px] font-medium leading-snug text-[#2c2724]">
                {order.address}
                {(order.postcode || order.distanceKm != null) && (
                  <span className="block text-[11px] font-normal text-[#8a817a] tabular-nums">
                    {[
                      order.postcode,
                      order.distanceKm != null ? `${order.distanceKm.toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km` : null,
                    ].filter(Boolean).join(' · ')}
                  </span>
                )}
              </p>
              <button type="button" onClick={copyAddress} aria-label={addressCopied ? 'Adres skopiowany' : `Kopiuj adres: ${order.address}`} title="Kopiuj adres" className={`-mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${addressCopied ? 'bg-emerald-50 text-emerald-700' : 'text-[#9a928b] hover:bg-[#f2eee9] hover:text-[#4a443f]'}`}>
                {addressCopied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
              </button>
              <span className="sr-only" aria-live="polite">{addressCopied ? 'Skopiowano adres' : ''}</span>
            </dd>
          </div>}
        </dl>
        {order.customerId && <ClubCustomerDialog customerId={order.customerId} name={order.customer} tier={order.customerTier} open={clubOpen} onOpenChange={setClubOpen} />}

        <WorkshopOrderReceipt order={order} onEdit={canEdit ? () => onEditItem(null) : undefined} />
      </div>

      <div className={`flex flex-col gap-2 border-t border-[#eee8e2] bg-[#fffdfa] p-4 sm:p-5 ${fullscreenMobile ? 'pb-[max(env(safe-area-inset-bottom),1rem)] md:pb-4' : ''}`}>
        <div className="flex gap-2">
          {onSettle && order.status !== 'cancelled' && (hasPendingReceipt(order)
            ? <button type="button" onClick={onSettle} className="flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"><RotateCcw className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">Paragon niewydrukowany · ponów</span></button>
            : paid && order.ksefInvoiceNumber && !anyReceipted
            ? <button type="button" onClick={onSettle} className="flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><FileCheck2 className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{paidLabel(order)} · {order.ksefInvoiceNumber}</span></button>
            : paid && !unbilled
            ? <button type="button" onClick={onSettle} className="flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><CircleCheck className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{paidLabel(order)}{order.ksefInvoiceNumber ? ` · ${order.ksefInvoiceNumber}` : ''}</span></button>
            : <div className="flex min-w-0 flex-1 flex-col">{!paid && order.preferredPayment && <PreferredPaymentHint method={order.preferredPayment} />}<Button className="w-full bg-[#201d1a] font-bold text-white hover:bg-[#3a3531] focus-visible:ring-[#201d1a]" onClick={onSettle}><HandCoins data-icon="inline-start" className="text-emerald-400" />Rozlicz</Button></div>)}
          {permissions.canManage && !dayLocked && order.status !== 'cancelled' && (hasRefundableItems(order) || Boolean(order.ksefInvoiceNumber && order.items.some((i) => !i.cancelled && (i.unitPrice ?? 0) > 0 && Math.max(0, i.quantity - (i.refunded ?? 0)) > 0))) && <Button variant="outline" className="flex-1 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={onRefund}><Undo2 data-icon="inline-start" />Zwrot</Button>}
        </div>
        {posnetConfigured !== null && <p className={`mb-1 text-center text-[10px] ${posnetConfigured ? 'text-emerald-700' : 'text-muted-foreground'}`}>{posnetConfigured ? 'Drukarka fiskalna: podłączona' : 'Drukarka fiskalna: niepodłączona'}</p>}
        {primary && <button type="button" onClick={() => onAction(primary.action)} className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[13px] font-bold shadow-sm transition-[background-color,transform] duration-75 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-reduce:transform-none ${primary.className}`}>
          <primary.icon className="size-[17px]" aria-hidden="true" />{primary.label}
        </button>}
        {order.status !== 'cancelled' && (order.ksefInvoiceNumber || (!anyReceipted && order.buyerInvoiceRequested)) && (
          <button
            type="button"
            onClick={openKsefDialog}
            className={order.ksefInvoiceNumber
              ? 'flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 text-[13px] font-bold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600'
              : 'flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 text-[13px] font-bold text-amber-950 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500'}
          >
            <FileCheck2 className={order.ksefInvoiceNumber ? 'size-4 text-emerald-600' : 'size-4 text-amber-700'} aria-hidden="true" />
            {order.ksefInvoiceNumber
              ? `Faktura ${order.ksefInvoiceNumber} w KSeF`
              : `Faktura KSeF (prośba klienta${order.buyerNip ? ` · NIP ${order.buyerNip}` : ''})`}
          </button>
        )}
        {permissions.canManage && isDelivery && order.status === 'ready' && <DeliveryDecisions order={order} onAction={onAction} />}
        {!isActive && dayLocked && permissions.canManage && <p className="text-center text-[11px] font-medium text-muted-foreground">Dzień pracy zamknięty – cofanie i zwroty są już niedostępne.</p>}
        {permissions.canManage && !dayLocked && order.status === 'cancelled' && <button type="button" onClick={() => onAction('restore_order')} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[13px] font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"><Undo2 className="size-[17px]" aria-hidden="true" />Przywróć zamówienie</button>}
        {permissions.canManage && !dayLocked && order.status === 'handed_off' && !anyReceipted && <button type="button" onClick={() => onAction('undo_hand_off')} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 text-[13px] font-bold text-amber-900 shadow-sm transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 md:h-12 md:text-[14px]"><Undo2 className="size-[18px]" aria-hidden="true" />Cofnij wydanie</button>}
        {onDelete && !isActive && <button type="button" onClick={onDelete} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white text-[13px] font-bold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"><Trash2 className="size-[17px]" aria-hidden="true" />Usuń zamówienie</button>}
        {permissions.canManage && isActive && <button type="button" onClick={onCancelOrder} className="h-11 w-full rounded-xl bg-red-600 text-[13px] font-bold text-white shadow-sm transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">Anuluj zamówienie</button>}
      </div>
      {ksefOpen && (
        <KsefInvoiceDialog
          open={ksefOpen}
          onOpenChange={setKsefOpen}
          canSendNow={Boolean(ksefCanSend)}
          initial={{
            orderId: order.databaseId ?? null,
            orderNumber: Number.parseInt(order.id.replace(/\D/g, ''), 10) || null,
            buyerNip: order.buyerNip ?? '',
            buyerName: order.buyerName ?? '',
            isReceiptInvoice: anyReceipted,
            markPaid: !paid,
            paymentMethod: (order.paymentMethod === 'cash' ? 'cash' : order.paymentMethod === 'transfer' ? 'transfer' : 'card') as KsefPaymentMethod,
            lines: buildKsefLinesFromOrder({
              items: order.items,
              discount: order.discount,
              deliveryFee: order.deliveryFee,
              paymentMethod: order.paymentMethod,
            }),
          }}
        />
      )}
    </section>
    </div>
  )
}

