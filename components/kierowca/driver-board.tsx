'use client'

import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Bike, ChefHat, LogOut, PackageCheck, UserRound, UserX } from 'lucide-react'
import { DriverSettingsDialog } from './driver-name-form'
import { createClient } from '@/lib/supabase/client'
import { Logo } from '@/components/yummy/logo'
import { applyOrderAction, activeStatuses, isDeliveryFailed, isInDelivery, isPaidOnline, type KitchenOrder, type OrderAction } from '@/components/warsztat/order-data'
import { useOrdersSync } from '@/components/warsztat/use-orders-sync'
import { clearBoardSnapshot } from '@/components/warsztat/board-snapshot'
import { clearStaffShell } from '@/components/warsztat/staff-shell'
import { ConnectionDot } from '@/components/warsztat/workshop-connection-status'
import { DriverOrderCard } from './driver-order-card'
import { DriverReturnDialog } from './driver-return-dialog'
import { DriverNoPickupDialog } from './driver-no-pickup-dialog'
import { DriverDeliveredDialog } from './driver-delivered-dialog'
import { DriverInstallButton, DriverRefreshButton } from './driver-app-controls'

type Props = { userId: string; userEmail: string; role: string; driverName: string }

const isActive = (order: KitchenOrder) => (activeStatuses as string[]).includes(order.status)
const byReady = (a: KitchenOrder, b: KitchenOrder) => (a.readyAt ?? a.receivedAt ?? '').localeCompare(b.readyAt ?? b.receivedAt ?? '')

export function DriverBoard({ userId, userEmail, role, driverName }: Props) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [orders, setOrders] = useState<KitchenOrder[]>([])
  const ordersRef = useRef<KitchenOrder[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [returning, setReturning] = useState<KitchenOrder | null>(null)
  const [noPickup, setNoPickup] = useState<KitchenOrder | null>(null)
  const [unbilled, setUnbilled] = useState<KitchenOrder | null>(null)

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
      else if (previous && isDeliveryFailed(previous) && !isDeliveryFailed(next) && next.status === 'ready') toast.success(`${next.id}: bar wysyła ponownie – gotowe do wyjazdu`)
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

  async function act(order: KitchenOrder, action: OrderAction, value?: string) {
    if (!order.databaseId || busyId) return
    const snapshot = ordersRef.current
    const optimistic = applyOrderAction(order, action, undefined, value)
    const withDriver = action === 'start_delivery' ? { ...optimistic, driverId: userId } : optimistic
    commit(isActive(withDriver)
      ? snapshot.map((item) => item.databaseId === order.databaseId ? withDriver : item)
      : snapshot.filter((item) => item.databaseId !== order.databaseId))
    setBusyId(order.databaseId)
    try {
      const { error } = await createClient().rpc('workshop_order_action', { p_order_id: order.databaseId, p_action: action, p_index: null, p_value: value ?? null })
      if (error) throw new Error(error.message)
      if (action === 'hand_off') toast.success(`${order.id} dostarczone`)
      if (action === 'report_no_pickup') toast.info(`${order.id}: zgłoszono brak odbioru`, { description: 'Wróć z jedzeniem na bar – tam zdecydują.' })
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
    <div className="min-h-dvh bg-[#f6f3ef] text-[#211e1b]">
      <header className="sticky top-0 z-10 border-b border-[#e5ded6] bg-[#f6f3ef]/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Logo className="h-7 w-auto" />
            <span className="rounded-full bg-[#211e1b] px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white">Kierowca</span>
            <ConnectionDot sync={syncState} />
          </div>
          <div className="flex items-center gap-1">
          <button type="button" onClick={() => setSettingsOpen(true)} aria-label={`Ustawienia kierowcy (${driverName})`}
            className="flex h-10 max-w-32 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#211e1b] hover:bg-[#eae5de]">
            <UserRound className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{driverName}</span>
          </button>
          <DriverInstallButton />
          <DriverRefreshButton />
          <button type="button" onClick={signOut} className="flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#706961] hover:bg-[#eae5de] hover:text-[#211e1b]" aria-label={`Wyloguj ${userEmail}`}>
            <LogOut className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Wyloguj</span>
          </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-5 pb-16">
        <Section icon={Bike} title="Jadę z tym" count={mine.length} tone="route" empty="Nie wieziesz teraz żadnego zamówienia.">
          {mine.map((order) => (
            <DriverOrderCard key={order.databaseId ?? order.id} order={order} busy={busyId === order.databaseId} variant="mine"
              onDelivered={() => isPaidOnline(order) ? act(order, 'hand_off') : setUnbilled(order)} onReturn={() => setReturning(order)} onNoPickup={() => setNoPickup(order)} />
          ))}
        </Section>

        <Section icon={PackageCheck} title="Gotowe do wyjazdu" count={waiting.length} tone="ready" empty="Nic nie czeka na wyjazd.">
          {waiting.map((order) => (
            <DriverOrderCard key={order.databaseId ?? order.id} order={order} busy={busyId === order.databaseId} variant="waiting"
              onStart={() => act(order, 'start_delivery')} />
          ))}
        </Section>

        {failed.length > 0 && (
          <Section icon={UserX} title="Brak odbioru – czeka na bar" count={failed.length} tone="muted">
            {failed.map((order) => <DriverOrderCard key={order.databaseId ?? order.id} order={order} variant="failed" />)}
          </Section>
        )}

        {others.length > 0 && (
          <Section icon={Bike} title="W trasie – inni kierowcy" count={others.length} tone="muted">
            {others.map((order) => <DriverOrderCard key={order.databaseId ?? order.id} order={order} variant="other" />)}
          </Section>
        )}

        {cooking.length > 0 && (
          <Section icon={ChefHat} title="Jeszcze na kuchni" count={cooking.length} tone="muted">
            {cooking.map((order) => <DriverOrderCard key={order.databaseId ?? order.id} order={order} variant="cooking" />)}
          </Section>
        )}
      </main>

      <DriverSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} currentName={driverName} />

      <DriverDeliveredDialog order={unbilled} onClose={() => setUnbilled(null)} onConfirm={(value) => {
        const order = unbilled
        setUnbilled(null)
        if (order) void act(order, 'hand_off', value)
      }} />

      <DriverNoPickupDialog order={noPickup} onClose={() => setNoPickup(null)} onConfirm={(note) => {
        const order = noPickup
        setNoPickup(null)
        if (order) void act(order, 'report_no_pickup', note)
      }} />

      <DriverReturnDialog order={returning} onClose={() => setReturning(null)} onConfirm={(reason) => {
        const order = returning
        setReturning(null)
        if (order) void act(order, 'return_delivery', reason)
      }} />
    </div>
  )
}

type SectionProps = { icon: typeof Bike; title: string; count: number; tone: 'route' | 'ready' | 'muted'; empty?: string; children: React.ReactNode }

function Section({ icon: Icon, title, count, tone, empty, children }: SectionProps) {
  const badge = tone === 'route' ? 'bg-sky-600 text-white' : tone === 'ready' ? 'bg-emerald-600 text-white' : 'bg-[#e5ded6] text-[#706961]'
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-[#706961]">
        <Icon className="size-4" aria-hidden="true" />
        {title}
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${badge}`}>{count}</span>
      </h2>
      {count === 0 && empty ? <p className="rounded-2xl border border-dashed border-[#ddd5cc] px-4 py-6 text-center text-sm text-[#706961]">{empty}</p> : children}
    </section>
  )
}
