'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { Bike, History, LoaderCircle, PackageCheck, Search, ShoppingBag, Store, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { hasRefundableItems, hasUnbilledItems, isCateringOrder, orderDisplayId, orderSources, orderTypeLabel, orderTypeMeta, statusLabels, type KitchenOrder, type OrderAction } from './order-data'
import { hasSourceMark, SourceMark } from './source-mark'
import { orderColumns, toKitchenOrder, type DatabaseOrder } from './order-rows'
import { WorkshopOrderDetails } from './workshop-order-details'
import type { OrderPermissions } from './workshop-order-card'

export const HISTORY_KEY = 'workshop-order-history'

const ranges = [
  { id: 'today', label: 'Dziś', days: 0 },
  { id: 'week', label: '7 dni', days: 7 },
  { id: 'month', label: '30 dni', days: 30 },
] as const
type RangeId = (typeof ranges)[number]['id']

const filters = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'handed_off', label: 'Wydane' },
  { id: 'cancelled', label: 'Anulowane' },
] as const
type FilterId = (typeof filters)[number]['id']

function rangeStart(days: number) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - days)
  return start.toISOString()
}

function finishedTimestamp(order: KitchenOrder) {
  const iso = order.status === 'cancelled' ? order.cancelledAt : order.handedOffAt
  const ms = iso ? Date.parse(iso) : NaN
  if (Number.isFinite(ms)) return ms
  const created = order.receivedAt ? Date.parse(order.receivedAt) : NaN
  return Number.isFinite(created) ? created : 0
}

async function fetchHistory([, range]: [string, RangeId]) {
  const days = ranges.find((entry) => entry.id === range)?.days ?? 0
  const start = rangeStart(days)
  const { data, error } = await createClient().from('orders').select(orderColumns)
    .in('status', ['handed_off', 'cancelled'])
    .or(`handed_off_at.gte.${start},cancelled_at.gte.${start},and(handed_off_at.is.null,cancelled_at.is.null,created_at.gte.${start})`)
    .order('handed_off_at', { ascending: false, nullsFirst: false })
    .limit(300)
  if (error) throw error
  return (data as DatabaseOrder[]).map(toKitchenOrder).sort((a, b) => finishedTimestamp(b) - finishedTimestamp(a))
}

const formatTime = (value?: string) => value ? new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }) : '—'
const formatDay = (value?: string) => value ? new Date(value).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', timeZone: 'Europe/Warsaw' }) : ''
const formatMoney = (value?: number) => `${(value ?? 0).toFixed(2).replace('.', ',')} zł`

type WorkshopOrderHistoryProps = {
  permissions: OrderPermissions
  canDelete?: boolean
  onAction: (order: KitchenOrder, action: OrderAction) => Promise<boolean>
  onRefund: (order: KitchenOrder) => void
  onSettle: (order: KitchenOrder) => void
}

export function WorkshopOrderHistory({ permissions, canDelete = false, onAction, onRefund, onSettle }: WorkshopOrderHistoryProps) {
  const [pendingDelete, setPendingDelete] = useState<KitchenOrder | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [range, setRange] = useState<RangeId>('today')
  const [filter, setFilter] = useState<FilterId>('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const { data: orders = [], error, isLoading, mutate } = useSWR([HISTORY_KEY, range], fetchHistory, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
  })

  const searchIndex = useMemo(
    () =>
      orders.map((order) => ({
        order,
        text: `${order.id} ${orderDisplayId(order)} ${order.customer} ${order.phone ?? ''} ${order.phone?.replaceAll(' ', '') ?? ''} ${order.address ?? ''} ${order.postcode ?? ''} ${order.items.map((item) => item.name).join(' ')}`.toLocaleLowerCase('pl-PL'),
      })),
    [orders],
  )

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pl-PL')
    const compactTerm = term.replaceAll(' ', '')
    return searchIndex
      .filter(({ order, text }) => (filter === 'all' || order.status === filter) && (!term || text.includes(term) || (compactTerm.length >= 3 && text.includes(compactTerm))))
      .map(({ order }) => order)
  }, [searchIndex, filter, search])
  const selected = visible.find((order) => order.databaseId === selectedId) ?? visible[0]

  async function handleAction(order: KitchenOrder, action: OrderAction) {
    if (await onAction(order, action)) {
      setMobileOpen(false)
      await mutate()
    }
  }

  function select(order: KitchenOrder) {
    setSelectedId(order.databaseId ?? null)
    setMobileOpen(window.matchMedia('(max-width: 1279px)').matches)
  }

  const details = (order: KitchenOrder, onClose?: () => void, scrollWhole = false) => <WorkshopOrderDetails order={order} permissions={permissions} onClose={onClose} scrollWhole={scrollWhole}
    onRefund={() => { setMobileOpen(false); onRefund(order) }}
    onSettle={() => { setMobileOpen(false); onSettle(order) }}
    onAction={(action) => void handleAction(order, action)}
    onDelete={canDelete ? () => { setDeleteError(''); setPendingDelete(order) } : undefined}
    onCancelOrder={() => {}} onEditItem={() => {}} />

  async function confirmDelete() {
    if (!pendingDelete?.databaseId) return
    setDeleting(true)
    setDeleteError('')
    const response = await fetch(`/api/workshop/orders/${pendingDelete.databaseId}`, { method: 'DELETE' }).catch(() => null)
    setDeleting(false)
    if (!response?.ok) {
      const body = await response?.json().catch(() => null) as { error?: string } | null
      setDeleteError(body?.error ?? 'Nie udało się usunąć zamówienia.')
      return
    }
    const removedId = pendingDelete.databaseId
    setPendingDelete(null)
    setMobileOpen(false)
    if (selectedId === removedId) setSelectedId(null)
    await mutate((current) => current?.filter((item) => item.databaseId !== removedId), { revalidate: true })
  }

  return <>
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="flex items-center gap-2"><History className="size-[17px] text-primary" aria-hidden="true" /><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8b827a]">Zamówienia zakończone</p></div>
        <h1 className="mt-1 text-[21px] font-extrabold tracking-tight sm:text-[24px]">Historia</h1>
      </div>
      <div role="group" aria-label="Zakres dat" className="flex rounded-xl border border-[#e5ded6] bg-[#eae5de] p-1">
        {ranges.map((option) => <button key={option.id} type="button" aria-pressed={range === option.id} onClick={() => setRange(option.id)} className={cn('h-8 rounded-lg px-3 text-xs font-semibold transition-colors md:h-10 md:px-4 md:text-sm', range === option.id ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961] hover:text-[#211e1b]')}>{option.label}</button>)}
      </div>
    </div>

    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
      <div role="group" aria-label="Status" className="flex gap-1.5">
        {filters.map((option) => {
          const count = option.id === 'all' ? orders.length : orders.filter((order) => order.status === option.id).length
          return <button key={option.id} type="button" aria-pressed={filter === option.id} onClick={() => setFilter(option.id)} className={cn('flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors md:h-11 md:px-4 md:text-sm', filter === option.id ? 'border-[#211e1b] bg-[#211e1b] text-white' : 'border-[#e5ded6] bg-white text-[#514a45] hover:border-[#c9c0b6]')}>{option.label}<span className={cn('tabular-nums', filter === option.id ? 'text-white/70' : 'text-[#938b83]')}>{count}</span></button>
        })}
      </div>
      <label className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-[#e8e3dd] bg-white px-3 sm:ml-auto sm:max-w-xs md:h-11 md:max-w-sm">
        <Search className="size-4 shrink-0 text-[#6f6963]" aria-hidden="true" /><span className="sr-only">Szukaj w historii</span>
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj..." className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-[#8d8780] md:text-sm" />
      </label>
    </div>

    <div className="grid items-start gap-4 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1fr)_380px] xl:grid-rows-[minmax(0,1fr)] 2xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="overflow-hidden rounded-2xl border border-[#e9e3dc] bg-[#fffdfa] xl:max-h-full xl:overflow-y-auto xl:overscroll-contain">
        {error ? <p className="px-4 py-10 text-center text-[12px] text-red-700">Nie udało się pobrać historii.</p>
          : isLoading ? <p className="px-4 py-10 text-center text-[12px] text-[#847c74]">Wczytywanie…</p>
          : visible.length === 0 ? <p className="px-4 py-10 text-center text-[12px] text-[#847c74]">Brak zakończonych zamówień w tym okresie.</p>
          : <ul className="divide-y divide-[#f0ece7]">
            {visible.map((order) => {
              const Icon = order.type === 'Dostawa' ? Bike : order.type === 'Na miejscu' ? Store : ShoppingBag
              const active = selected?.databaseId === order.databaseId
              const cancelled = order.status === 'cancelled'
              const typeMeta = orderTypeMeta[order.type]
              const typeLabel = orderTypeLabel(order, typeMeta.short)
              const sourceKey = order.source ?? 'yummy'
              const sourceMeta = sourceKey !== 'own' ? orderSources[sourceKey] : null
              const isCatering = isCateringOrder(order)
              const finishedAt = cancelled ? order.cancelledAt : order.handedOffAt
              return <li key={order.databaseId}>
                <button type="button" onClick={() => select(order)} aria-current={active ? 'true' : undefined} className={cn(`type-${typeMeta.tone}`, 'type-edge flex w-full items-center gap-3 px-4 py-3 text-left md:gap-4 md:px-5 md:py-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary', active ? 'bg-primary/5' : 'hover:bg-[#f7f3ef]')}>
                  {isCatering
                    ? <span title="Katering" aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#1f1c19] text-amber-300 shadow-xs md:size-12 md:rounded-xl"><PackageCheck className="size-4 md:size-6" /></span>
                    : sourceMeta && hasSourceMark(sourceKey)
                    ? <SourceMark source={sourceKey} className="size-9 shrink-0 rounded-lg md:size-12 md:rounded-xl" />
                    : <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-[#e9e3dc] bg-white text-[9px] font-extrabold uppercase tracking-wide text-[#5f5954] md:size-12 md:rounded-xl md:text-[11px]">{sourceMeta ? sourceMeta.label : 'Panel'}</span>}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5 md:gap-2"><span className={cn('text-sm font-extrabold md:text-lg', cancelled && 'text-[#8b827a] line-through')}>{orderDisplayId(order)}</span>
                      <span className="type-soft inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide md:px-2 md:text-xs"><Icon className="size-3 md:size-3.5" aria-hidden="true" />{typeLabel}</span>
                      {isCatering && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#1f1c19] px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300 md:px-2 md:text-xs">
                          <PackageCheck className="size-3" aria-hidden="true" />
                          Katering
                        </span>
                      )}
                      <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-semibold md:px-2 md:text-xs', cancelled ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700')}>{statusLabels[order.status]}</span>
                      {order.status === 'handed_off' && hasUnbilledItems(order) && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Bez paragonu</span>}
                      {hasRefundableItems(order) && order.items.some((item) => (item.refunded ?? 0) > 0) && <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">Zwrot</span>}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-[#756e67] md:text-sm">{order.customer} · {order.items.filter((item) => !item.cancelled && !(item.set && item.label && item.unitPrice === 0)).map((item) => `${item.quantity}× ${item.name}`).join(', ')}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[12px] font-bold tabular-nums md:text-base">{formatMoney(order.total)}</span>
                    <span className="block text-[10px] tabular-nums text-[#857d75] md:text-xs">{range !== 'today' && `${formatDay(finishedAt ?? order.receivedAt)} · `}{formatTime(finishedAt)}</span>
                  </span>
                </button>
              </li>
            })}
          </ul>}
      </div>
      <aside aria-label="Szczegóły wybranego zamówienia" className="hidden h-full min-h-0 overflow-y-auto overscroll-contain rounded-2xl xl:block">{selected ? <div className="pb-24">{details(selected, undefined, true)}</div> : <div className="grid h-full place-items-center rounded-2xl border border-dashed border-[#d8d0c7] text-[12px] text-[#847c74]">Wybierz zamówienie</div>}</aside>
    </div>

    <Dialog open={mobileOpen && !!selected} onOpenChange={setMobileOpen}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} className="workshop-dashboard max-h-[92dvh] gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-2xl">
        <DialogTitle className="sr-only">Szczegóły zamówienia {selected ? orderDisplayId(selected) : ''}</DialogTitle>
        {selected && <div className="flex max-h-[calc(90dvh/var(--ui-zoom,1))] min-h-0 flex-col">{details(selected, () => setMobileOpen(false))}</div>}
      </DialogContent>
    </Dialog>
    <Dialog open={!!pendingDelete} onOpenChange={(open) => { if (!open && !deleting) setPendingDelete(null) }}>
      <DialogContent className="workshop-dashboard sm:max-w-md">
        <DialogTitle className="flex items-center gap-2 text-base font-black"><Trash2 className="size-5 text-red-600" aria-hidden="true" />Usunąć zamówienie {pendingDelete ? orderDisplayId(pendingDelete) : ''}?</DialogTitle>
        <DialogDescription className="text-[13px] leading-relaxed">
          Zamówienie zniknie z historii, raportów i konta klienta. Tej operacji nie można cofnąć.
        </DialogDescription>
        {deleteError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[12px] font-medium text-red-700">{deleteError}</p>}
        <div className="mt-2 flex gap-2">
          <Button variant="outline" className="flex-1" disabled={deleting} onClick={() => setPendingDelete(null)}>Anuluj</Button>
          <Button className="flex-1 bg-red-600 text-white hover:bg-red-700" disabled={deleting} onClick={() => void confirmDelete()}>
            {deleting ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Trash2 data-icon="inline-start" aria-hidden="true" />}Usuń
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </>
}
