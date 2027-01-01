'use client'

import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Bike, ChefHat, Hourglass, PackageCheck, Route } from 'lucide-react'
import { DriverSettingsDialog } from './driver-name-form'
import { createClient } from '@/lib/supabase/client'
import { Logo } from '@/components/yummy/logo'
import { applyOrderAction, activeStatuses, isDeliveryFailed, isInDelivery, isPaidOnline, type KitchenOrder, type OrderAction } from '@/components/warsztat/order-data'
import { useOrdersSync } from '@/components/warsztat/use-orders-sync'
import { clearBoardSnapshot } from '@/components/warsztat/board-snapshot'
import { clearStaffShell } from '@/components/warsztat/staff-shell'
import { ConnectionDot } from '@/components/warsztat/workshop-connection-status'
import { DriverCompactRow, DriverOrderCard } from './driver-order-card'
import { DriverAbandonDialog } from './driver-abandon-dialog'
import { DriverReturnDialog } from './driver-return-dialog'
import { DriverNoPickupDialog } from './driver-no-pickup-dialog'
import { DriverDeliveredDialog } from './driver-delivered-dialog'
import { DriverBottomNav } from './driver-bottom-nav'
import { OrderChatDeepLink } from '@/components/chat/order-chat'
import { useDriverNames } from '@/components/warsztat/workshop-delivery-strip'
import { cn } from '@/lib/utils'

type Props = { userId: string; userEmail: string; role: string; driverName: string }
type FilterTab = 'all' | 'mine' | 'waiting' | 'rest'

const isActive = (order: KitchenOrder) => (activeStatuses as string[]).includes(order.status)
const byReady = (a: KitchenOrder, b: KitchenOrder) => (a.readyAt ?? a.receivedAt ?? '').localeCompare(b.readyAt ?? b.receivedAt ?? '')

export function DriverBoard({ userId, userEmail, role, driverName }: Props) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [orders, setOrders] = useState<KitchenOrder[]>([])
  const ordersRef = useRef<KitchenOrder[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [abandoning, setAbandoning] = useState<KitchenOrder | null>(null)
  const [returning, setReturning] = useState<KitchenOrder | null>(null)
  const [noPickup, setNoPickup] = useState<KitchenOrder | null>(null)
  const [unbilled, setUnbilled] = useState<KitchenOrder | null>(null)
  const [filter, setFilter] = useState<FilterTab>('all')

  function commit(next: KitchenOrder[]) {
    ordersRef.current = next
    setOrders(next)
  }

  const { syncState } = useOrdersSync({
    userId,
    role,
    ordersRef,
    commitOrders: commit,
    onOrderChange: (previous, next) => {
      if (next.type !== 'Dostawa') return
      if (previous?.status !== 'ready' && next.status === 'ready') toast.success(`${next.id} gotowe do wyjazdu`)
      else if (previous && isDeliveryFailed(previous) && !isDeliveryFailed(next) && next.status === 'ready') toast.success(`${next.id}: bar wysyła ponownie - gotowe do wyjazdu`)
      else if (previous && isDeliveryFailed(previous) && next.status === 'cancelled') toast.info(`${next.id}: bar anulował zamówienie`)
    },
  })

  const deliveries = useMemo(() => orders.filter((order) => order.type === 'Dostawa'), [orders])
  const onRoute = deliveries.filter(isInDelivery).sort(byReady)
  const mine = onRoute.filter((order) => order.driverId === userId)
  const others = onRoute.filter((order) => order.driverId !== userId)
  const waiting = deliveries.filter((order) => order.status === 'ready' && !isInDelivery(order) && !isDeliveryFailed(order)).sort(byReady)
  const failed = deliveries.filter(isDeliveryFailed).sort(byReady)
  const cooking = deliveries.filter((order) => order.status === 'new' || order.status === 'preparing')
  const driverNames = useDriverNames(others.flatMap((order) => (order.driverId ? [order.driverId] : [])))

  const restCount = failed.length + others.length + cooking.length
  const totalCount = mine.length + waiting.length + restCount
  const activeFilter: FilterTab = filter === 'rest' && restCount === 0 ? 'all' : filter
  const showMine = activeFilter === 'all' || activeFilter === 'mine'
  const showWaiting = activeFilter === 'all' || activeFilter === 'waiting'
  const showRest = (activeFilter === 'all' || activeFilter === 'rest') && restCount > 0

  const routeStopsCount = mine.filter((order) => Boolean(order.address || order.postcode)).length

  const selectFilter = (next: FilterTab) => {
    setFilter((current) => (next !== 'all' && current === next ? 'all' : next))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openRoute() {
    const stops = [...mine]
      .sort((a, b) => (a.distanceKm ?? Number.MAX_SAFE_INTEGER) - (b.distanceKm ?? Number.MAX_SAFE_INTEGER))
      .map((order) => [order.address, order.postcode].filter(Boolean).join(', '))
      .filter(Boolean)
    const dest = stops.pop()
    if (!dest) return
    const url = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(dest)}${stops.length ? `&waypoints=${encodeURIComponent(stops.join('|'))}` : ''}`
    window.open(url, '_blank', 'noreferrer')
  }

  async function act(order: KitchenOrder, action: OrderAction, value?: string, successNotice?: { title: string; description?: string }) {
    if (!order.databaseId || busyId) return
    const snapshot = ordersRef.current
    const optimistic = applyOrderAction(order, action, undefined, value)
    const withDriver = action === 'start_delivery' ? { ...optimistic, driverId: userId } : optimistic
    commit(
      isActive(withDriver)
        ? snapshot.map((item) => (item.databaseId === order.databaseId ? withDriver : item))
        : snapshot.filter((item) => item.databaseId !== order.databaseId),
    )
    setBusyId(order.databaseId)
    try {
      const { error } = await createClient().rpc('workshop_order_action', {
        p_order_id: order.databaseId,
        p_action: action,
        p_index: null,
        p_value: value ?? null,
      })
      if (error) throw new Error(error.message)
      if (action === 'start_delivery') {
        void fetch('/api/workshop/push/delivery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: order.databaseId }),
        }).catch(() => {})
      }
      if (successNotice) toast.info(successNotice.title, successNotice.description ? { description: successNotice.description } : undefined)
      else if (action === 'hand_off') toast.success(`${order.id} dostarczone`)
      else if (action === 'report_no_pickup') toast.info(`${order.id}: zgłoszono brak odbioru`, { description: 'Wróć z jedzeniem na bar - tam zdecydują.' })
    } catch (error) {
      commit(snapshot)
      toast.error(error instanceof Error && error.message ? error.message : 'Nie udało się zapisać. Spróbuj ponownie.')
    } finally {
      setBusyId(null)
    }
  }

  async function signOut() {
    await createClient().auth.signOut({ scope: 'local' })
    clearBoardSnapshot()
    await clearStaffShell()
    window.location.assign('/kierowca')
  }

  return (
    <div className="driver-board-page min-h-dvh bg-[#f4f3f1] text-zinc-900 antialiased">
      <header className="sticky top-0 z-30 border-b border-zinc-200/70 bg-[#f4f3f1]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2.5 px-4">
          <Logo className="h-6 w-auto shrink-0" />
          <span className="h-4 w-px bg-zinc-300" aria-hidden="true" />
          <span className="text-[13px] font-medium text-zinc-500">Kierowca</span>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ConnectionDot sync={syncState} />
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              aria-label={`Konto: ${driverName}`}
              className="grid size-8 place-items-center rounded-full bg-zinc-900 text-[13px] font-medium text-white transition hover:bg-zinc-800 active:scale-95"
            >
              {driverName.slice(0, 1).toUpperCase()}
            </button>
          </div>
        </div>

        <div role="tablist" aria-label="Filtruj zamówienia" className="mx-auto flex max-w-xl gap-1.5 overflow-x-auto px-4 pb-2.5 pt-1 [scrollbar-width:none]">
          <SummaryChip label="Wszystkie" count={totalCount} active={activeFilter === 'all'} onClick={() => selectFilter('all')} />
          <SummaryChip label="Jadę z tym" count={mine.length} active={activeFilter === 'mine'} accent={mine.length > 0 && activeFilter !== 'mine' ? 'sky' : undefined} onClick={() => selectFilter('mine')} />
          <SummaryChip label="Do wyjazdu" count={waiting.length} active={activeFilter === 'waiting'} accent={waiting.length > 0 && activeFilter !== 'waiting' ? 'emerald' : undefined} onClick={() => selectFilter('waiting')} />
          {restCount > 0 && <SummaryChip label="Pozostałe" count={restCount} active={activeFilter === 'rest'} onClick={() => selectFilter('rest')} />}
        </div>
      </header>

      <OrderChatDeepLink theme="driver" />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 pb-32 pt-5">
        {showMine && (
          <Section
            id="mine"
            icon={Bike}
            tone="mine"
            title="Jadę z tym"
            count={mine.length}
            empty="Nie wieziesz teraz żadnego zamówienia."
            action={
              routeStopsCount > 1 && (
                <button
                  type="button"
                  onClick={openRoute}
                  className="flex h-7 items-center gap-1.5 rounded-full bg-white px-2.5 text-xs font-medium text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-50"
                >
                  <Route className="size-3.5" aria-hidden="true" /> Trasa ({routeStopsCount})
                </button>
              )
            }
          >
            {mine.map((order) => (
              <DriverOrderCard
                key={order.databaseId ?? order.id}
                order={order}
                busy={busyId === order.databaseId}
                variant="mine"
                onDelivered={() => (isPaidOnline(order) ? void act(order, 'hand_off') : setUnbilled(order))}
                onNoPickup={() => setNoPickup(order)}
                onAbandon={() => setAbandoning(order)}
                onReturn={() => setReturning(order)}
              />
            ))}
          </Section>
        )}

        {activeFilter === 'all' && showMine && showWaiting && (
          <div className="h-px bg-zinc-200/80" aria-hidden="true" />
        )}

        {showWaiting && (
          <Section id="waiting" icon={PackageCheck} tone="waiting" title="Gotowe do wyjazdu" count={waiting.length} empty="Nic nie czeka na wyjazd.">
            {waiting.map((order) => (
              <DriverOrderCard
                key={order.databaseId ?? order.id}
                order={order}
                busy={busyId === order.databaseId}
                variant="waiting"
                onStart={() => void act(order, 'start_delivery')}
              />
            ))}
          </Section>
        )}

        {showRest && (
          <div id="rest" className="flex scroll-mt-32 flex-col gap-5">
            {activeFilter === 'all' && (
              <div className="flex items-center gap-3 pt-1" aria-hidden="true">
                <span className="h-px flex-1 bg-zinc-200/90" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Pozostałe · {restCount}</span>
                <span className="h-px flex-1 bg-zinc-200/90" />
              </div>
            )}
            {failed.length > 0 && (
              <Group icon={Hourglass} title="Brak odbioru - czeka na bar" count={failed.length}>
                {failed.map((order) => (
                  <DriverCompactRow key={order.databaseId ?? order.id} order={order} kind="failed" />
                ))}
              </Group>
            )}
            {others.length > 0 && (
              <Group icon={Bike} title="W trasie - inni kierowcy" count={others.length}>
                {others.map((order) => (
                  <DriverCompactRow
                    key={order.databaseId ?? order.id}
                    order={order}
                    kind="other"
                    driverName={order.driverId ? driverNames[order.driverId] : undefined}
                  />
                ))}
              </Group>
            )}
            {cooking.length > 0 && (
              <Group icon={ChefHat} title="Jeszcze na kuchni" count={cooking.length}>
                {cooking.map((order) => (
                  <DriverCompactRow key={order.databaseId ?? order.id} order={order} kind="cooking" />
                ))}
              </Group>
            )}
          </div>
        )}
      </main>

      <DriverBottomNav
        driverName={driverName}
        userEmail={userEmail}
        accountOpen={accountOpen}
        onAccountOpenChange={setAccountOpen}
        onEditName={() => setSettingsOpen(true)}
        onSignOut={() => void signOut()}
      />

      <DriverSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} currentName={driverName} />

      <DriverDeliveredDialog
        order={unbilled}
        onClose={() => setUnbilled(null)}
        onConfirm={(value) => {
          const order = unbilled
          setUnbilled(null)
          if (order) void act(order, 'hand_off', value)
        }}
      />

      <DriverNoPickupDialog
        order={noPickup}
        onClose={() => setNoPickup(null)}
        onConfirm={(note) => {
          const order = noPickup
          setNoPickup(null)
          if (order) void act(order, 'report_no_pickup', note)
        }}
      />

      <DriverAbandonDialog
        order={abandoning}
        onClose={() => setAbandoning(null)}
        onConfirm={() => {
          const order = abandoning
          setAbandoning(null)
          if (order) {
            void act(order, 'return_delivery', undefined, {
              title: `${order.id} wróciło do gotowych`,
              description: 'Wyjazd został anulowany.',
            })
          }
        }}
      />

      <DriverReturnDialog
        order={returning}
        onClose={() => setReturning(null)}
        onConfirm={(reason) => {
          const order = returning
          setReturning(null)
          if (order) void act(order, 'return_delivery', reason)
        }}
      />
    </div>
  )
}

function SummaryChip({
  label,
  count,
  active,
  accent,
  onClick,
}: {
  label: string
  count: number
  active?: boolean
  accent?: 'sky' | 'emerald'
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={!!active}
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center gap-2 rounded-full px-3 text-[12.5px] font-medium transition',
        active
          ? 'bg-zinc-900 text-white shadow-xs'
          : 'bg-white text-zinc-600 ring-1 ring-zinc-200/80 hover:bg-zinc-50 hover:text-zinc-900',
      )}
    >
      {accent && <span className={cn('size-1.5 rounded-full', accent === 'sky' ? 'bg-sky-500' : 'bg-emerald-500')} aria-hidden="true" />}
      {label}
      <span
        className={cn(
          'min-w-[18px] rounded-full px-1.5 text-center text-[11px] tabular-nums leading-[18px]',
          active
            ? 'bg-white/20 text-white'
            : accent === 'emerald'
              ? 'bg-emerald-50 text-emerald-700'
              : accent === 'sky'
                ? 'bg-sky-50 text-sky-700'
                : 'bg-zinc-100 text-zinc-500',
        )}
      >
        {count}
      </span>
    </button>
  )
}

type SectionProps = {
  id: string
  icon: typeof Bike
  tone?: 'mine' | 'waiting'
  title: string
  count: number
  empty?: string
  action?: React.ReactNode
  children: React.ReactNode
}

function Section({ id, icon: Icon, tone, title, count, empty, action, children }: SectionProps) {
  return (
    <section id={id} aria-label={title} className="flex scroll-mt-32 flex-col gap-3">
      <h2 className="flex h-7 items-center gap-2 px-0.5 text-[13.5px] font-semibold text-zinc-800">
        <span
          className={cn(
            'grid size-6 place-items-center rounded-lg',
            tone === 'mine' ? 'bg-sky-100 text-sky-700' : tone === 'waiting' ? 'bg-emerald-100/80 text-emerald-700' : 'bg-zinc-200/70 text-zinc-600',
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
        </span>
        {title}
        <span className="rounded-full bg-zinc-200/70 px-2 py-px text-[11.5px] font-semibold tabular-nums text-zinc-600">{count}</span>
        <span className="ml-auto">{action}</span>
      </h2>
      {count === 0 && empty
        ? <p className="rounded-[20px] border border-dashed border-zinc-200 px-4 py-7 text-center text-[13px] text-zinc-400">{empty}</p>
        : children}
    </section>
  )
}

function Group({ icon: Icon, title, count, children }: { icon: typeof Bike; title: string; count: number; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 px-1 text-[13px] font-medium text-zinc-500">
        <Icon className="size-4 text-zinc-400" aria-hidden="true" /> {title} <span className="tabular-nums text-zinc-400">{count}</span>
      </h2>
      <ul className="divide-y divide-zinc-100 overflow-hidden rounded-[20px] border border-zinc-200/70 bg-white">{children}</ul>
    </section>
  )
}
