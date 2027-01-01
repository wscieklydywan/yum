'use client'

import { memo, useEffect, useMemo, useState } from 'react'
import { paymentLabels } from '@/lib/fiscal-receipt'
import { useCollapsedOrder } from './use-collapsed-orders'
import { Banknote, Bike, Check, ChefHat, ChevronsDownUp, ChevronsUpDown, CircleCheck, CreditCard, Eye, HandCoins, Hourglass, Layers, Loader2, MapPin, PackageCheck, Pencil, Printer, RotateCcw, ShoppingBag, Store, TriangleAlert, Undo2, UserX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatPrice } from '@/lib/menu'
import { cn } from '@/lib/utils'
import { paidLabel } from './workshop-payment-dialog'
import { formatItem, groupBySet, isCateringOrder, isCustomerCancelled, isDeliveryFailed, orderDisplayId, receiptedQuantity, type SetGroup, hasPendingReceipt, hasUnbilledItems, isOrderPaid, orderProblems, orderSources, orderTypeLabel, orderTypeMeta, pendingItems, splitOrderNote, stationLabels, stationProgress, type KitchenOrder, type OrderAction, type Station } from './order-data'
import { OrderTimer } from './order-timer'
import { useFailedHere } from './use-document-printer'
import { RECEIPT_PRINTING_WINDOW_MS } from './order-data'
import { hasSourceMark, SourceMark } from './source-mark'
import { ScheduledCountdown } from './scheduled-countdown'
import { CustomerViewPreview } from './customer-view-preview'
import { StaffNoteBlock } from './staff-note-block'
import { OrderChatSnippet, useOrderChatSummary } from '@/components/chat/order-chat'

function CardChatSnippet({ orderId }: { orderId?: string }) {
  const chat = useOrderChatSummary(orderId)
  return chat ? <OrderChatSnippet chat={chat} /> : null
}

/** True while some device is printing this order's receipt; after the window (or a failure here) the card offers „Ponów”. */
function useReceiptPrinting(order: KitchenOrder) {
  const failedHere = useFailedHere(order.pendingReceiptId)
  const startedAt = order.pendingReceiptId && order.pendingReceiptAt ? Date.parse(order.pendingReceiptAt) : NaN
  const [now, setNow] = useState(() => Date.now())
  const remaining = Number.isFinite(startedAt) ? startedAt + RECEIPT_PRINTING_WINDOW_MS - now : 0
  useEffect(() => {
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), remaining + 50)
    return () => window.clearTimeout(timer)
  }, [remaining])
  useEffect(() => { setNow(Date.now()) }, [startedAt])
  return remaining > 0 && !failedHere
}

export type OrderPermissions = { canManage: boolean; canHandOff: boolean; canKitchen: boolean }

type WorkshopOrderCardProps = {
  order: KitchenOrder
  selected: boolean
  permissions: OrderPermissions
  onSelect: (order: KitchenOrder) => void
  onSettle: (order: KitchenOrder) => void
  onAction: (order: KitchenOrder, action: OrderAction, index?: number, value?: string) => void
  onCancelOrder: (order: KitchenOrder) => void
  onEdit?: (order: KitchenOrder) => void
  onAckCancel?: (order: KitchenOrder) => void
  onRestoreCancelled?: (order: KitchenOrder) => void
  /** True when this device itself closed the settle dialog without paying, so we don't claim it's open elsewhere. */
  closedLocally?: boolean
}

/** Greyed-out card for an order the customer cancelled – stays until the station confirms it has seen it. */
export function CustomerCancelledCard({ order, canRestore, onAck, onRestore, compact = false }: { order: KitchenOrder; canRestore: boolean; onAck: () => void; onRestore: () => void; compact?: boolean }) {
  const displayId = orderDisplayId(order)
  return <article aria-label={`Zamówienie ${displayId} anulowane przez klienta`} className="relative overflow-hidden rounded-xl border border-dashed border-[#cfc7be] bg-[#ebe7e2] text-[#6f6862]">
    <div aria-hidden="true" className="pointer-events-none select-none p-3.5 opacity-40 grayscale md:p-4">
      <p className="text-base font-extrabold tracking-tight line-through md:text-lg">{displayId}</p>
      <p className="truncate text-[12px]">{order.customer} · {order.type}</p>
      {!compact && <ul className="mt-2 space-y-0.5 text-[12px]">{order.items.slice(0, 3).map((item, index) => <li key={index} className="truncate">{item.quantity}× {item.name}</li>)}</ul>}
    </div>
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#ebe7e2]/75 px-4 text-center">
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-[#3d3833] md:text-sm"><X className="size-4 text-destructive" aria-hidden="true" />Klient anulował zamówienie</p>
      <p className="text-[11px] text-[#7d756e]">{displayId} · {order.customer}</p>
      <Button size="sm" onClick={onAck} className="mt-1 h-9 min-w-32 bg-[#211e1b] text-white hover:bg-[#211e1b]/90">Rozumiem</Button>
    </div>
    {canRestore && <button type="button" onClick={onRestore} aria-label={`Przywróć zamówienie ${displayId} jako aktywne`} title="Przywróć zamówienie"
      className="absolute right-2 top-2 grid size-7 place-items-center rounded-md border border-[#d6cec5] bg-white/80 text-[#6f6862] transition-colors hover:text-[#211e1b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Undo2 className="size-3.5" aria-hidden="true" />
    </button>}
  </article>
}

/** Greyed-out card: the driver came back because the customer did not pick up. The bar decides what happens next. */
export function DeliveryFailedCard({ order, canDecide, onResend, onCancel, onSelect }: { order: KitchenOrder; canDecide: boolean; onResend: () => void; onCancel: () => void; onSelect: () => void }) {
  const displayId = orderDisplayId(order)
  const reportedAt = order.deliveryFailedAt ? new Date(order.deliveryFailedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : null
  return <article aria-label={`Zamówienie ${displayId}: kierowca zgłosił brak odbioru`} className="relative overflow-hidden rounded-xl border-2 border-dashed border-amber-400 bg-[#ebe7e2] text-[#6f6862]">
    <div aria-hidden="true" className="pointer-events-none select-none p-3.5 opacity-40 grayscale md:p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-base font-extrabold tracking-tight md:text-lg">{displayId}</p>
        <p className="text-sm font-extrabold tabular-nums">{formatPrice(order.total ?? 0)}</p>
      </div>
      <p className="truncate text-[12px]">{order.customer} · {order.address ?? order.type}</p>
      <ul className="mt-2 space-y-0.5 text-[12px]">{order.items.slice(0, 4).map((item, index) => <li key={index} className="truncate">{item.quantity}× {item.name}</li>)}</ul>
      <div className="mt-12 h-10" />
    </div>
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#ebe7e2]/80 px-4 text-center">
      <span className="grid size-9 place-items-center rounded-full bg-amber-100 text-amber-700"><UserX className="size-5" aria-hidden="true" /></span>
      <p className="text-[14px] font-extrabold text-[#2b2723] md:text-[15px]">Kierowca zgłosił brak odbioru</p>
      <button type="button" onClick={onSelect} className="text-[11px] font-medium text-[#6f6862] underline-offset-2 hover:underline">
        {displayId} · {order.customer} · {formatPrice(order.total ?? 0)}{reportedAt ? ` · ${reportedAt}` : ''}
      </button>
      {order.deliveryNote && order.deliveryNote !== 'Klient nie odebrał' && <p className="line-clamp-2 max-w-full rounded-md bg-white/70 px-2 py-1 text-[11px] font-semibold text-amber-900">{order.deliveryNote}</p>}
      {canDecide ? <div className="mt-1.5 flex w-full max-w-72 gap-2">
        <Button size="sm" onClick={onResend} className="h-10 flex-1 bg-[#211e1b] text-[13px] font-bold text-white hover:bg-[#211e1b]/90"><RotateCcw data-icon="inline-start" />Wyślij ponownie</Button>
        <Button size="sm" variant="outline" onClick={onCancel} className="h-10 flex-1 border-destructive/40 bg-white text-[13px] font-bold text-destructive hover:bg-destructive/5 hover:text-destructive"><X data-icon="inline-start" />Anuluj</Button>
      </div> : <p className="text-[11px] text-[#7d756e]">Czeka na decyzję baru.</p>}
    </div>
    <MinimizeButton orderId={order.id} tone="amber" className="absolute right-2 top-2" />
  </article>
}

export const WorkshopOrderCard = memo(function WorkshopOrderCard(props: WorkshopOrderCardProps) {
  const { order, permissions, onAckCancel, onRestoreCancelled, onAction, onCancelOrder, onSelect } = props
  if (isCustomerCancelled(order)) return <CustomerCancelledCard order={order} canRestore={permissions.canManage} onAck={() => onAckCancel?.(order)} onRestore={() => onRestoreCancelled?.(order)} />
  return <CollapsibleDeliveryCard {...props}>
    {isDeliveryFailed(order)
      ? <DeliveryFailedCard order={order} canDecide={permissions.canManage} onSelect={() => onSelect(order)} onResend={() => onAction(order, 'resolve_no_pickup')} onCancel={() => onCancelOrder(order)} />
      : <ActiveOrderCard {...props} />}
  </CollapsibleDeliveryCard>
})

const isParkedDelivery = (order: KitchenOrder) => order.type === 'Dostawa' && order.status === 'ready'

/** Delivery cards that only wait (for the driver, or for a decision after a failed drop) can be folded into one line. */
function CollapsibleDeliveryCard({ order, selected, onSelect, children }: WorkshopOrderCardProps & { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useCollapsedOrder(order.id)
  if (!collapsed || !isParkedDelivery(order)) return children
  const failed = isDeliveryFailed(order)
  const displayId = orderDisplayId(order)
  return <div className={cn('flex items-center gap-1 rounded-xl border border-dashed bg-[#ebe7e2] py-1 pl-1 pr-1 text-[#4a443f]', failed ? 'border-amber-400' : 'border-sky-300', selected && 'ring-2 ring-sky-500')}>
    <button type="button" onClick={() => onSelect(order)} aria-label={`${displayId}, ${failed ? 'brak odbioru' : 'czeka na kierowcę'}. Pokaż szczegóły`}
      className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {failed ? <UserX className="size-4 shrink-0 text-amber-700" aria-hidden="true" /> : <Bike className="size-4 shrink-0 text-sky-700" aria-hidden="true" />}
      <span className="shrink-0 text-[13px] font-extrabold">{displayId}</span>
      <span className="min-w-0 flex-1 truncate text-[11px]">{failed ? 'Brak odbioru' : 'Czeka na kierowcę'} · {order.customer}</span>
      <span className="shrink-0 text-[12px] font-bold tabular-nums">{formatPrice(order.total ?? 0)}</span>
    </button>
    <button type="button" onClick={() => setCollapsed(false)} aria-label={`Rozwiń kartę ${order.id}`} title="Rozwiń kartę"
      className={cn('grid size-9 shrink-0 place-items-center rounded-lg text-white shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2', failed ? 'bg-amber-500 hover:bg-amber-600 focus-visible:ring-amber-500' : 'bg-sky-600 hover:bg-sky-700 focus-visible:ring-sky-500')}>
      <ChevronsUpDown className="size-4" aria-hidden="true" />
    </button>
  </div>
}

/** Filled, colour-coded fold button that sits in the card's top-right corner (sky = waiting for driver, amber = failed drop). */
function MinimizeButton({ orderId, tone = 'sky', className }: { orderId: string; tone?: 'sky' | 'amber'; className?: string }) {
  const [, setCollapsed] = useCollapsedOrder(orderId)
  return <button type="button" onClick={() => setCollapsed(true)} aria-label={`Zwiń kartę ${orderId}`} title="Zwiń kartę"
    className={cn('grid size-9 shrink-0 place-items-center rounded-lg text-white shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
      tone === 'amber' ? 'bg-amber-500 hover:bg-amber-600 focus-visible:ring-amber-500' : 'bg-sky-600 hover:bg-sky-700 focus-visible:ring-sky-500', className)}>
    <ChevronsDownUp className="size-4" aria-hidden="true" />
  </button>
}

// Skips re-rendering cards whose order did not change; the timers inside tick on their own.
function ActiveOrderCard({ order, selected, permissions, onSelect, onSettle, onAction, onCancelOrder, onEdit, closedLocally }: WorkshopOrderCardProps) {
  const displayId = orderDisplayId(order)
  const editable = Boolean(onEdit) && permissions.canManage && (order.status === 'new' || order.status === 'preparing' || order.status === 'ready') && Boolean(order.databaseId)
  const Icon = order.type === 'Dostawa' ? Bike : order.type === 'Na miejscu' ? Store : ShoppingBag
  const source = orderSources[order.source ?? 'yummy']
  const branded = order.source === 'glovo' || order.source === 'pyszne'
  const problems = orderProblems(order)
  const missing = pendingItems(order)
  const cashier = stationProgress(order, 'cashier')

  const typeMeta = orderTypeMeta[order.type]
  const isCatering = isCateringOrder(order)
  const unbilled = hasUnbilledItems(order)
  const paid = isOrderPaid(order)
  const awaitingSettlement = order.status === 'new' && order.source === 'own' && !paid && !order.ksefInvoiceNumber
  const receiptPrinting = useReceiptPrinting(order)

  // Tapping anywhere on the card previews it, except controls and the bar's own item checklist.
  function selectFromCard(event: React.MouseEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('button, a, input, label, [data-no-select]')) return
    onSelect(order)
  }

  return <div className={cn('workshop-order-wrap workshop-card-enter flex flex-col', `type-${typeMeta.tone}`, selected && 'is-selected-wrap')}>
    {selected && <span className="selected-tab inline-flex items-center gap-1 self-start rounded-t-md px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase leading-none tracking-wider md:text-[11px]"><Eye className="size-3" aria-hidden="true" />W podglądzie</span>}
    <article onClick={selectFromCard} aria-label={`Zamówienie ${displayId}, ${typeMeta.short}${isCatering ? ', Katering' : ''}${awaitingSettlement ? ', w trakcie rozliczenia' : ''}`} className={cn('workshop-order type-edge cursor-pointer overflow-hidden rounded-xl border bg-card shadow-sm transition-[border-color,box-shadow]', `type-${typeMeta.tone}`, branded && !isCatering && `source-${order.source}`, problems.length > 0 && 'border-destructive/60', selected ? 'is-selected' : awaitingSettlement ? 'border-dashed border-amber-300 bg-amber-50/20' : !branded && problems.length === 0 && 'border-border')}>
    <div className="selected-head flex w-full items-start gap-2.5 p-3.5 mb-2.5 md:mb-3 pb-2.5 pl-4 text-left md:gap-3 md:p-4 md:pb-3 md:pl-[1.125rem]">
      {isCatering ? (
        <span title="Katering" aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#1f1c19] text-amber-300 shadow-xs md:size-10">
          <PackageCheck className="size-4 md:size-5" />
        </span>
      ) : hasSourceMark(order.source ?? 'yummy') ? <SourceMark source={order.source ?? 'yummy'} className="size-9 md:size-10" /> : <span className="type-soft grid size-9 shrink-0 place-items-center rounded-lg md:size-10"><Icon className="size-4 md:size-[18px]" aria-hidden="true" /></span>}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => onSelect(order)} aria-label={`Szczegóły zamówienia ${displayId}`} aria-current={selected ? 'true' : undefined} className="rounded text-base font-extrabold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-lg">{displayId}</button>
          <span className="type-badge inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider md:text-[11px]"><Icon className="size-3" aria-hidden="true" />{orderTypeLabel(order, typeMeta.short)}</span>
          {isCatering && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#1f1c19] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 md:text-[11px]">
              <PackageCheck className="size-3" aria-hidden="true" />
              Katering
            </span>
          )}
          {order.ksefInvoiceNumber ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 ring-1 ring-inset ring-emerald-200 md:text-[11px]">
              FV KSeF
            </span>
          ) : order.buyerInvoiceRequested ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-900 ring-1 ring-inset ring-amber-300 md:text-[11px]">
              Faktura KSeF
            </span>
          ) : null}
          {editable && <button type="button" onClick={() => onEdit?.(order)} aria-label={`Edytuj zamówienie ${order.id}: typ, godzina, klient`} title="Edytuj zamówienie" className="grid size-7 place-items-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:size-8"><Pencil className="size-3.5 md:size-4" aria-hidden="true" /></button>}
        </span>
        <span className="truncate text-[11px] font-medium text-muted-foreground md:text-xs">{order.source !== 'own' && !isCatering ? `${source.label} · ` : ''}{order.customer}</span>
        <CardChatSnippet orderId={order.databaseId} />
        {order.type === 'Dostawa' && (order.address || order.distanceKm != null) && (
          <span className="flex min-w-0 items-start gap-1 text-[11px] font-semibold leading-snug text-foreground md:text-xs">
            <MapPin className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              {order.address || 'Dostawa'}
              {order.distanceKm != null && (
                <span className="ml-1.5 inline-flex align-middle whitespace-nowrap rounded bg-[#f1ede7] px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums text-[#5b534c]">
                  {order.distanceKm.toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km
                </span>
              )}
            </span>
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="text-sm font-extrabold tabular-nums md:text-base">{formatPrice(order.total ?? 0)}</span>
        <span className="text-[11px] tabular-nums text-muted-foreground md:text-xs">{order.created}</span>
      </span>
      {isParkedDelivery(order) && <MinimizeButton orderId={order.id} />}
    </div>

    <div className="flex flex-col gap-2.5 px-3.5 pb-3.5 md:px-4 md:pb-4">
      <ScheduledCountdown order={order} />
      <OrderTimer order={order} />
      <OrderNoteBlock note={order.note} show="remarks" />
      <StaffNoteBlock orderId={order.databaseId} orderLabel={order.id} canEdit={false} />
      <CustomerViewPreview order={order} />

      {order.status === 'new' ? <>
        <div className="flex flex-col gap-1.5">
          {groupBySet(order, order.items.map((item, index) => ({ ...item, index })).filter((item) => !item.cancelled)).map((group) => (
            <SetGroupBox key={group.key} group={group}>
              <ul className="flex flex-col gap-1.5">
                {group.items.map((item) => {
                  const itemOptions = item.options && group.title && item.options.trim().toLocaleLowerCase('pl-PL') === group.title.trim().toLocaleLowerCase('pl-PL') ? undefined : item.options
                  return <li key={`${item.name}-${item.index}`} className={cn('flex items-start gap-2 text-xs md:text-[13px]', group.set && 'rounded-md bg-white/90 px-2 py-1')}>
                    <span className="min-w-0 flex-1"><span className="font-semibold">{formatItem(item, Boolean(group.set))}</span>{itemOptions && <span className="block text-[11px] leading-relaxed text-muted-foreground md:text-xs">{itemOptions}</span>}</span>
                    <StationChip station={item.station ?? 'kitchen'} />
                  </li>
                })}
              </ul>
            </SetGroupBox>
          ))}
        </div>
        <OrderNoteBlock note={order.note} show="perks" />
        {awaitingSettlement && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-dashed border-amber-300 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-950">
            <p className="font-bold">{closedLocally ? 'Czeka na rozliczenie' : 'Otwarte na innej kasie - czeka na rozliczenie'}</p>
            <p className="text-amber-900/80">{closedLocally ? 'Na kuchnię trafi po opłaceniu. Możesz dokończyć przyciskiem Rozlicz poniżej albo anulować.' : 'Na kuchnię trafi po opłaceniu. Jeśli tamta kasa się zawiesiła, użyj Rozlicz poniżej albo anuluj.'}</p>
          </div>
        )}
        {permissions.canManage && (awaitingSettlement ? (
          <div className="flex gap-2">
            <Button variant="outline" className="h-9 flex-1 border-amber-300 bg-white text-xs font-bold text-amber-900 hover:bg-amber-50" onClick={() => onAction(order, 'accept')}><Check data-icon="inline-start" />Wyślij na kuchnię mimo to</Button>
            <Button variant="outline" size="icon" className="size-9 border-destructive/30 text-destructive hover:bg-destructive/5" aria-label={`Anuluj zamówienie ${displayId}`} onClick={() => onCancelOrder(order)}><X className="size-4" /></Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button className="h-11 flex-1 text-sm font-bold transition-transform duration-75 active:scale-[0.98] motion-reduce:transform-none" onClick={() => onAction(order, 'accept')}><Check data-icon="inline-start" />Akceptuj zamówienie</Button>
            <Button variant="outline" size="icon" className="size-11" aria-label={`Odrzuć zamówienie ${displayId}`} onClick={() => onCancelOrder(order)}><X /></Button>
          </div>
        ))}
      </> : <>
        <div className="flex flex-col gap-1.5">
          <StationRow order={order} station="kitchen" />
          <StationRow order={order} station="cashier" />
        </div>

        {problems.map((item) => <div key={item.index} role="alert" className="flex flex-col gap-2 rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive">
          <p className="flex items-start gap-1.5 font-semibold"><TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" /><span>{stationLabels[item.station ?? 'kitchen']}: {item.problem} · {formatItem(item)}</span></p>
          {permissions.canManage && <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="destructive" onClick={() => onAction(order, 'cancel_item', item.index, 'true')}>Anuluj pozycję</Button>
            <Button size="sm" variant="outline" className="bg-card" onClick={() => onAction(order, 'resolve_problem', item.index)}>Rozwiązane</Button>
          </div>}
        </div>)}

        {permissions.canManage && cashier.total > 0 && <div data-no-select className="flex cursor-default flex-col gap-1.5 rounded-lg border border-orange-300 bg-orange-100/80 p-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-orange-800">Twoje pozycje</p>
          {groupBySet(order, cashier.items).map((group) => <SetGroupBox key={group.key} group={group}>
            {group.items.map((item) => {
              const itemOptions = item.options && group.title && item.options.trim().toLocaleLowerCase('pl-PL') === group.title.trim().toLocaleLowerCase('pl-PL') ? undefined : item.options
              return <ItemToggle key={item.index} done={!!item.done} label={formatItem(item, Boolean(group.set))} options={itemOptions} onToggle={() => onAction(order, 'toggle_item', item.index, String(!item.done))} />
            })}
          </SetGroupBox>)}
        </div>}

        {order.status === 'ready' && order.type === 'Dostawa' ? <div className="flex flex-col gap-1.5 rounded-lg bg-sky-50 p-2.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-sky-800"><Bike className="size-4" aria-hidden="true" />Czeka na kierowcę</p>
          <p className="text-[11px] leading-relaxed text-sky-900/80">Wydanie potwierdza kierowca w swojej aplikacji (Jadę → Dostarczone).</p>
          {order.deliveryNote && <p className="rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">Wróciło z trasy: {order.deliveryNote}</p>}
          {permissions.canManage && <Button size="sm" variant="outline" className="h-8 self-start border-sky-200 bg-white text-[11px] font-semibold text-sky-900 hover:bg-sky-100" onClick={() => onAction(order, 'hand_off', undefined, 'emergency')}><PackageCheck data-icon="inline-start" />Wydaj awaryjnie</Button>}
        </div> : order.status === 'ready' ? <div className="flex flex-col gap-2 rounded-lg bg-emerald-50 p-2.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800"><CircleCheck className="size-4" aria-hidden="true" />Gotowe do wydania</p>
          {permissions.canHandOff && <Button className="h-11 bg-emerald-600 text-sm font-bold text-white transition-transform duration-75 hover:bg-emerald-700 active:scale-[0.98] motion-reduce:transform-none" onClick={() => onAction(order, 'hand_off')}><PackageCheck data-icon="inline-start" />Wydane</Button>}
        </div> : missing.length > 0 && <p className="text-[11px] leading-relaxed text-muted-foreground"><span className="font-semibold text-foreground">Brakuje: </span>{missing.map((item) => formatItem(item)).join(', ')}</p>}
      </>}

      <div className="border-t border-border pt-2.5">
        {receiptPrinting
          ? <div role="status" aria-live="polite" className="flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 text-xs font-bold text-sky-900"><Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" /><span className="truncate">Drukowanie paragonu…</span></div>
          : hasPendingReceipt(order)
          ? <button type="button" onClick={() => onSettle(order)} aria-label={`Paragon ${order.id} nie został wydrukowany. Ponów wydruk`} className="flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"><Printer className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{paid ? `${paidLabel(order)} · ` : ''}paragon niewydrukowany</span><span className="ml-auto shrink-0 rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">Ponów</span></button>
          : paid && order.ksefInvoiceNumber && !order.items.some((item) => receiptedQuantity(item) > 0)
          ? <button type="button" onClick={() => onSettle(order)} aria-label={`Rozliczone: ${paidLabel(order)}, faktura ${order.ksefInvoiceNumber}. Szczegóły ${order.id}`} className="flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><CircleCheck className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{paidLabel(order)} · {order.ksefInvoiceNumber}</span></button>
          : paid && !unbilled
          ? <button type="button" onClick={() => onSettle(order)} aria-label={`Rozliczone: ${paidLabel(order)}, paragon wydany. Szczegóły ${order.id}`} className="flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><CircleCheck className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{paidLabel(order)} · paragon wydany</span></button>
          : <>{!paid && order.preferredPayment && <PreferredPaymentHint method={order.preferredPayment} />}<Button className="h-10 w-full bg-[#201d1a] text-[13px] font-bold text-white hover:bg-[#3a3531] focus-visible:ring-[#201d1a]" onClick={() => onSettle(order)} aria-label={`Rozlicz zamówienie ${order.id}`}>
            <HandCoins data-icon="inline-start" className="text-emerald-400" />Rozlicz
            {(paid || !unbilled) && <span className="ml-1 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold">{paid ? 'bez paragonu' : 'nieopłacone'}</span>}
          </Button></>}
      </div>
    </div>
  </article>
  </div>
}

/** Customer remarks in a grey box; applied promotions and codes as quiet green lines underneath. */
export function OrderNoteBlock({ note, className, show = 'all', large = false }: { note?: string | null; className?: string; show?: 'all' | 'remarks' | 'perks'; large?: boolean }) {
  const { remarks, perks: allPerks, external } = useMemo(() => splitOrderNote(note), [note])
  const text = show === 'perks' ? '' : [external, remarks].filter(Boolean).join(' · ')
  const perks = show === 'remarks' ? [] : allPerks
  if (!text && !perks.length) return null
  return <div className={cn('flex flex-col gap-1.5', className)}>
    {text && <p className={cn('rounded-lg border border-amber-200 bg-amber-50 leading-relaxed text-amber-950', large ? 'p-3 text-sm' : 'p-2.5 text-xs md:text-[13px]')}><span className="font-bold">Uwagi: </span>{text}</p>}
    {perks.length > 0 && <ul aria-label="Naliczone rabaty" className="flex flex-col gap-1">
      {perks.map((perk) => <li key={perk} className={cn('flex items-start gap-1.5 font-semibold leading-snug text-emerald-700', large ? 'text-sm' : 'text-[11px]')}>
        <CircleCheck className={cn('shrink-0', large ? 'mt-0.5 size-4' : 'mt-px size-3.5')} aria-hidden="true" />{perk}
      </li>)}
    </ul>}
  </div>
}

export function PreferredPaymentHint({ method }: { method: 'cash' | 'card' }) {
  const PaymentIcon = method === 'card' ? CreditCard : Banknote
  return <p className="mb-1.5 flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
    <PaymentIcon className="size-3.5" aria-hidden="true" />Klient woli zapłacić: <strong className="font-bold text-foreground">{paymentLabels[method]}</strong>
  </p>
}

/** Frames the parts of one set with a "Zestaw" badge so the station sees at a glance what belongs together. */
export function SetGroupBox({ group, children }: { group: SetGroup; children: React.ReactNode }) {
  if (!group.set) return <>{children}</>
  return <div role="group" aria-label={`Zestaw${group.title ? `: ${group.title}` : ''}`} className="flex flex-col gap-1 rounded-lg border-2 border-violet-300 bg-violet-50 p-1">
    <p className="flex min-w-0 items-center gap-1.5 px-1 py-0.5">
      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white"><Layers className="size-3" aria-hidden="true" />Zestaw</span>
      {group.title && <span className="min-w-0 truncate text-[13px] font-black uppercase tracking-wide text-violet-950">{group.title}</span>}
    </p>
    {children}
  </div>
}

export function StationChip({ station }: { station: Station }) {
  return <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold', station === 'kitchen' ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800')}>{stationLabels[station]}</span>
}

function StationRow({ order, station }: { order: KitchenOrder; station: Station }) {
  const { done, total, items } = stationProgress(order, station)
  if (total === 0) return null
  const complete = done === total
  const hasProblem = items.some((item) => item.problem)
  const StationIcon = station === 'kitchen' ? ChefHat : Store
  return <div className="flex items-center gap-2 text-xs">
    <StationIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span className="w-14 shrink-0 font-semibold">{stationLabels[station]}</span>
    <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className={cn('block h-full rounded-full transition-[width] duration-150', hasProblem ? 'bg-destructive' : complete ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: `${(done / total) * 100}%` }} /></span>
    <span className="w-8 shrink-0 text-right font-bold tabular-nums">{done}/{total}</span>
    {hasProblem ? <TriangleAlert className="size-4 shrink-0 text-destructive" aria-label="Problem" /> : complete ? <CircleCheck className="size-4 shrink-0 text-emerald-600" aria-label="Gotowe" /> : <Hourglass className="size-4 shrink-0 text-amber-600" aria-label="W przygotowaniu" />}
  </div>
}

export function ItemToggle({ done, label, options, problem, large, readable, onToggle }: { done: boolean; label: string; options?: string; problem?: string; large?: boolean; readable?: boolean; onToggle: () => void }) {
  return <button type="button" role="checkbox" aria-checked={done} onClick={onToggle} className={cn('flex w-full items-center gap-3 rounded-lg border text-left transition-[background-color,border-color,transform] duration-100 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none', large ? 'min-h-14 px-3 py-2.5' : 'min-h-11 px-2.5 py-2', done ? 'border-emerald-200 bg-emerald-50' : problem ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-card hover:bg-muted/60')}>
    <span className={cn('grid shrink-0 place-items-center rounded-md border-2 transition-colors duration-100', large ? 'size-7' : 'size-5', done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-muted-foreground/40')}>{done && <Check className={cn('animate-in zoom-in-75 duration-150 motion-reduce:animate-none', large ? 'size-4' : 'size-3')} strokeWidth={3} aria-hidden="true" />}</span>
    <span className="min-w-0 flex-1">
      <span className={cn('block font-bold', large ? 'text-base' : readable ? 'text-[13px] leading-snug' : 'text-xs', done && 'text-muted-foreground line-through')}>{label}</span>
      {options && <span className={cn('block leading-relaxed text-muted-foreground', large ? 'text-sm' : readable ? 'text-xs' : 'text-[11px]')}>{options}</span>}
      {problem && <span className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-destructive"><TriangleAlert className="size-3" aria-hidden="true" />{problem}</span>}
    </span>
    {done && large && <Undo2 className="size-4 shrink-0 text-muted-foreground" aria-label="Cofnij" />}
  </button>
}
