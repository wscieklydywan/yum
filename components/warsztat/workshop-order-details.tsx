import { useState } from 'react'
import { BadgePercent, Bike, Check, ChevronRight, CircleCheck, Clock3, Copy, Crown, Eye, MapPin, HandCoins, PackageCheck, Pencil, Phone, Plus, RotateCcw, ShoppingBag, Store, Trash2, TriangleAlert, Undo2, UserRound, Wallet, X } from 'lucide-react'
import { paidLabel } from './workshop-payment-dialog'
import { formatMoney, paymentLabels, type PaymentMethod } from '@/lib/fiscal-receipt'
import { hasPendingReceipt, hasRefundableItems, hasUnbilledItems, isDeliveryFailed, isInDelivery, isOrderPaid, isPaidOnline, orderSources, orderTypeLabel, orderTypeMeta, receiptedQuantity, splitOrderNote, statusLabels, type KitchenOrder, type OrderAction } from './order-data'
import { OrderNoteBlock, PreferredPaymentHint, StationChip, type OrderPermissions } from './workshop-order-card'
import { Button } from '@/components/ui/button'
import { OrderTimer, elapsedSeconds, formatElapsed } from './order-timer'
import { ScheduledCountdown, scheduledLabel } from './scheduled-countdown'
import { useNow } from './use-now'
import { useRestaurantStatus } from '@/lib/use-restaurant-status'
import { isFinishedOrderLocked } from '@/lib/business-day'
import { usePosnetConfigured } from './workshop-daily-fiscal-report'
import { SourceMark } from './source-mark'
import { ClubCustomerDialog, ClubTierBadge, prefetchClubCustomer } from './workshop-club-customer-dialog'

const formatTime = (value?: string) => value ? new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }) : ''

const methodLabel = (value?: string) => value && value in paymentLabels ? paymentLabels[value as PaymentMethod] : null
const zl = (grosze: number) => `${formatMoney(grosze)} zł`

function PaymentSummary({ order }: { order: KitchenOrder }) {
  const total = Math.round((order.total ?? 0) * 100)
  const paid = isOrderPaid(order)
  const method = methodLabel(order.paymentMethod) ?? (isPaidOnline(order) ? paymentLabels.transfer : paid ? null : methodLabel(order.preferredPayment))
  const receiptMethod = methodLabel(order.receiptPaymentMethod)
  const cash = paid && order.paymentMethod === 'cash' && typeof order.cashReceived === 'number' ? order.cashReceived : null
  const detailRows: [string, string, string?][] = [
    [paid ? 'Forma płatności' : 'Deklarowana płatność', method ?? (paid ? 'Opłacone' : 'Brak')],
  ]
  if (cash !== null) detailRows.push(['Gotówka od klienta', zl(cash)], ['Reszta', zl(Math.max(0, cash - total))])
  if (paid && order.paidAt) detailRows.push(['Opłacono o', formatTime(order.paidAt)])
  if (receiptMethod) detailRows.push(['Paragon jako', receiptMethod, receiptMethod !== method && paid ? 'text-amber-700' : undefined])

  const { perks } = splitOrderNote(order.note)
  const discount = Math.round((order.discount ?? 0) * 100)
  const subtotal = Math.round(order.items.filter((item) => !item.cancelled).reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0) * 100)
  const deliveryFee = Math.round((order.deliveryFee ?? 0) * 100)
  const freeItems = order.items.filter((item) => !item.cancelled && item.unitPrice === 0 && !item.packaging)

  const breakdown = (order.discountBreakdown ?? []).map((entry) => ({ ...entry, grosze: Math.round(entry.amount * 100) })).filter((entry) => entry.grosze > 0)
  const listed = breakdown.reduce((sum, entry) => sum + entry.grosze, 0)
  // Older orders only carry a total discount and text perks – show the rest as one line.
  const unlisted = Math.max(0, discount - listed)
  const textPerks = breakdown.length ? [] : perks
  const showBreakdown = discount > 0 || deliveryFee > 0 || freeItems.length > 0

  return <section aria-label="Płatność" className="border-t border-[#f0ece7] py-3">
    <div className="overflow-hidden rounded-xl border border-[#ebe5de] bg-white text-[13px] text-[#3a3431]">
      <header className="flex items-center justify-between gap-2 px-3 pt-2.5">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#716962]"><Wallet className="size-3.5" aria-hidden="true" />Płatność</h3>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${paid ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
          {paid ? <Check className="size-3" aria-hidden="true" /> : <Clock3 className="size-3" aria-hidden="true" />}
          {paid ? 'Opłacone' : 'Nieopłacone'}
        </span>
      </header>

      <dl className="px-3 pb-2.5 pt-2 tabular-nums">
        {showBreakdown && <div className="mb-1.5 flex flex-col gap-0.5 text-xs">
          <div className="flex justify-between text-[#857c74]"><dt>Suma pozycji</dt><dd>{zl(subtotal)}</dd></div>
          {breakdown.map((entry, index) => {
            const EntryIcon = entry.kind === 'tier' ? Crown : BadgePercent
            return <div key={`${entry.kind}-${index}`} className="flex items-baseline justify-between gap-3 text-emerald-700">
              <dt className="flex min-w-0 items-center gap-1"><EntryIcon className={`size-3 shrink-0 ${entry.kind === 'tier' ? 'text-amber-600' : ''}`} aria-hidden="true" /><span className="truncate">{entry.label}</span></dt>
              <dd className="shrink-0 font-semibold">−{zl(entry.grosze)}</dd>
            </div>
          })}
          {unlisted > 0 && <div className="flex items-baseline justify-between gap-3 text-emerald-700">
            <dt className="flex min-w-0 items-center gap-1"><BadgePercent className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{textPerks.length ? textPerks.join(', ').replace(/Rabat statusowy/gi, 'Rabat klubowy') : 'Rabat'}</span></dt>
            <dd className="shrink-0 font-semibold">−{zl(unlisted)}</dd>
          </div>}
          {freeItems.map((item, index) => <div key={item.id ?? `free-${index}`} className="flex items-baseline justify-between gap-3 text-emerald-700">
            <dt className="flex min-w-0 items-center gap-1"><CircleCheck className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{item.quantity}× {item.name}</span></dt>
            <dd className="shrink-0 font-semibold">gratis</dd>
          </div>)}
          {deliveryFee > 0 && <div className="flex justify-between text-[#857c74]"><dt>Dostawa</dt><dd>+{zl(deliveryFee)}</dd></div>}
        </div>}
        {!showBreakdown && textPerks.length > 0 && <p className="mb-1.5 truncate text-[11px] text-emerald-700">{textPerks.join(' · ')}</p>}
        <div className={`flex items-baseline justify-between gap-3 ${showBreakdown ? 'border-t border-dashed border-[#e6ddd3] pt-1.5' : ''}`}>
          <dt className="font-semibold text-[#171514]">Do zapłaty</dt>
          <dd className="text-lg font-extrabold leading-tight text-[#171514]">{zl(total)}</dd>
        </div>
        {discount > 0 && <p className="text-right text-[11px] font-medium text-emerald-700">Klient oszczędził {zl(discount)}</p>}
      </dl>

      <dl className="flex flex-col gap-0.5 border-t border-[#f2ede7] bg-[#faf8f5] px-3 py-2 text-xs">
        {detailRows.map(([label, value, tone]) => <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-[#857c74]">{label}</dt>
          <dd className={`text-right font-semibold ${tone ?? 'text-[#3a3431]'}`}>{value}</dd>
        </div>)}
      </dl>
    </div>
    {paid && receiptMethod && method && receiptMethod !== method && <p className="mt-1.5 text-xs text-amber-800">Klient zapłacił inaczej niż na paragonie — w rozliczeniu liczy się {method}.</p>}
  </section>
}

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
}

export function WorkshopOrderDetails({ order, permissions, onClose, onAction, onCancelOrder, onEditItem, onRefund, onSettle, onDelete, scrollWhole = false, previewTab = false }: WorkshopOrderDetailsProps) {
  const now = useNow()
  const [clubOpen, setClubOpen] = useState(false)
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

  return (
    <div className={`type-${typeMeta.tone} flex flex-col ${scrollWhole ? '' : 'max-h-full min-h-0'}`}>
    {previewTab && <span className="selected-tab inline-flex items-center gap-1 self-start rounded-t-md px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase leading-none tracking-wider md:text-[11px]"><Eye className="size-3" aria-hidden="true" />Podgląd</span>}
    <section aria-label={`Szczegóły zamówienia ${order.id}, ${typeMeta.short}`} className={`flex flex-col rounded-2xl ${previewTab ? 'rounded-tl-none' : ''} ${scrollWhole ? '' : 'max-h-full min-h-0 overflow-hidden'} border border-[#e9e3dc] bg-[#fffdfa] shadow-[0_8px_28px_rgba(33,25,20,0.06)]`}>
      <div className="type-band h-1.5 shrink-0" aria-hidden="true" />
      <div className="flex items-center justify-between gap-3 border-b border-[#f0ece7] px-4 py-4 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h2 className="text-[26px] font-black tracking-tight text-[#171514]">{order.id}</h2>
          <span className="type-soft inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold uppercase tracking-wide">
            <TypeIcon className="size-4" aria-hidden="true" />{orderTypeLabel(order, typeMeta.short)}
          </span>
          {sourceMeta && <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#e9e3dc] bg-white pl-1 pr-2.5 text-[11px] font-bold text-[#25211f]">
            <SourceMark source={sourceKey} decorative className="size-6" />{sourceMeta.label}
          </span>}
        </div>
        {onClose && <button type="button" onClick={onClose} aria-label="Zamknij szczegóły" className="grid size-9 shrink-0 place-items-center rounded-full text-[#625b55] transition-colors hover:bg-[#f2eee9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:size-12"><X className="size-5 md:size-7" aria-hidden="true" /></button>}
      </div>

      <div className={`px-4 sm:px-5 ${scrollWhole ? '' : 'min-h-0 flex-1 overflow-y-auto overscroll-contain'}`}>
        <div className="flex items-center justify-between border-b border-[#f0ece7] py-3.5 text-[12px]">
          <span className="flex items-center gap-2 font-medium text-[#25211f]"><Clock3 className="size-[17px] text-[#5f5954]" aria-hidden="true" />Złożono o {order.created}</span>
          <span className="text-[11px] text-[#817871]">{order.receivedAt ? new Date(order.receivedAt).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' }) : '—'}</span>
        </div>
        {isActive ? <div className="flex flex-col gap-2 border-b border-border py-3.5">
          <ScheduledCountdown order={order} variant="large" />
          <OrderTimer order={order} />
          <OrderNoteBlock note={order.note} show="remarks" large />
          <p className="text-xs text-muted-foreground">{statusLabels[order.status]} · {order.status === 'ready' ? `gotowe od ${formatElapsed(elapsedSeconds(order.readyAt, now))}` : order.scheduledFor ? `na godzinę ${scheduledLabel(order.scheduledFor, now)}` : 'jak najszybciej'}</p>
        </div> : <div className={`my-3.5 rounded-xl px-3 py-2.5 text-[12px] leading-relaxed ${order.status === 'cancelled' ? 'bg-red-50 text-red-800' : 'bg-[#f5f2ee] text-[#4a443f]'}`}>
          <p className="font-bold">{statusLabels[order.status]}{formatTime(order.status === 'cancelled' ? order.cancelledAt : order.handedOffAt) && ` o ${formatTime(order.status === 'cancelled' ? order.cancelledAt : order.handedOffAt)}`}</p>
          {order.status === 'cancelled' && order.cancelReason && <p>Powód: {order.cancelReason}</p>}
          {order.status === 'handed_off' && unbilled && <p className="text-amber-800">Wydano bez pełnego paragonu fiskalnego.</p>}
        </div>}
        {!isActive && <OrderNoteBlock note={order.note} show="remarks" large className="mb-3.5" />}

        {isDelivery && order.address && (
          <div className="my-3.5 flex items-center gap-3 rounded-xl bg-[#f5f2ee] p-3">
            <MapPin className="size-5 shrink-0 text-[#262220]" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-[12px] leading-relaxed">
              <p className="truncate font-medium text-[#25211f]">{order.address}</p>
              <p className="text-[#756d66]">{order.postcode}</p>
            </div>
            <button type="button" aria-label="Kopiuj adres" onClick={() => { void navigator.clipboard?.writeText(`${order.address}, ${order.postcode}`) }} className="grid size-9 shrink-0 place-items-center rounded-lg text-[#514a45] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><Copy className="size-4" aria-hidden="true" /></button>
          </div>
        )}

        <div className={`flex items-center gap-3 border-b border-[#f0ece7] py-3.5 ${isWalkIn ? 'type-soft my-3.5 rounded-xl border-b-0 px-3' : ''}`}>
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${isWalkIn ? 'type-badge' : 'bg-[#f3f0ec] text-[#262220]'}`}>{isWalkIn ? <UserRound className="size-[18px]" aria-hidden="true" /> : <Phone className="size-[18px]" aria-hidden="true" />}</span>
          <div className="min-w-0 flex-1">
            {order.customerId ? <button type="button" onPointerEnter={() => prefetchClubCustomer(order.customerId!)} onPointerDown={() => prefetchClubCustomer(order.customerId!)} onFocus={() => prefetchClubCustomer(order.customerId!)} onClick={() => setClubOpen(true)} aria-label={`Pokaż konto Yummy Club: ${order.customer}`} className="group flex max-w-full items-center gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <span className="truncate text-[13px] font-bold text-[#24201e] underline decoration-dotted underline-offset-2 group-hover:text-primary">{order.customer}</span>
              <ClubTierBadge tier={order.customerTier} />
              <ChevronRight className="size-4 shrink-0 text-[#8d8780] group-hover:text-primary" aria-hidden="true" />
            </button> : <p className="truncate text-[13px] font-bold text-[#24201e]">{order.customer}</p>}
            {order.phone ? <a href={`tel:${order.phone.replaceAll(' ', '')}`} className="text-[11px] text-[#716962] hover:text-primary">{order.phone}</a> : isDelivery && <span className="text-[11px] font-semibold text-amber-800">Brak telefonu do klienta</span>}
          </div>
          {order.phone && <a href={`tel:${order.phone.replaceAll(' ', '')}`} aria-label={`Zadzwoń do ${order.customer}`} className="grid size-9 place-items-center rounded-full text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><Phone className="size-[18px]" aria-hidden="true" /></a>}
        </div>
        {order.customerId && <ClubCustomerDialog customerId={order.customerId} name={order.customer} tier={order.customerTier} open={clubOpen} onOpenChange={setClubOpen} />}

        <ul className="divide-y divide-[#f0ece7]">
          {order.items.map((item, index) => (
            <li key={item.id ?? `${item.name}-${index}`} className={`flex gap-3 py-3.5 text-[13px] ${item.cancelled ? 'opacity-50' : ''}`}>
              <span className="w-6 shrink-0 font-semibold tabular-nums text-[#25211f]">{item.quantity}×</span>
              <div className="min-w-0 flex-1">
                <p className={`font-bold text-[#25211f] ${item.cancelled ? 'line-through' : ''}`}>{item.name}</p>
                {item.options && <p className="mt-0.5 text-[11px] leading-relaxed text-[#716962]">{item.options}</p>}
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] font-semibold">
                  {item.unitPrice !== undefined && <span className="text-[#716962] tabular-nums">{(item.unitPrice * item.quantity).toFixed(2).replace('.', ',')} zł</span>}
                  {item.added && <span className="text-primary">Dodane później</span>}
                  {receiptedQuantity(item) > 0 && <span className="text-emerald-700">Na paragonie: {receiptedQuantity(item)}</span>}
                  {(item.refunded ?? 0) > 0 && <span className="text-red-700">Zwrot: {item.refunded}</span>}
                </p>
                {item.problem && <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-destructive"><TriangleAlert className="size-3" aria-hidden="true" />{item.problem}</p>}
                {item.cancelled && <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">Anulowana</p>}
              </div>
              <span className="flex shrink-0 flex-col items-end gap-1"><StationChip station={item.station ?? 'kitchen'} />{item.done && !item.cancelled && <span className="flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700"><Check className="size-3" aria-hidden="true" />gotowe</span>}</span>
              {canEdit && !item.cancelled && <button type="button" onClick={() => onEditItem(index)} aria-label={`Edytuj pozycję ${item.name}`} className="grid size-8 shrink-0 place-items-center rounded-lg border border-transparent text-[#625b55] transition-colors hover:border-[#e5ded6] hover:bg-[#f2eee9] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:size-11"><Pencil className="size-4 md:size-5" aria-hidden="true" /></button>}
            </li>
          ))}
        </ul>
        {canEdit && <button type="button" onClick={() => onEditItem(null)} className="mb-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#d8d0c7] text-[12px] font-semibold text-[#514a45] transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><Plus className="size-4" aria-hidden="true" />Dodaj pozycję</button>}

        <PaymentSummary order={order} />
      </div>

      <div className="flex flex-col gap-2 border-t border-[#eee8e2] bg-[#fffdfa] p-4 sm:p-5">
        <div className="flex gap-2">
          {onSettle && order.status !== 'cancelled' && (hasPendingReceipt(order)
            ? <button type="button" onClick={onSettle} className="flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"><RotateCcw className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">Paragon niewydrukowany · ponów</span></button>
            : paid && !unbilled
            ? <button type="button" onClick={onSettle} className="flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><CircleCheck className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{paidLabel(order)}</span></button>
            : <div className="flex min-w-0 flex-1 flex-col">{!paid && order.preferredPayment && <PreferredPaymentHint method={order.preferredPayment} />}<Button className="w-full bg-[#201d1a] font-bold text-white hover:bg-[#3a3531] focus-visible:ring-[#201d1a]" onClick={onSettle}><HandCoins data-icon="inline-start" className="text-emerald-400" />Rozlicz</Button></div>)}
          {permissions.canManage && !dayLocked && order.status !== 'cancelled' && hasRefundableItems(order) && <Button variant="outline" className="flex-1 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={onRefund}><Undo2 data-icon="inline-start" />Zwrot</Button>}
        </div>
        {posnetConfigured !== null && <p className={`mb-1 text-center text-[10px] ${posnetConfigured ? 'text-emerald-700' : 'text-muted-foreground'}`}>{posnetConfigured ? 'Drukarka fiskalna: podłączona' : 'Drukarka fiskalna: niepodłączona'}</p>}
        {primary && <button type="button" onClick={() => onAction(primary.action)} className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[13px] font-bold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${primary.className}`}>
          <primary.icon className="size-[17px]" aria-hidden="true" />{primary.label}
        </button>}
        {permissions.canManage && isDelivery && order.status === 'ready' && <DeliveryDecisions order={order} onAction={onAction} />}
        {!isActive && dayLocked && permissions.canManage && <p className="text-center text-[11px] font-medium text-muted-foreground">Dzień pracy zamknięty – cofanie i zwroty są już niedostępne.</p>}
        {permissions.canManage && !dayLocked && order.status === 'cancelled' && <button type="button" onClick={() => onAction('restore_order')} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[13px] font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"><Undo2 className="size-[17px]" aria-hidden="true" />Przywróć zamówienie</button>}
        {permissions.canManage && !dayLocked && order.status === 'handed_off' && !anyReceipted && <button type="button" onClick={() => onAction('undo_hand_off')} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 text-[13px] font-bold text-amber-900 shadow-sm transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 md:h-12 md:text-[14px]"><Undo2 className="size-[18px]" aria-hidden="true" />Cofnij wydanie</button>}
        {onDelete && !isActive && <button type="button" onClick={onDelete} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white text-[13px] font-bold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"><Trash2 className="size-[17px]" aria-hidden="true" />Usuń zamówienie</button>}
        {permissions.canManage && isActive && <button type="button" onClick={onCancelOrder} className="h-11 w-full rounded-xl bg-red-600 text-[13px] font-bold text-white shadow-sm transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">Anuluj zamówienie</button>}
      </div>
    </section>
    </div>
  )
}

