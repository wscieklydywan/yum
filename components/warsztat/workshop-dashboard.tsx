'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { WorkshopItemDialog, type ItemDialogTarget } from './workshop-item-dialog'
import { WorkshopNewOrderDialog } from './workshop-new-order-dialog'
import { WorkshopRefundDialog } from './workshop-refund-dialog'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useHistoryView } from '@/lib/use-history-view'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { BadgePercent, ChefHat, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Megaphone, Clock, CreditCard, FileCheck2, FileText, LogOut, MonitorSmartphone, PackageCheck, RotateCw, Search, Settings2, ShoppingBag, Store, Trash2, Truck, Users, Utensils } from 'lucide-react'
import { hasCachedPosnetFooter, initializePosnetNonFiscalFooter, isNetworkError, isRealNativeAndroid, PosnetPrinter, useNativeAndroid } from '@/lib/native-posnet'
import { WorkshopPrintDialog } from './workshop-print-dialog'
import { WorkshopPaymentDialog } from './workshop-payment-dialog'
import { WorkshopReceiptRecoveryDialog } from './workshop-receipt-recovery'
import { WorkshopSettleDialog, type SaveState } from './workshop-settle-dialog'
import { postOrder, readPendingOrders, removePendingOrder, type CreatedOrder, type PendingOrder } from './pending-orders'
import type { DraftRestoreRequest } from './workshop-order-actions'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { WorkshopCancelReason, cancelReasonText, emptyCancelReason, type CancelReasonValue } from './workshop-cancel-reason'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Logo } from '@/components/yummy/logo'
import { mutate as mutateCache } from 'swr'
import { WorkshopDeliveryStrip } from './workshop-delivery-strip'
import { WorkshopEmergencyCloseDialog } from './workshop-emergency-close-dialog'
import { activeStatuses, applyOrderAction, boardStatus, compareKitchenOrders, formatFutureDayHeading, futureDayBucketLabel, isCustomerCancelled, isFutureDayOrder, isOnBoard, needsCancelAck, isInDelivery, isDeliveryFailed, hasPendingReceipt, hasRefundableItems, hasUnbilledItems, isOrderPaid, orderDisplayId, orderProblems, stationProgress, statusLabels, warsawDayKey, type ActiveOrderStatus, type IndexedOrderItem, type KitchenOrder, type OrderAction, type OrderStatus } from './order-data'
import { WorkshopOrderActions } from './workshop-order-actions'
import { WorkshopPromotionsButton } from './workshop-promotions-bar'
import { WorkshopPointsRecovery } from './workshop-points-recovery'
import { useExternalOrderAlarm } from './use-external-order-alarm'
import { WorkshopCashButton, WorkshopCashReportDialog, useCashReportPending } from './workshop-cash-report'
import { WorkshopCashDrawerButton } from './workshop-cash-drawer'

const TOOLBAR_BUTTON = 'h-9 shrink-0 rounded-xl px-3 text-xs font-bold lg:h-11 lg:px-4 lg:text-sm lg:[&_svg]:size-[18px]'
import { createClient } from '@/lib/supabase/client'
import { playNewOrderSound, unlockNotificationSound } from '@/lib/notification-sound'
import { WorkshopUserManagement } from './workshop-user-management'
import { WorkshopEmployeeDiscounts } from './workshop-employee-discounts'
import { DAY_CLOSED_MESSAGE, DayControl, OrderingBanner, requireOpenDay } from './workshop-restaurant-controls'
import { useRestaurantStatus } from '@/lib/use-restaurant-status'
import { ConnectionDot, OfflineBanner, StreamDelayBanner } from './workshop-connection-status'
import { WorkshopDayReports } from './workshop-day-reports'
import { WorkshopDocumentation } from './workshop-documentation'
import { WorkshopBroadcastPush } from './workshop-broadcast-push'
import { WorkshopBarCashReports } from './workshop-cash-reports-list'
import { WorkshopOpeningHours } from './workshop-opening-hours'
import { WorkshopOnlineOrderSettings } from './workshop-online-order-settings'
import { WorkshopKsefSettings } from './ksef/workshop-ksef-settings'
import { useKsefAlertCount } from './ksef/use-ksef-alert-count'
import { WorkshopPaymentMethods } from './workshop-payment-methods'
import { WorkshopMenuManagement } from './workshop-menu-management'
import { WorkshopMarketing } from './marketing/workshop-marketing'
import { WorkshopCatering } from './marketing/workshop-catering'
import { WORKSHOP_CATERING_KEY, useWorkshopCateringSummary } from './marketing/use-workshop-catering'
import { sendJson } from '@/lib/analytics'
import { WorkshopCustomers } from './workshop-customers'
import { WorkshopTraining, WorkshopTrainingSettings } from './training/workshop-training'
import { isManagerRole, type UserRole } from './workshop-access'
import { WorkshopOrderCard, type OrderPermissions } from './workshop-order-card'
import { useBarScale } from './use-bar-scale'
import { WorkshopOrderDetails } from './workshop-order-details'
import { useStickyValue } from './use-dialog-session'
import { WorkshopKitchenBoard } from './workshop-kitchen-board'
import { WorkshopProblemDialog, type ProblemTarget } from './workshop-problem-dialog'
import { WorkshopSidebar } from './workshop-sidebar'
import { WorkshopDemoSection, type WorkshopSectionKey } from './workshop-demo-tools'
import { WorkshopPosnetPrinter } from './workshop-posnet-printer'
import { WorkshopPosnetSettings } from './workshop-posnet-settings'
import { SettingsCard, WorkshopSettingsPage } from './workshop-settings-layout'
import { WorkshopAndroidPreviewBanner, WorkshopAndroidPreviewToggle, useAdminAndroidPreview } from './workshop-android-preview'

import { orderColumns, toKitchenOrder, type DatabaseOrder } from './order-rows'
import { HISTORY_KEY, WorkshopOrderHistory } from './workshop-order-history'
import { useOrdersSync } from './use-orders-sync'
import { clearBoardSnapshot } from './board-snapshot'
import { clearStaffShell } from './staff-shell'
import { useNow, useWarsawDayKey } from './use-now'
import { UnsavedChangesDialog } from './unsaved-changes-dialog'
import { WorkshopInstallGuard, WorkshopNotificationSettings } from './workshop-pwa-controls'
import { showSystemNotification } from '@/lib/pwa'
import { OrderChatDeepLink } from '@/components/chat/order-chat'
import { WorkshopChatInbox } from './workshop-chat-inbox'
import { WorkshopMuteToggle } from './workshop-mute-toggle'

type WorkshopView = 'cashier' | 'kitchen'

const isActive = isOnBoard
const visibleToKitchen = (order: KitchenOrder | undefined) => !!order && (order.status === 'preparing' || order.status === 'ready') && stationProgress(order, 'kitchen').total > 0

const actionMessages: Partial<Record<OrderAction, (id: string) => string>> = {
  accept: (id) => `Zamówienie ${id} przekazane do realizacji`,
  hand_off: (id) => `Zamówienie ${id} wydane`,
  cancel_order: (id) => `Zamówienie ${id} anulowane`,
  report_problem: () => 'Problem zgłoszony na bar',
  restore_order: (id) => `Zamówienie ${id} przywrócone`,
  undo_hand_off: (id) => `Cofnięto wydanie ${id} – wróciło do „Gotowe”`,
  resolve_no_pickup: (id) => `${id} wraca do kierowcy – „Gotowe do wyjazdu”`,
  return_delivery: (id) => `${id} cofnięte z trasy na bar`,
}

const undoActions: Partial<Record<OrderAction, OrderAction>> = { cancel_order: 'restore_order' }
const formatZloty = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`
const refreshHistory = () => mutateCache((key) => Array.isArray(key) && key[0] === HISTORY_KEY)

export function WorkshopDashboard({ userRole, userEmail, userId }: { userRole: UserRole; userEmail: string; userId: string }) {
  const [orders, setOrders] = useState<KitchenOrder[]>([])
  const ordersRef = useRef<KitchenOrder[]>([])
  const [view, setView] = useState<WorkshopView>(userRole === 'kuchnia' ? 'kitchen' : 'cashier')
  const viewRef = useRef(view)
  const acceptAfterSettleRef = useRef<string | null>(null)
  const [closedSettleIds, setClosedSettleIds] = useState<string[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [posnetSetupRequested, setPosnetSetupRequested] = useState(false)
  const nativeAndroid = useNativeAndroid()
  useEffect(() => {
    if (!nativeAndroid || !isRealNativeAndroid() || !['admin', 'szef', 'kelner'].includes(userRole)) return
    let mounted = true
    void initializePosnetNonFiscalFooter().catch(async (error: unknown) => {
      if (!mounted) return
      try {
        const cached = await PosnetPrinter.getNonFiscalFooterSettings()
        if (!mounted) return
        if (hasCachedPosnetFooter(cached)) {
          // A valid local copy prints the same footer, so a plain network hiccup after resuming the app is not worth a warning.
          if (isNetworkError(error)) return
          toast.warning('Nie udało się odświeżyć stopki z bazy. Drukowanie użyje zapisanej lokalnie konfiguracji.', {
            description: error instanceof Error ? error.message : 'Błąd połączenia z ustawieniami.',
          })
        } else {
          toast.error('Stopka POSNET nie została pobrana. Przed drukowaniem odśwież konfigurację w ustawieniach drukarki.', {
            description: error instanceof Error ? error.message : 'Błąd połączenia z ustawieniami.',
          })
        }
      } catch (cacheError) {
        toast.error(cacheError instanceof Error ? cacheError.message : 'Nie udało się odczytać lokalnej konfiguracji stopki POSNET.')
      }
    })
    return () => { mounted = false }
  }, [nativeAndroid, userRole])
  const [activeStatus, setActiveStatus] = useState<ActiveOrderStatus>('new')
  const [barDayTab, setBarDayTab] = useState<'today' | 'future'>('today')
  const [activeSection, setActiveSection] = useHistoryView<WorkshopSectionKey>('workshopSection', 'orders', ['marketingView'])
  // Swapping a long section for a short one leaves the page scrolled past its end; Firefox for Android then skips repainting the sticky header and fixed bottom nav until the next scroll.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [activeSection])
  const [trainingActive, setTrainingActive] = useState(false)
  const [search, setSearch] = useState('')
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false)
  useBackButtonClose(mobileDetailsOpen && !!orders.find((order) => order.id === selectedId), setMobileDetailsOpen)
  const [settleOrder, setSettleOrder] = useState<KitchenOrder | null>(null)
  const [problemTarget, setProblemTarget] = useState<ProblemTarget | null>(null)
  const [cancelTarget, setCancelTarget] = useState<KitchenOrder | null>(null)
  const cancelShown = useStickyValue(cancelTarget)
  const [cancelReason, setCancelReason] = useState<CancelReasonValue>(emptyCancelReason)
  const [restoreCancelled, setRestoreCancelled] = useState<KitchenOrder | null>(null)
  const restoreCancelledShown = useStickyValue(restoreCancelled)
  const [handOffTarget, setHandOffTarget] = useState<{ order: KitchenOrder; mode: 'print' | 'pay' } | null>(null)
  const [emergencyTarget, setEmergencyTarget] = useState<KitchenOrder | null>(null)
  const emergencyShown = useStickyValue(emergencyTarget)
  const [itemTarget, setItemTarget] = useState<ItemDialogTarget | null>(null)
  const [editSession, setEditSession] = useState<{ id: number; order: KitchenOrder | null; checkingReceipt: boolean }>({ id: 0, order: null, checkingReceipt: false })
  const [refundOrder, setRefundOrder] = useState<KitchenOrder | null>(null)
  const [cashReportOpen, setCashReportOpen] = useState(false)
  const [closingDay, setClosingDay] = useState(false)
  const [closeWithFiscal, setCloseWithFiscal] = useState(false)
  const [reloading, setReloading] = useState(false)
  const cashReportPending = useCashReportPending(isManagerRole(userRole) || userRole === 'kelner')
  // After an automatic midnight close the cash report is optional ("kontynuuj mimo to"), so it is not forced open.
  const { status: restaurantStatus } = useRestaurantStatus()
  const cashReportRequired = cashReportPending && !restaurantStatus?.dayAutoClosed
  const dayClosedRef = useRef(false)
  dayClosedRef.current = !!restaurantStatus && !restaurantStatus.dayOpen
  const pendingSettleRef = useRef<string | null>(null)
  const [settleSave, setSettleSave] = useState<{ entry: PendingOrder; state: SaveState } | null>(null)
  const [restoreRequest, setRestoreRequest] = useState<DraftRestoreRequest | null>(null)
  const resumedPendingRef = useRef(false)

  const isManager = isManagerRole(userRole)
  const ksefAlertCount = useKsefAlertCount(isManager)
  const isKitchenRole = userRole === 'kuchnia'
  const permissions = useMemo<OrderPermissions>(() => ({
    canManage: isManager || userRole === 'kelner',
    canHandOff: isManager || userRole === 'kelner' || userRole === 'kierowca',
    canKitchen: isManager || userRole === 'kuchnia',
  }), [isManager, userRole])

  function upsertOrder(fresh: KitchenOrder) {
    if (ordersRef.current.some((item) => item.databaseId === fresh.databaseId)) commitOrders(ordersRef.current.map((item) => item.databaseId === fresh.databaseId ? fresh : item))
    else if (isActive(fresh)) commitOrders([...ordersRef.current, fresh])
  }

  async function orderFromResult(data: CreatedOrder) {
    if (data.order) {
      const fresh = toKitchenOrder(data.order)
      upsertOrder(fresh)
      return fresh
    }
    return loadFresh(data.orderId)
  }

  /** „Dodaj i rozlicz”: the payment opens on the local copy at once while the order is saved in the background. */
  function startPaidOrder(entry: PendingOrder) {
    acceptAfterSettleRef.current = null
    pendingSettleRef.current = entry.clientRequestId
    setSettleOrder(entry.provisional)
    void savePaidOrder(entry)
  }

  async function savePaidOrder(entry: PendingOrder) {
    setSettleSave({ entry, state: { status: 'saving' } })
    const result = await postOrder(entry.payload)
    const stillShown = pendingSettleRef.current === entry.clientRequestId
    if (!result.ok) {
      if (stillShown) setSettleSave({ entry, state: { status: 'error', error: result.error } })
      else showUnsavedOrder(entry, result.error)
      return
    }
    removePendingOrder(entry.clientRequestId)
    const fresh = await orderFromResult(result.data)
    if (!stillShown) {
      if (fresh) {
        showWaitingInNew(fresh)
        setClosedSettleIds((ids) => (ids.includes(result.data.orderId) ? ids : [...ids, result.data.orderId]))
        toast.info(`${fresh.id} zapisane – czeka w „Nowe”`, { description: 'Rozliczenie zostało zamknięte przed zapisem. Rozlicz je z listy.', duration: 10000 })
      }
      return
    }
    pendingSettleRef.current = null
    setSettleSave(null)
    if (!fresh) {
      setSettleOrder(null)
      toast.error('Zamówienie zapisane, ale nie udało się go wczytać.', { description: 'Rozlicz je z listy zamówień.' })
      return
    }
    acceptAfterSettleRef.current = result.data.orderId
    const savedTotal = fresh.total ?? 0
    const formTotal = entry.provisional.total ?? 0
    if (Math.abs(savedTotal - formTotal) >= 0.01) {
      toast.warning(`Kwota po zapisie: ${formatZloty(savedTotal)}`, { description: `W formularzu było ${formatZloty(formTotal)} (ceny przeliczone przez serwer).`, duration: 12000 })
    }
    setSettleOrder(fresh)
  }

  function editDraft(entry: PendingOrder) {
    toast.dismiss(entry.clientRequestId)
    setView('cashier')
    setRestoreRequest({ id: Date.now(), draft: entry.draft })
  }

  function discardUnsaved(entry: PendingOrder) {
    removePendingOrder(entry.clientRequestId)
    toast.dismiss(entry.clientRequestId)
    if (pendingSettleRef.current === entry.clientRequestId) {
      pendingSettleRef.current = null
      setSettleSave(null)
      setSettleOrder(null)
    }
    toast.success('Niezapisane zamówienie usunięte')
  }

  function showUnsavedOrder(entry: PendingOrder, error: string) {
    if (error === DAY_CLOSED_MESSAGE) requireOpenDay()
    toast.error('Zamówienie nie zostało zapisane', {
      id: entry.clientRequestId,
      description: <div className="flex flex-col items-start gap-2">
        <span>{`${entry.provisional.customer} · ${formatZloty(entry.provisional.total ?? 0)}. ${error} Dane są bezpieczne na tym urządzeniu.`}</span>
        <button type="button" onClick={() => discardUnsaved(entry)} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50">
          <Trash2 className="size-3.5" aria-hidden="true" />Usuń
        </button>
      </div>,
      duration: Infinity,
      action: { label: 'Ponów zapis', onClick: () => void retryInBackground(entry) },
      cancel: { label: 'Popraw', onClick: () => editDraft(entry) },
    })
  }

  /** Saves a backed-up order without the payment dialog; idempotent, so it is safe even if the first attempt went through. */
  async function retryInBackground(entry: PendingOrder) {
    const result = await postOrder(entry.payload)
    if (!result.ok) {
      showUnsavedOrder(entry, result.error)
      return
    }
    removePendingOrder(entry.clientRequestId)
    toast.dismiss(entry.clientRequestId)
    const fresh = await orderFromResult(result.data)
    if (!fresh) return
    if (fresh.status === 'new') showWaitingInNew(fresh)
    toast.success(`Zapisano zamówienie ${fresh.id}`, { description: fresh.status === 'new' && !isOrderPaid(fresh) ? 'Czeka w „Nowe” na rozliczenie.' : undefined })
  }

  async function loadFresh(databaseId: string) {
    const { data } = await createClient().from('orders').select(orderColumns).eq('id', databaseId).maybeSingle()
    if (!data) return null
    const fresh = toKitchenOrder(data as DatabaseOrder)
    commitOrders(ordersRef.current.some((item) => item.databaseId === fresh.databaseId)
      ? ordersRef.current.map((item) => item.databaseId === fresh.databaseId ? fresh : item)
      : [...ordersRef.current, fresh])
    return fresh
  }

  function showWaitingInNew(order: KitchenOrder) {
    setActiveStatus('new')
    setSelectedId(order.id)
  }

  /** An order created with „Dodaj i rozlicz” goes to the kitchen only once it is paid and its receipt has printed. */
  async function closeSettle() {
    setSettleOrder(null)
    if (pendingSettleRef.current) {
      // Still saving: the request finishes in the background and the order lands in „Nowe”. Failed: keep it recoverable.
      pendingSettleRef.current = null
      if (settleSave?.state.status === 'error') showUnsavedOrder(settleSave.entry, settleSave.state.error)
      setSettleSave(null)
      return
    }
    const databaseId = acceptAfterSettleRef.current
    acceptAfterSettleRef.current = null
    if (!databaseId) return
    const fresh = await loadFresh(databaseId)
    if (!fresh || fresh.status !== 'new') return
    const paid = isOrderPaid(fresh)
    const receipted = !hasUnbilledItems(fresh)
    if (paid && receipted) {
      setSelectedId(fresh.id)
      await runAction(fresh, 'accept')
      return
    }
    showWaitingInNew(fresh)
    setClosedSettleIds((ids) => (ids.includes(databaseId) ? ids : [...ids, databaseId]))
    const description = paid
      ? 'Opłacone, ale bez paragonu. Wydrukuj paragon przez „Rozlicz” albo kliknij „Akceptuj zamówienie”, żeby wysłać je na kuchnię.'
      : 'Nie zostało opłacone, więc nie poszło na kuchnię. Rozlicz je albo zaakceptuj ręcznie.'
    toast.info(`${fresh.id} czeka w „Nowe”`, { description, duration: 10000 })
  }

  /** Printer down while settling a fresh order: back to the order, kitchen waits for a manual accept. */
  async function settlePrintFailed() {
    const databaseId = acceptAfterSettleRef.current
    if (!databaseId) return
    acceptAfterSettleRef.current = null
    setSettleOrder(null)
    const fresh = await loadFresh(databaseId)
    if (!fresh || fresh.status !== 'new') return
    showWaitingInNew(fresh)
    setClosedSettleIds((ids) => (ids.includes(databaseId) ? ids : [...ids, databaseId]))
    toast.error(`Drukarka nie odpowiada – ${fresh.id} nie poszło na kuchnię`, {
      description: isOrderPaid(fresh)
        ? 'Płatność jest zapisana, paragon czeka na ponowny wydruk w „Rozlicz”. Jeśli wszystko się zgadza, wyślij zamówienie na kuchnię ręcznie.'
        : 'Paragon czeka na ponowny wydruk w „Rozlicz”. Jeśli klient zapłacił, wyślij zamówienie na kuchnię ręcznie.',
      duration: 20000,
      action: { label: 'Na kuchnię', onClick: () => { const latest = ordersRef.current.find((item) => item.databaseId === fresh.databaseId) ?? fresh; if (latest.status === 'new') void runAction(latest, 'accept') } },
    })
  }

  function commitOrders(next: KitchenOrder[]) {
    ordersRef.current = next
    setOrders(next)
  }

  // Item ticks still waiting for the database. We also serialize RPCs per (order, item) so rapid taps on a slow
  // device only ever send the latest desired state after the previous request finishes - never out of order.
  const pendingTogglesRef = useRef(new Map<string, Map<number, { value: string; token: number }>>())
  const toggleQueueRef = useRef(new Map<string, { inFlight: boolean; lastSent: string; queued: { value: string; token: number } | null }>())
  const toggleTokenRef = useRef(0)

  function commitServerOrders(next: KitchenOrder[]) {
    const pending = pendingTogglesRef.current
    if (!pending.size) return commitOrders(next)
    commitOrders(next.map((order) => {
      const toggles = order.databaseId ? pending.get(order.databaseId) : undefined
      if (!toggles) return order
      let result = order
      for (const [index, { value }] of toggles) {
        const queueKey = `${order.databaseId}:${index}`
        const stillQueued = toggleQueueRef.current.get(queueKey)?.inFlight
        if (!stillQueued && String(!!order.items[index]?.done) === value) toggles.delete(index)
        else result = applyOrderAction(result, 'toggle_item', index, value)
      }
      if (!toggles.size) pending.delete(order.databaseId!)
      return result
    }))
  }

  function clearPendingToggle(databaseId: string, index: number, token: number) {
    const toggles = pendingTogglesRef.current.get(databaseId)
    if (toggles?.get(index)?.token !== token) return
    toggles.delete(index)
    if (!toggles.size) pendingTogglesRef.current.delete(databaseId)
  }

  async function flushToggleQueue(databaseId: string, orderId: string, index: number, fallbackOrder: KitchenOrder) {
    const queueKey = `${databaseId}:${index}`
    const slot = toggleQueueRef.current.get(queueKey)
    if (!slot || slot.inFlight) return
    slot.inFlight = true
    const supabase = createClient()
    while (slot.queued) {
      const next = slot.queued
      slot.queued = null
      if (next.value === slot.lastSent) {
        // User toggled back to the state already saved on the server; skip redundant RPC.
        clearPendingToggle(databaseId, index, next.token)
        continue
      }
      let errorMessage: string | null = null
      try {
        const { error } = await supabase.rpc('workshop_order_action', { p_order_id: databaseId, p_action: 'toggle_item', p_index: index, p_value: next.value })
        if (error) errorMessage = error.message || 'Nie udało się zapisać zmiany.'
      } catch {
        errorMessage = 'Brak połączenia z serwerem. Zmiana nie została zapisana.'
      }
      if (errorMessage) {
        slot.queued = null
        clearPendingToggle(databaseId, index, next.token)
        let restored: KitchenOrder | null = fallbackOrder
        try {
          const { data } = await supabase.from('orders').select(orderColumns).eq('id', databaseId).maybeSingle()
          restored = data ? toKitchenOrder(data as DatabaseOrder) : null
        } catch {
          restored = fallbackOrder
        }
        const others = ordersRef.current.filter((item) => item.databaseId !== databaseId)
        commitOrders(restored && isActive(restored)
          ? (ordersRef.current.some((item) => item.databaseId === databaseId)
            ? ordersRef.current.map((item) => item.databaseId === databaseId ? restored : item)
            : [...others, restored])
          : others)
        toast.error(`${orderId}: ${errorMessage}`, { description: 'Przywrócono poprzedni stan na ekranie.' })
        break
      }
      slot.lastSent = next.value
      if (!slot.queued) {
        const { token } = next
        window.setTimeout(() => clearPendingToggle(databaseId, index, token), 8000)
      }
    }
    slot.inFlight = false
    if (!slot.queued) toggleQueueRef.current.delete(queueKey)
  }

  useEffect(() => {
    viewRef.current = view
  }, [view])

  // Orders left in the device backup (crash, closed tab, lost connection) are finished as soon as the panel opens again.
  useEffect(() => {
    if (resumedPendingRef.current || !permissions.canManage) return
    resumedPendingRef.current = true
    for (const entry of readPendingOrders()) void retryInBackground(entry)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Each station only hears about events that need its attention.
  function notifyOrderChange(previous: KitchenOrder | undefined, next: KitchenOrder) {
    if (isCustomerCancelled(next)) {
      if (previous && !isCustomerCancelled(previous) && needsCancelAck(next, viewRef.current === 'kitchen' ? 'kitchen' : 'bar')) {
        playNewOrderSound()
        toast.warning(`Klient anulował ${next.id}`, { description: next.customer })
      }
      return
    }
    if (viewRef.current === 'kitchen') {
      if (!visibleToKitchen(previous) && visibleToKitchen(next) && stationProgress(next, 'kitchen').done === 0) {
        playNewOrderSound()
        toast.success(`Do zrobienia: ${next.id}`, { description: next.type })
        void showSystemNotification(`Do zrobienia: ${next.id}`, next.type, `kitchen-${next.id}`)
      }
      return
    }
    if (isDeliveryFailed(next) && !(previous && isDeliveryFailed(previous))) {
      playNewOrderSound()
      toast.warning(`${next.id}: klient nie odebrał`, { description: 'Kierowca wrócił z zamówieniem – zdecyduj: wyślij ponownie albo anuluj.', duration: 15000 })
      void showSystemNotification(`${next.id}: klient nie odebrał`, 'Zdecyduj: wyślij ponownie albo anuluj.', `no-pickup-${next.id}`)
    } else if (!previous && next.status === 'new') {
      // External orders are announced by the repeating alarm below; own bar orders stay silent.
      toast.success(`Nowe zamówienie ${next.id}`, { description: `${next.customer} · ${next.type}` })
      void showSystemNotification(`Nowe zamówienie ${next.id}`, `${next.customer} · ${next.type}`, `new-${next.id}`)
    } else if (previous && previous.status !== 'ready' && next.status === 'ready') {
      playNewOrderSound()
      toast.success(`${next.id} gotowe do wydania`, { description: next.type })
    } else if (orderProblems(next).length > (previous ? orderProblems(previous).length : 0)) {
      playNewOrderSound()
      const problem = orderProblems(next).at(-1)
      toast.error(`${next.id}: ${problem?.problem}`, { description: problem ? `${problem.quantity}× ${problem.name}` : undefined })
    }
  }

  useExternalOrderAlarm(orders, permissions.canManage && view === 'cashier' && !trainingActive)
  useAdminAndroidPreview(userRole === 'admin')
  const { syncState, checkNow } = useOrdersSync({ userId, role: userRole, ordersRef, commitOrders: commitServerOrders, onOrderChange: notifyOrderChange })

  useEffect(() => {
    window.addEventListener('pointerdown', unlockNotificationSound)
    window.addEventListener('keydown', unlockNotificationSound)
    return () => {
      window.removeEventListener('pointerdown', unlockNotificationSound)
      window.removeEventListener('keydown', unlockNotificationSound)
    }
  }, [])

  async function runAction(order: KitchenOrder, action: OrderAction, index?: number, value?: string): Promise<boolean> {
    if (!order.databaseId) return false
    // Orders may arrive while the day is closed, but accepting one assigns it to a business day.
    if (action === 'accept' && dayClosedRef.current) {
      requireOpenDay()
      return false
    }
    const databaseId = order.databaseId
    if (action === 'toggle_item' && index !== undefined && value !== undefined) {
      // Build on the newest screen state, serialize RPC per item, and coalesce rapid back-and-forth taps.
      const currentOrder = ordersRef.current.find((item) => item.databaseId === databaseId) ?? order
      const toggleToken = ++toggleTokenRef.current
      const toggles = pendingTogglesRef.current.get(databaseId) ?? new Map()
      toggles.set(index, { value, token: toggleToken })
      pendingTogglesRef.current.set(databaseId, toggles)
      const queueKey = `${databaseId}:${index}`
      const existingSlot = toggleQueueRef.current.get(queueKey)
      if (existingSlot) {
        existingSlot.queued = { value, token: toggleToken }
      } else {
        toggleQueueRef.current.set(queueKey, {
          inFlight: false,
          lastSent: String(!!currentOrder.items[index]?.done),
          queued: { value, token: toggleToken },
        })
      }
      const optimisticToggle = applyOrderAction(currentOrder, action, index, value)
      commitOrders(isActive(optimisticToggle)
        ? ordersRef.current.map((item) => item.databaseId === databaseId ? optimisticToggle : item)
        : ordersRef.current.filter((item) => item.databaseId !== databaseId))
      void flushToggleQueue(databaseId, currentOrder.id, index, currentOrder)
      return true
    }
    const optimistic = applyOrderAction(order, action, index, value)
    commitOrders(isActive(optimistic)
      ? ordersRef.current.map((item) => item.databaseId === order.databaseId ? optimistic : item)
      : ordersRef.current.filter((item) => item.databaseId !== order.databaseId))
    if (action === 'accept') setActiveStatus('preparing')
    if (!isActive(optimistic)) setMobileDetailsOpen(false)

    const supabase = createClient()
    let errorMessage: string | null = null
    try {
      const { error } = await supabase.rpc('workshop_order_action', { p_order_id: order.databaseId, p_action: action, p_index: index ?? null, p_value: value ?? null })
      if (error) errorMessage = error.message || 'Nie udało się zapisać zmiany.'
      else if (action === 'accept' && stationProgress(order, 'kitchen').total > 0) void fetch('/api/workshop/push/kitchen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: order.databaseId }) }).catch(() => {})
      else if (action === 'start_delivery') void fetch('/api/workshop/push/delivery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: order.databaseId }) }).catch(() => {})
    } catch {
      errorMessage = 'Brak połączenia z serwerem. Zmiana nie została zapisana.'
    }

    if (errorMessage) {
      if (errorMessage === DAY_CLOSED_MESSAGE) requireOpenDay()
      // Restore the row as the database has it now, not our pre-click snapshot, so changes made meanwhile by another station survive the rollback.
      let restored: KitchenOrder | null = order
      try {
        const { data } = await supabase.from('orders').select(orderColumns).eq('id', order.databaseId).maybeSingle()
        if (data) restored = toKitchenOrder(data as DatabaseOrder)
        else restored = null
      } catch {
        restored = order
      }
      const others = ordersRef.current.filter((item) => item.databaseId !== order.databaseId)
      commitOrders(restored && isActive(restored)
        ? (ordersRef.current.some((item) => item.databaseId === order.databaseId)
          ? ordersRef.current.map((item) => item.databaseId === order.databaseId ? restored : item)
          : [...others, restored])
        : others)
      if (action === 'accept') setActiveStatus('new')
      toast.error(`${order.id}: ${errorMessage}`, { description: 'Przywrócono poprzedni stan na ekranie.' })
      return false
    }

    if (action === 'restore_order' || action === 'undo_hand_off') {
      const { data } = await supabase.from('orders').select(orderColumns).eq('id', order.databaseId).maybeSingle()
      if (data) {
        const fresh = toKitchenOrder(data as DatabaseOrder)
        const others = ordersRef.current.filter((item) => item.databaseId !== fresh.databaseId)
        if (isActive(fresh)) {
          commitOrders([...others, fresh])
          setSelectedId(fresh.id)
          if (fresh.status !== 'cancelled' && fresh.status !== 'handed_off') setActiveStatus(fresh.status)
        }
      }
    }
    if (!isActive(optimistic) || action === 'restore_order' || action === 'undo_hand_off') void refreshHistory()

    const message = actionMessages[action]?.(order.id)
    const undo = undoActions[action]
    if (message && undo) {
      toast.success(message, { duration: 10000, description: 'Znajdziesz je też w Historii.', action: { label: 'Cofnij', onClick: () => void runAction(optimistic, undo) } })
    } else if (message) toast.success(message)
    return true
  }

  /** Voids receipts that were issued but never printed, so the order can be edited or cancelled without a refund. */
  async function releaseUnprinted(order: KitchenOrder): Promise<KitchenOrder> {
    if (!order.databaseId || !hasPendingReceipt(order)) return order
    const response = await fetch(`/api/workshop/orders/${order.databaseId}/release`, { method: 'POST' }).catch(() => null)
    const body = (await response?.json().catch(() => null)) as { voided?: number; items?: KitchenOrder['items']; error?: string } | null
    if (!response?.ok || !body?.items) {
      toast.error(body?.error ?? 'Nie udało się sprawdzić paragonu.')
      return order
    }
    if (!body.voided) return order
    const fresh = { ...order, items: body.items }
    commitOrders(ordersRef.current.map((item) => item.databaseId === order.databaseId ? { ...item, items: body.items! } : item))
    toast.info(`${order.id}: anulowano niewydrukowany paragon.`, { description: 'Możesz edytować lub usunąć zamówienie, a potem wydrukowa�� paragon od nowa.' })
    return fresh
  }

  async function openCancel(order: KitchenOrder) {
    setCancelReason(emptyCancelReason)
    const fresh = await releaseUnprinted(order)
    if (isDeliveryFailed(fresh) && hasRefundableItems(fresh)) {
      setMobileDetailsOpen(false)
      setRefundOrder(fresh)
      toast.info(`${fresh.id}: paragon jest wydrukowany`, { description: 'Najpierw zrób zwrot paragonu, potem anuluj zamówienie.' })
      return
    }
    setCancelTarget(fresh)
  }

  function openItemEditor(order: KitchenOrder, _index: number | null) {
    setMobileDetailsOpen(false)
    const needsCheck = hasPendingReceipt(order)
    const nextId = editSession.id + 1
    setEditSession({ id: nextId, order, checkingReceipt: needsCheck })
    if (!needsCheck) return
    void releaseUnprinted(order).then((fresh) => {
      setEditSession((current) => current.id === nextId && current.order ? { ...current, order: fresh, checkingReceipt: false } : current)
    })
  }

  async function requestAction(order: KitchenOrder, action: OrderAction, index?: number, value?: string) {
    if (action === 'hand_off' && value === 'emergency') {
      setMobileDetailsOpen(false)
      setEmergencyTarget(order)
      return
    }
    // A delivery is closed by the driver (cash/card collected at the door) – no payment or receipt dialog here.
    if (action === 'hand_off' && order.type === 'Dostawa') return void runAction(order, action, index, value)
    if (action === 'hand_off' && (hasUnbilledItems(order) || !isOrderPaid(order))) {
      setMobileDetailsOpen(false)
      setHandOffTarget({ order, mode: isOrderPaid(order) ? 'print' : 'pay' })
      return
    }
    if (action === 'cancel_item' && index !== undefined && (order.items[index]?.receipted ?? 0) > 0) order = await releaseUnprinted(order)
    void runAction(order, action, index, value)
  }

  /** The dialog holds a snapshot; hand off the freshest row so payment/receipt changes made meanwhile are kept. */
  function handOffLatest(order: KitchenOrder) {
    const latest = ordersRef.current.find((item) => item.databaseId === order.databaseId) ?? order
    return runAction(latest, 'hand_off')
  }

  function openSettle(order: KitchenOrder) {
    setMobileDetailsOpen(false)
    setSettleOrder(order)
  }

  async function signOut() {
    // Local scope: the default 'global' would revoke the session on every other device using this account.
    await createClient().auth.signOut({ scope: 'local' })
    clearBoardSnapshot()
    await clearStaffShell()
    window.location.assign('/warsztat')
  }

  const dayKeyNow = useWarsawDayKey()
  const nowDate = useMemo(() => new Date(`${dayKeyNow}T12:00:00Z`), [dayKeyNow])
  const { todayPending: todayPendingCatering, mutate: mutateCatering } = useWorkshopCateringSummary(permissions.canManage)
  const [cateringStripOpen, setCateringStripOpen] = useState(false)
  const [cateringStripPage, setCateringStripPage] = useState(0)
  const [sendingCateringId, setSendingCateringId] = useState<number | null>(null)
  const CATERING_STRIP_PAGE_SIZE = 5
  const cateringStripPageCount = Math.max(1, Math.ceil(todayPendingCatering.length / CATERING_STRIP_PAGE_SIZE))
  const safeCateringStripPage = Math.min(cateringStripPage, cateringStripPageCount - 1)
  const pagedTodayCatering = todayPendingCatering.slice(
    safeCateringStripPage * CATERING_STRIP_PAGE_SIZE,
    (safeCateringStripPage + 1) * CATERING_STRIP_PAGE_SIZE,
  )
  async function pushTodayCateringToBoard(id: number, reference: string) {
    setSendingCateringId(id)
    try {
      const res = (await sendJson('/api/workshop/catering/send-to-board', 'POST', { id })) as {
        ok: boolean
        order: { id: string; number: number; status: string }
      }
      toast.success(`Katering ${reference} wrzucony na bar i kuchnię jako ${formatOrderNumber(res.order.number)}`)
      await mutateCatering()
      void mutateCache(WORKSHOP_CATERING_KEY)
      setActiveStatus('preparing')
      void checkNow()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Nie udało się wrzucić kateringu na bar.')
    } finally {
      setSendingCateringId(null)
    }
  }
  const selectedOrder = orders.find((order) => order.id === selectedId) ?? orders[0]
  const inDelivery = useMemo(() => orders.filter(isInDelivery), [orders])
  const kitchenOrders = useMemo(() => orders.filter((order) => !isInDelivery(order)), [orders])
  // A customer cancellation stays on the bar until the bar confirms it, even if the kitchen still has to.
  const allBarOrders = useMemo(() => kitchenOrders.filter((order) => !isCustomerCancelled(order) || needsCancelAck(order, 'bar')), [kitchenOrders])
  const futureBarOrders = useMemo(
    () => allBarOrders.filter((order) => isFutureDayOrder(order, nowDate)).sort(compareKitchenOrders),
    [allBarOrders, nowDate],
  )
  const barOrders = useMemo(
    () => allBarOrders.filter((order) => !isFutureDayOrder(order, nowDate)).sort(compareKitchenOrders),
    [allBarOrders, nowDate],
  )
  const futureBarLabel = useMemo(() => futureDayBucketLabel(futureBarOrders, nowDate), [futureBarOrders, nowDate])
  const showingFutureBar = barDayTab === 'future' && futureBarOrders.length > 0
  const futureBarGroups = useMemo(() => {
    const map = new Map<string, { label: string; items: KitchenOrder[] }>()
    for (const order of futureBarOrders) {
      const iso = order.scheduledFor ?? order.receivedAt ?? nowDate.toISOString()
      const key = warsawDayKey(iso)
      const entry = map.get(key) ?? { label: formatFutureDayHeading(iso, nowDate), items: [] }
      entry.items.push(order)
      map.set(key, entry)
    }
    return [...map.entries()]
  }, [futureBarOrders, nowDate])
  const counts = useMemo(() => activeStatuses.reduce((result, status) => {
    result[status] = barOrders.filter((order) => boardStatus(order) === status).length
    return result
  }, { new: 0, preparing: 0, ready: 0 } as Record<ActiveOrderStatus, number>), [barOrders])
  const searchIndex = useMemo(
    () => [...barOrders, ...futureBarOrders].map((order) => ({ order, text: `${order.id} ${orderDisplayId(order)} ${order.customer} ${order.phone} ${order.phone?.replaceAll(' ', '') ?? ''} ${order.address ?? ''} ${order.postcode ?? ''} ${order.items.map((item) => item.name).join(' ')}`.toLocaleLowerCase('pl-PL') })),
    [barOrders, futureBarOrders],
  )
  const matchingOrders = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pl-PL')
    if (!term) return barOrders
    return searchIndex.filter(({ order, text }) => !isFutureDayOrder(order, nowDate) && text.includes(term)).map(({ order }) => order)
  }, [barOrders, searchIndex, search, nowDate])
  const matchingFutureOrders = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pl-PL')
    if (!term) return futureBarOrders
    return searchIndex.filter(({ order, text }) => isFutureDayOrder(order, nowDate) && text.includes(term)).map(({ order }) => order)
  }, [futureBarOrders, searchIndex, search, nowDate])

  function selectOrder(order: KitchenOrder) {
    setSelectedId(order.id)
    setMobileDetailsOpen(window.matchMedia('(max-width: 1279px)').matches)
  }

  // Cards get handlers that never change identity, so a memoized card re-renders only when its own order does.
  const cardHandlersRef = useRef({ openSettle, selectOrder, requestAction, openCancel, openItemEditor, runAction, setRestoreCancelled })
  useLayoutEffect(() => {
    cardHandlersRef.current = { openSettle, selectOrder, requestAction, openCancel, openItemEditor, runAction, setRestoreCancelled }
  })
  const cardHandlers = useMemo(() => ({
    onSettle: (order: KitchenOrder) => cardHandlersRef.current.openSettle(order),
    onSelect: (order: KitchenOrder) => cardHandlersRef.current.selectOrder(order),
    onAction: (order: KitchenOrder, action: OrderAction, index?: number, value?: string) => void cardHandlersRef.current.requestAction(order, action, index, value),
    onCancelOrder: (order: KitchenOrder) => void cardHandlersRef.current.openCancel(order),
    onEdit: (order: KitchenOrder) => void cardHandlersRef.current.openItemEditor(order, null),
    onAckCancel: (order: KitchenOrder) => void cardHandlersRef.current.runAction(order, 'ack_customer_cancel', undefined, 'bar'),
    onRestoreCancelled: (order: KitchenOrder) => cardHandlersRef.current.setRestoreCancelled(order),
  }), [])
  const kitchenHandlersRef = useRef({ runAction, setProblemTarget, setRestoreCancelled })
  useLayoutEffect(() => {
    kitchenHandlersRef.current = { runAction, setProblemTarget, setRestoreCancelled }
  })
  const kitchenHandlers = useMemo(() => ({
    onToggle: (order: KitchenOrder, item: IndexedOrderItem) => void kitchenHandlersRef.current.runAction(order, 'toggle_item', item.index, String(!item.done)),
    onProblem: (order: KitchenOrder, item: IndexedOrderItem) => kitchenHandlersRef.current.setProblemTarget({ orderId: order.id, orderLabel: order.id, item }),
    onAckCancel: (order: KitchenOrder) => void kitchenHandlersRef.current.runAction(order, 'ack_customer_cancel', undefined, 'kitchen'),
    onRestoreCancelled: (order: KitchenOrder) => kitchenHandlersRef.current.setRestoreCancelled(order),
  }), [])

  const barScale = useBarScale()

  function renderCard(order: KitchenOrder) {
    return <WorkshopOrderCard key={order.id} order={order} selected={selectedId === order.id} permissions={permissions} closedLocally={Boolean(order.databaseId && closedSettleIds.includes(order.databaseId))} {...cardHandlers} />
  }

  const kitchenOnScreen = isKitchenRole || (activeSection === 'orders' && view === 'kitchen')
  const laneColors: Record<ActiveOrderStatus, string> = { new: 'bg-primary', preparing: 'bg-amber-500', ready: 'bg-emerald-600' }

  return (
    <div className="workshop-dashboard min-h-screen overflow-x-clip bg-[#f1ede7] text-[#201d1a] xl:flex xl:h-dvh xl:min-h-0 xl:overflow-hidden">
      <UnsavedChangesDialog />
      <OrderChatDeepLink />
      <WorkshopSidebar orderCount={orders.length} activeSection={activeSection} userRole={userRole} onNavigate={(section) => { setActiveSection(section); setMobileDetailsOpen(false) }} />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col xl:h-dvh xl:min-h-0">
        <header className="sticky top-0 z-20 border-b border-[#e4ddd5] bg-[#faf8f5] [transform:translateZ(0)] xl:bg-[#faf8f5]/95 xl:[transform:none] xl:backdrop-blur-md">
          <div className="mx-auto flex min-h-[56px] w-full max-w-[1800px] items-center justify-between gap-2 px-3 sm:min-h-[60px] sm:gap-3 sm:px-5 xl:px-6">
            {isKitchenRole ? <div className="flex min-w-0 items-center gap-3">
              <div className="hidden shrink-0 sm:block"><Logo priority className="h-8 w-auto" /></div>
              <nav aria-label="Menu kuchni" className="flex h-10 items-center rounded-xl border border-[#e5ded6] bg-[#eae5de] p-1">
                {([['orders', 'Zamówienia', ClipboardList], ['menu', 'Dania', Utensils], ['settings', 'Ustawienia', Settings2]] as const).map(([id, label, Icon]) => {
                  const active = activeSection === id
                  return <button key={id} type="button" aria-current={active ? 'page' : undefined} onClick={() => setActiveSection(id)} className={`flex h-full items-center gap-1.5 rounded-[calc(var(--radius)*1.4-0.25rem)] px-2.5 text-xs font-semibold transition-colors sm:px-4 sm:text-[13px] ${active ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961] hover:text-[#211e1b]'}`}>
                    <Icon className={`size-4 shrink-0 ${active ? 'text-primary' : ''}`} aria-hidden="true" /><span className={id === 'settings' ? 'hidden sm:inline' : ''}>{label}</span>
                  </button>
                })}
              </nav>
            </div> : <div className="hidden shrink-0 sm:block xl:hidden"><Logo priority className="h-8 w-auto" /></div>}
            {!kitchenOnScreen && <label className="hidden h-10 w-full max-w-[440px] items-center gap-2.5 rounded-xl border border-[#e8e3dd] bg-white px-3.5 shadow-sm sm:flex">
              <Search className="size-[17px] shrink-0 text-[#6f6963]" aria-hidden="true" /><span className="sr-only">Szukaj zamówienia</span>
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj: nr, klient, telefon, adres…" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#8d8780]" />
            </label>}
            <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2.5">
              <ConnectionDot sync={syncState} />
              {isManager && <div role="group" aria-label="Widok stanowiska" className="hidden h-9 items-center rounded-xl border border-[#e5ded6] bg-[#eae5de] p-1 sm:flex">
                {(['cashier', 'kitchen'] as const).map((option) => <button key={option} type="button" aria-pressed={view === option && activeSection === 'orders'} onClick={() => { setView(option); setActiveSection('orders') }} className={`h-full rounded-[calc(var(--radius)*1.4-0.25rem)] px-3 text-xs font-semibold transition-colors ${view === option && activeSection === 'orders' ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961] hover:text-[#211e1b]'}`}>{option === 'cashier' ? 'Bar' : 'Kuchnia'}</button>)}
              </div>}
              {permissions.canManage && <WorkshopPromotionsButton />}
              <WorkshopInstallGuard />
              {(userRole === 'admin' || userRole === 'szef' || userRole === 'kelner') && <div className="xl:hidden"><WorkshopChatInbox /></div>}
              {permissions.canManage && <DayControl activeOrders={orders.length} cashReportPending={cashReportPending} onReport={() => { setClosingDay(false); setCashReportOpen(true) }} onCloseDay={(withFiscal) => { setCloseWithFiscal(withFiscal); setClosingDay(true); setCashReportOpen(true) }} />}
          {permissions.canManage && <WorkshopCashReportDialog open={cashReportOpen || cashReportRequired} required={cashReportRequired} closeDay={closingDay && !cashReportRequired} fiscalPrinted={closingDay && closeWithFiscal} onOpenChange={(open) => { setCashReportOpen(open); if (!open) setClosingDay(false) }} />}
              <div className="hidden max-w-[180px] text-right sm:block"><p className="truncate text-[11px] font-semibold">{userEmail}</p><p className="text-[9px] capitalize text-[#817a73]">{userRole === 'admin' ? 'Administrator' : userRole === 'szef' ? 'Szef' : userRole}</p></div>
              <div className="hidden sm:block"><WorkshopAndroidPreviewToggle isAdmin={userRole === 'admin'} /></div>
              <WorkshopMuteToggle />
              <button type="button" disabled={reloading} aria-busy={reloading} onClick={() => { setReloading(true); requestAnimationFrame(() => requestAnimationFrame(() => window.location.reload())) }} aria-label={reloading ? 'Odświeżanie panelu…' : 'Odśwież panel'} title="Odśwież panel" className="grid size-9 shrink-0 place-items-center rounded-xl border border-[#e8e3dd] bg-white text-[#36312d] transition-colors hover:bg-[#f7f3ef] active:scale-95 disabled:cursor-wait disabled:bg-[#f7f3ef]"><RotateCw className={`size-[17px] ${reloading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" /></button>
              <HeaderClock />
            </div>
          </div>
          <WorkshopAndroidPreviewBanner />
          <OfflineBanner sync={syncState} onCheck={() => void checkNow()} />
          <StreamDelayBanner sync={syncState} />
          {activeSection === 'orders' && view === 'cashier' && <div className="px-3 pb-3 sm:hidden"><label className="flex h-9 items-center gap-2 rounded-xl border border-[#e8e3dd] bg-white px-3"><Search className="size-4 shrink-0 text-[#6f6963]" aria-hidden="true" /><span className="sr-only">Szukaj zamówienia</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj: nr, klient, telefon, adres…" className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-[#8d8780]" /></label></div>}
        </header>

        <main className={`mx-auto flex w-full max-w-[1800px] flex-1 flex-col px-3 py-4 sm:px-5 sm:py-5 xl:relative xl:min-h-0 xl:overflow-y-auto xl:px-6 xl:pb-5 ${isKitchenRole ? 'pb-6' : 'pb-24 sm:pb-24'}`}>
          <WorkshopPosnetPrinter onOpenSettings={() => { setPosnetSetupRequested(true); setActiveSection('settings') }} canConfigure={userRole !== 'kuchnia' && userRole !== 'kierowca'} />
          {trainingActive ? <WorkshopTraining onExit={() => setTrainingActive(false)} /> : activeSection === 'orders' ? <div className="bar-scale flex min-h-0 flex-1 flex-col" style={view === 'cashier' && barScale !== 1 ? { zoom: barScale } : undefined}>
            {(view === 'cashier' || isManager) && <div className={`mb-3 flex flex-wrap items-end justify-between gap-3 sm:mb-4 ${view === 'kitchen' ? 'sm:hidden' : ''}`}>
              {view === 'cashier' && <div className="min-w-0">
                <div className="flex items-center gap-2"><Store className="size-[17px] text-primary" aria-hidden="true" /><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8b827a]">Stanowisko baru</p></div>
                <h1 className="mt-1 text-[21px] font-extrabold tracking-tight sm:text-[24px]">Zamówienia</h1>
              </div>}
              <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                {isManager && <div role="group" aria-label="Widok stanowiska" className="flex rounded-xl sm:hidden border border-[#e5ded6] bg-[#eae5de] p-1">
                  {(['cashier', 'kitchen'] as const).map((option) => <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)} className={`h-8 rounded-[calc(var(--radius)*1.4-0.25rem)] px-3 text-xs font-semibold transition-colors ${view === option ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961] hover:text-[#211e1b]'}`}>{option === 'cashier' ? 'Bar' : 'Kuchnia'}</button>)}
                </div>}
                {view === 'cashier' && permissions.canManage && <>
                  <WorkshopCashButton onOpenReport={() => setCashReportOpen(true)} className={TOOLBAR_BUTTON} />
                  <span aria-hidden="true" className="hidden h-7 w-px bg-[#ddd5cc] sm:block" />
                  <div role="group" aria-label="Szybkie akcje" className="flex items-center gap-2">
                    <WorkshopCashDrawerButton className={TOOLBAR_BUTTON} />
                    <WorkshopOrderActions onPayStart={startPaidOrder} restoreRequest={restoreRequest} />
                  </div>
                </>}
              </div>
            </div>}
            <OrderingBanner canOverride={permissions.canManage} />

            {view === 'kitchen' ? <WorkshopKitchenBoard orders={kitchenOrders} canRestore={permissions.canManage} {...kitchenHandlers} /> : <>
              {permissions.canManage && todayPendingCatering.length > 0 && (
                <div
                  role="region"
                  aria-label="Dzisiejsze kateringi do wrzucenia na bar"
                  className="mb-3 overflow-hidden rounded-2xl border border-[#e5ded6] bg-white text-[#201d1a] shadow-xs"
                >
                  <button
                    type="button"
                    aria-expanded={cateringStripOpen}
                    onClick={() => setCateringStripOpen((prev) => !prev)}
                    className="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[#faf8f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#1f1c19] text-amber-300">
                        <PackageCheck className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-[13px] font-extrabold leading-tight">
                            {todayPendingCatering.length === 1
                              ? 'Dzisiaj 1 katering do wrzucenia na bar'
                              : `Dzisiaj ${todayPendingCatering.length} ${todayPendingCatering.length % 10 >= 2 && todayPendingCatering.length % 10 <= 4 && (todayPendingCatering.length % 100 < 12 || todayPendingCatering.length % 100 > 14) ? 'kateringi' : 'kateringów'} do wrzucenia na bar`}
                          </p>
                          <CateringStripCountdown
                            eventDate={todayPendingCatering[0].event_date}
                            timeSlot={todayPendingCatering[0].time_slot}
                          />
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-semibold text-[#74685d]">
                          Najbliższy: {todayPendingCatering[0].time_slot} · {todayPendingCatering[0].package_name} × {todayPendingCatering[0].quantity}
                          {todayPendingCatering.some((r) => r.status === 'new') ? ' · czeka na potwierdzenie' : ''}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl bg-[#f1ede7] px-2.5 text-xs font-bold text-[#201d1a]">
                      {cateringStripOpen ? 'Zwiń' : 'Pokaż'}
                      <ChevronDown className={`size-4 transition-transform duration-200 ease-out motion-reduce:transition-none ${cateringStripOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </span>
                  </button>
                  <div
                    aria-hidden={!cateringStripOpen}
                    className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none ${cateringStripOpen ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0'}`}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div className="border-t border-[#eee8e2] bg-[#fcfaf7]">
                        <ul className="divide-y divide-[#eee8e2]">
                          {pagedTodayCatering.map((r) => {
                            const sending = sendingCateringId === r.id
                            return (
                              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-md bg-[#1f1c19] px-1.5 py-0.5 text-[11px] font-black tabular-nums text-white">{r.time_slot}</span>
                                    <span className="text-[13px] font-extrabold text-[#201d1a]">{r.package_name} × {r.quantity}</span>
                                    <span className="inline-flex items-center gap-1 rounded-md bg-[#f1ede7] px-1.5 py-0.5 text-[10px] font-bold text-[#5a534c]">
                                      {r.fulfillment === 'delivery' ? <Truck className="size-3" aria-hidden="true" /> : <Store className="size-3" aria-hidden="true" />}
                                      {r.fulfillment === 'delivery' ? 'Dostawa' : 'Na wynos'}
                                    </span>
                                    {r.status === 'new' && (
                                      <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">Nowa</span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 truncate text-[11px] font-medium text-[#74685d]">
                                    {r.reference} · {r.customer_name}{r.fulfillment === 'delivery' && r.address ? ` · ${r.address}` : ''}
                                  </p>
                                </div>
                                {r.status === 'confirmed' ? (
                                  <button
                                    type="button"
                                    tabIndex={cateringStripOpen ? 0 : -1}
                                    disabled={sending}
                                    onClick={() => void pushTodayCateringToBoard(r.id, r.reference)}
                                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-white transition-[background-color,transform] duration-75 hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50 motion-reduce:transform-none"
                                  >
                                    <ChefHat className="size-3.5" aria-hidden="true" />
                                    {sending ? 'Wysyłanie...' : 'Wrzuć na bar'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    tabIndex={cateringStripOpen ? 0 : -1}
                                    onClick={() => setActiveSection('catering')}
                                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#dfd8d0] bg-white px-2.5 text-xs font-bold text-[#201d1a] hover:bg-[#f5f2ee]"
                                  >
                                    Sprawdź
                                    <ChevronRight className="size-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eee8e2] px-3.5 py-2">
                          {cateringStripPageCount > 1 ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                tabIndex={cateringStripOpen ? 0 : -1}
                                disabled={safeCateringStripPage === 0}
                                onClick={() => setCateringStripPage((p) => Math.max(0, p - 1))}
                                aria-label="Poprzednia strona kateringów"
                                className="grid size-7 place-items-center rounded-lg border border-[#dfd8d0] bg-white text-[#201d1a] transition-colors hover:bg-[#f5f2ee] disabled:opacity-40"
                              >
                                <ChevronLeft className="size-3.5" aria-hidden="true" />
                              </button>
                              <span className="min-w-10 text-center text-[11px] font-bold tabular-nums text-[#5a534c]">
                                {safeCateringStripPage + 1} / {cateringStripPageCount}
                              </span>
                              <button
                                type="button"
                                tabIndex={cateringStripOpen ? 0 : -1}
                                disabled={safeCateringStripPage >= cateringStripPageCount - 1}
                                onClick={() => setCateringStripPage((p) => Math.min(cateringStripPageCount - 1, p + 1))}
                                aria-label="Następna strona kateringów"
                                className="grid size-7 place-items-center rounded-lg border border-[#dfd8d0] bg-white text-[#201d1a] transition-colors hover:bg-[#f5f2ee] disabled:opacity-40"
                              >
                                <ChevronRight className="size-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : <span />}
                          <button
                            type="button"
                            tabIndex={cateringStripOpen ? 0 : -1}
                            onClick={() => setActiveSection('catering')}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                          >
                            Przejdź do pełnej zakładki Katering
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <WorkshopDeliveryStrip orders={orders} selectedId={selectedId} onSelect={selectOrder} />
              {futureBarOrders.length > 0 && (
                <div role="tablist" aria-label="Dzień realizacji zamówień" className="mb-3 inline-flex self-start rounded-2xl border border-[#e5ded6] bg-[#eae5de] p-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!showingFutureBar}
                    onClick={() => setBarDayTab('today')}
                    className={`flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${!showingFutureBar ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961] hover:text-[#211e1b]'}`}
                  >
                    Dziś
                    <span className="tabular-nums text-[#8b827a]">{barOrders.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={showingFutureBar}
                    onClick={() => setBarDayTab('future')}
                    className={`flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${showingFutureBar ? 'bg-sky-600 text-white shadow-sm' : 'text-sky-800 hover:bg-sky-50'}`}
                  >
                    {futureBarLabel}
                    <span className={`grid min-w-5 place-items-center rounded-lg px-1 py-0.5 text-[11px] leading-none tabular-nums ${showingFutureBar ? 'bg-white/25' : 'bg-sky-100 text-sky-900'}`}>
                      {futureBarOrders.length}
                    </span>
                  </button>
                </div>
              )}
              {!showingFutureBar && (
                <nav aria-label="Status zamówień" className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-[#e5ded6] bg-[#eae5de] p-1 sm:mb-5 lg:hidden">
                  {activeStatuses.map((status) => <button key={status} type="button" onClick={() => setActiveStatus(status)} aria-pressed={activeStatus === status} className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 transition-all duration-200 ${activeStatus === status ? 'bg-white text-[#211e1b] shadow-sm' : 'text-[#706961] hover:text-[#211e1b]'}`}><span className="text-lg font-black leading-none tabular-nums">{counts[status]}</span><span className="truncate text-[10px] font-semibold uppercase tracking-wide">{status === 'preparing' ? 'W realizacji' : statusLabels[status]}</span></button>)}
                </nav>
              )}
              <div className="grid min-h-0 flex-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_350px] xl:grid-rows-[minmax(0,1fr)] 2xl:grid-cols-[minmax(0,1fr)_380px]">
                {showingFutureBar ? (
                  <div className="animate-in fade-in duration-150 motion-reduce:animate-none flex min-w-0 flex-col gap-4 xl:-m-1 xl:max-h-[calc(100%+0.5rem)] xl:overflow-y-auto xl:overscroll-contain xl:p-1 xl:pb-16">
                    {futureBarGroups.map(([key, group]) => {
                      const items = group.items.filter((order) => matchingFutureOrders.includes(order))
                      if (items.length === 0) return null
                      return (
                        <section key={key} className="flex flex-col gap-2.5">
                          <div className="flex items-center gap-2 px-0.5">
                            <h2 className="text-[15px] font-bold tracking-tight text-sky-900">{group.label}</h2>
                            <span className="grid min-w-6 place-items-center rounded-full bg-sky-600 px-2 py-0.5 text-[11px] font-bold text-white">{items.length}</span>
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-3">
                            {items.map(renderCard)}
                          </div>
                        </section>
                      )
                    })}
                    {matchingFutureOrders.length === 0 && <div className="rounded-2xl border border-dashed border-[#d8d0c7] bg-white/50 px-4 py-8 text-center text-[12px] text-[#847c74]">Brak pasujących zamówień.</div>}
                  </div>
                ) : (
                  <div className="animate-in fade-in duration-150 motion-reduce:animate-none grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-3 xl:-m-1 xl:max-h-[calc(100%+0.5rem)] xl:overflow-y-auto xl:overscroll-contain xl:p-1 xl:pb-16">
                    {activeStatuses.map((status) => {
                      const laneOrders = matchingOrders.filter((order) => boardStatus(order) === status)
                      return <section key={status} aria-labelledby={`lane-${status}`} className={`${status !== activeStatus ? 'hidden lg:block' : ''} min-w-0`}>
                        <div className="mb-2.5 hidden items-center justify-between gap-2 px-0.5 sm:mb-3 lg:flex"><h2 id={`lane-${status}`} className="text-[15px] font-bold tracking-tight text-[#211e1b]">{status === 'preparing' ? 'W realizacji' : statusLabels[status]}</h2><span className={`grid min-w-6 place-items-center rounded-full px-2 py-0.5 text-[11px] font-bold text-white ${laneColors[status]}`}>{counts[status]}</span></div>
                        <div className="flex flex-col gap-2.5 sm:gap-3">{laneOrders.map(renderCard)}{laneOrders.length === 0 && <div className="rounded-2xl border border-dashed border-[#d8d0c7] bg-white/50 px-4 py-8 text-center text-[12px] text-[#847c74]">{search ? 'Brak pasujących zamówień.' : 'Brak zamówień w tej kolejce.'}</div>}</div>
                      </section>
                    })}
                  </div>
                )}
                <aside key={selectedOrder?.id ?? 'none'} aria-label="Szczegóły wybranego zamówienia" className="animate-in fade-in duration-150 motion-reduce:animate-none hidden h-full min-h-0 overflow-y-auto overscroll-contain rounded-2xl xl:block">{selectedOrder ? <div className="pb-24"><WorkshopOrderDetails order={selectedOrder} permissions={permissions} scrollWhole previewTab onSettle={() => openSettle(selectedOrder)} onAction={(action, value) => requestAction(selectedOrder, action, undefined, value)} onCancelOrder={() => void openCancel(selectedOrder)} onEditItem={(index) => void openItemEditor(selectedOrder, index)} onRefund={() => { setMobileDetailsOpen(false); setRefundOrder(selectedOrder) }} /></div> : <div className="grid h-full place-items-center rounded-2xl border border-dashed border-[#d8d0c7] text-[12px] text-[#847c74]">Wybierz zamówienie</div>}</aside>
              </div>
            </>}
            <p className="mt-4 text-center text-[10px] text-[#938b83] xl:hidden">Zamówienia aktualizowane na żywo</p>
          </div> : <div className={`workshop-settings flex min-w-0 flex-1 flex-col ${activeSection === 'history' ? 'xl:min-h-0' : ''}`}>{activeSection === 'catering' ? ((isManager || userRole === 'kelner') ? <WorkshopCatering barMode onSentToBoard={() => { setActiveSection('orders'); setView('cashier'); setActiveStatus('preparing') }} /> : null) : activeSection === 'history' ? <WorkshopOrderHistory permissions={permissions} canDelete={isManager} onAction={runAction} onRefund={setRefundOrder} onSettle={openSettle} /> : activeSection === 'customers' ? (permissions.canManage ? <WorkshopCustomers userRole={userRole} /> : null) : activeSection === 'club' ? (isManager ? <WorkshopMarketing userRole={userRole} /> : null) : activeSection === 'points' ? (permissions.canManage ? <WorkshopPointsRecovery /> : null) : activeSection === 'marketing' ? (isManager ? <WorkshopMarketing userRole={userRole} /> : null) : activeSection === 'reports' && isManager ? <WorkshopDayReports /> : activeSection === 'reports' && userRole === 'kelner' ? <WorkshopBarCashReports /> :           activeSection === 'settings' && (userRole === 'kuchnia' || userRole === 'kelner') ? <WorkshopSettingsPage description="Ustawienia tego urządzenia i stanowiska." tabs={[
            ...(userRole === 'kelner' ? [{ id: 'payments', label: 'Płatności', description: 'Wyłącz formę płatności, gdy np. nie działa terminal. Klienci od razu jej nie zobaczą.', icon: CreditCard, content: <WorkshopPaymentMethods /> }] : []),
            { id: 'device', label: 'To urządzenie', description: 'Dotyczy tylko tego tabletu lub komputera.', icon: MonitorSmartphone, content: <><WorkshopNotificationSettings station={userRole === 'kuchnia' ? 'kitchen' : 'cashier'} />{userRole === 'kelner' && nativeAndroid && <div className="overflow-hidden rounded-2xl border border-[#e8e2db] bg-white shadow-[0_1px_2px_rgba(33,30,27,0.04)]"><WorkshopPosnetSettings defaultOpen={posnetSetupRequested} /></div>}{userRole === 'kelner' && <WorkshopTrainingSettings onStart={() => setTrainingActive(true)} />}<WorkshopAccountSignOutCard userEmail={userEmail} userRole={userRole} onSignOut={() => void signOut()} /></> },
          ]} /> : activeSection === 'settings' && isManager ? <WorkshopSettingsPage description="Lokal, zamówienia online, zespół i to urządzenie – w jednym miejscu." initialTab={posnetSetupRequested ? 'device' : undefined} tabs={[
            { id: 'hours', label: 'Godziny', description: 'Kiedy lokal jest otwarty i do kiedy przyjmujemy zamówienia online.', icon: Clock, content: <WorkshopOpeningHours /> },
            { id: 'online', label: 'Zamówienia online', description: 'Minimalny koszyk, strefy dostawy i opakowania. Zmiany od razu widzą klienci.', icon: ShoppingBag, content: <WorkshopOnlineOrderSettings /> },
            { id: 'payments', label: 'Płatności', description: 'Wyłącz formę płatności, gdy np. nie działa terminal. Klienci od razu jej nie zobaczą.', icon: CreditCard, content: <WorkshopPaymentMethods /> },
            { id: 'ksef', label: 'KSeF', description: 'E-faktury FA(3) i połączenie z Krajowym Systemem e-Faktur 2.0.', icon: FileCheck2, badge: ksefAlertCount, content: <WorkshopKsefSettings /> },
            { id: 'team', label: 'Zespół', description: 'Konta pracowników i ich role.', icon: Users, content: <WorkshopUserManagement currentUserId={userId} currentUserRole={userRole as 'admin' | 'szef'} /> },
            { id: 'employee-discounts', label: 'Zniżki pracownicze', description: 'Kody rabatowe dla zespołu – przy barze i opcjonalnie online na koncie pracownika.', icon: BadgePercent, content: <WorkshopEmployeeDiscounts /> },
            { id: 'device', label: 'To urządzenie', description: 'Dotyczy tylko tego tabletu lub komputera.', icon: MonitorSmartphone, content: <><WorkshopNotificationSettings station={view} />{nativeAndroid && <div className="overflow-hidden rounded-2xl border border-[#e8e2db] bg-white shadow-[0_1px_2px_rgba(33,30,27,0.04)]"><WorkshopPosnetSettings defaultOpen={posnetSetupRequested} /></div>}<WorkshopTrainingSettings onStart={() => setTrainingActive(true)} /><WorkshopAccountSignOutCard userEmail={userEmail} userRole={userRole} onSignOut={() => void signOut()} /></> },
            { id: 'push', label: 'Powiadomienia', description: 'Powiadomienia push do klientów z zainstalowaną aplikacją.', icon: Megaphone, content: <WorkshopBroadcastPush /> },
            { id: 'documentation', label: 'Dokumentacja', description: 'Dokumenty lokalu i instrukcje – widzą je tylko szef i admin.', icon: FileText, content: <WorkshopDocumentation /> },
          ]} /> : activeSection === 'menu' ? <WorkshopMenuManagement canToggle={isManager || userRole === 'kuchnia' || userRole === 'kelner'} canEdit={isManager} /> : <WorkshopDemoSection section={activeSection} orders={orders} />}</div>}
        </main>
      </div>


      <Dialog open={mobileDetailsOpen && !!selectedOrder} onOpenChange={setMobileDetailsOpen}>
        <DialogContent showCloseButton={false} aria-describedby={undefined} className="workshop-dashboard fixed inset-0 top-0 left-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 ring-0 data-open:zoom-in-100 data-closed:zoom-out-100 md:top-1/2 md:left-1/2 md:h-auto md:max-h-[92dvh] md:w-full md:max-w-xl md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:ring-1 md:ring-foreground/10">
          <DialogTitle className="sr-only">Szczegóły zamówienia {selectedOrder?.id}</DialogTitle>
          {selectedOrder && <div className="flex h-full min-h-0 flex-1 flex-col md:h-auto md:max-h-[calc(90dvh/var(--ui-zoom,1))]"><WorkshopOrderDetails order={selectedOrder} permissions={permissions} fullscreenMobile onSettle={() => openSettle(selectedOrder)} onClose={() => setMobileDetailsOpen(false)} onAction={(action, value) => requestAction(selectedOrder, action, undefined, value)} onCancelOrder={() => void openCancel(selectedOrder)} onEditItem={(index) => void openItemEditor(selectedOrder, index)} onRefund={() => { setMobileDetailsOpen(false); setRefundOrder(selectedOrder) }} /></div>}
        </DialogContent>
      </Dialog>

      {editSession.order && <WorkshopNewOrderDialog key={`edit-${editSession.id}`} open checkingReceipt={editSession.checkingReceipt} onOpenChange={(open) => { if (!open) setEditSession((current) => ({ ...current, order: null, checkingReceipt: false })) }} editOrder={editSession.order} onCustomItem={() => { const order = editSession.order; setEditSession((current) => ({ ...current, order: null, checkingReceipt: false })); if (order) setItemTarget({ order, index: null }) }} />}
      <WorkshopItemDialog target={itemTarget} onClose={() => setItemTarget(null)} onSaved={() => setItemTarget(null)} onRemove={(order, index) => { setItemTarget(null); void runAction(order, 'cancel_item', index, 'true') }} />
      <WorkshopRefundDialog order={refundOrder} onClose={() => setRefundOrder(null)} />

      <Dialog open={!!cancelTarget} onOpenChange={(open) => { if (!open) setCancelTarget(null) }}>
        <DialogContent className="workshop-dashboard sm:max-w-sm">
          {cancelShown && hasRefundableItems(cancelShown) ? <>
            <DialogHeader><DialogTitle>Nie można anulować {cancelShown.id}</DialogTitle><DialogDescription>Paragon do tego zamówienia jest już wydrukowany. Najpierw zrób zwrot w szczegółach zamówienia, potem anuluj.</DialogDescription></DialogHeader>
            <DialogFooter><Button variant="outline" onClick={() => setCancelTarget(null)}>Rozumiem</Button></DialogFooter>
          </> : <>
            <DialogHeader><DialogTitle>{cancelShown?.status === 'new' ? 'Odrzucić' : 'Anulować'} {cancelShown?.id}?</DialogTitle><DialogDescription>Zamówienie zniknie z baru i kuchni. W razie pomyłki przywrócisz je przyciskiem „Cofnij” albo w zakładce Historia.</DialogDescription></DialogHeader>
            <WorkshopCancelReason value={cancelReason} onChange={setCancelReason} />
            <DialogFooter><Button variant="outline" onClick={() => setCancelTarget(null)}>Wróć</Button><Button variant="destructive" disabled={cancelReason.choice === 'Inny powód' && !cancelReason.custom.trim()} onClick={() => { if (cancelTarget) void runAction(cancelTarget, 'cancel_order', undefined, cancelReasonText(cancelReason)); setCancelTarget(null) }}>{cancelShown?.status === 'new' ? 'Tak, odrzuć' : 'Tak, anuluj'}</Button></DialogFooter>
          </>}
        </DialogContent>
      </Dialog>


      <Dialog open={!!restoreCancelled} onOpenChange={(open) => { if (!open) setRestoreCancelled(null) }}>
        <DialogContent className="workshop-dashboard sm:max-w-sm">
          <DialogHeader><DialogTitle>Przywrócić {restoreCancelledShown?.id}?</DialogTitle><DialogDescription>Klient anulował to zamówienie. Przywróć je tylko, jeśli klient się rozmyślił (np. zadzwonił) – wróci na bar i kuchnię jako aktywne.</DialogDescription></DialogHeader>
          <DialogFooter><Button variant="outline" onClick={() => setRestoreCancelled(null)}>Wróć</Button><Button onClick={() => { if (restoreCancelled) void runAction(restoreCancelled, 'restore_order'); setRestoreCancelled(null) }}>Przywróć jako aktywne</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <WorkshopProblemDialog target={problemTarget} onClose={() => setProblemTarget(null)} onSubmit={(target, reason) => {
        const order = ordersRef.current.find((item) => item.id === target.orderId)
        if (order) void runAction(order, 'report_problem', target.item.index, reason)
        setProblemTarget(null)
      }} />
      <WorkshopSettleDialog order={settleOrder} onClose={() => void closeSettle()} onPrintFailed={() => void settlePrintFailed()}
        saveState={settleSave?.state ?? null}
        onRetrySave={settleSave ? () => void savePaidOrder(settleSave.entry) : undefined}
        onEditDraft={settleSave ? () => { const { entry } = settleSave; pendingSettleRef.current = null; setSettleSave(null); setSettleOrder(null); editDraft(entry) } : undefined}
          onDiscardDraft={settleSave?.state.status === 'error' ? () => discardUnsaved(settleSave.entry) : undefined} />
      <WorkshopEmergencyCloseDialog order={emergencyShown} open={!!emergencyTarget} onClose={() => setEmergencyTarget(null)} onConfirm={(order, value) => {
        setEmergencyTarget(null)
        const latest = ordersRef.current.find((item) => item.databaseId === order.databaseId) ?? order
        void runAction(latest, 'hand_off', undefined, value ? `emergency:${value}` : 'emergency')
      }} />
      <WorkshopPrintDialog order={handOffTarget?.mode === 'print' ? handOffTarget.order : null} onClose={() => setHandOffTarget(null)} onHandOff={handOffLatest} />
      <WorkshopPaymentDialog order={handOffTarget?.mode === 'pay' ? handOffTarget.order : null} onClose={() => setHandOffTarget(null)} onHandOff={handOffLatest} />
      <WorkshopReceiptRecoveryDialog />
    </div>
  )
}

function WorkshopAccountSignOutCard({ userEmail, userRole, onSignOut }: { userEmail: string; userRole: UserRole; onSignOut: () => void }) {
  const roleLabel = userRole === 'admin' ? 'Administrator' : userRole === 'szef' ? 'Szef' : userRole
  return (
    <SettingsCard
      icon={LogOut}
      iconClassName="bg-red-50 text-red-600"
      title="Konto i sesja"
      description={
        <span>
          Zalogowano jako <strong className="font-semibold text-[#211e1b]">{userEmail}</strong> ({roleLabel}). Wylogowanie dotyczy tylko tego urządzenia.
        </span>
      }
      action={
        <Button type="button" variant="destructive" onClick={onSignOut} className="w-full gap-2 rounded-xl sm:w-auto">
          <LogOut className="size-4" aria-hidden="true" />
          Wyloguj się
        </Button>
      }
    />
  )
}

function warsawClockMinutes(nowMs: number) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(nowMs))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return {
    dayKey: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  }
}

/** Isolated badge subscribing to the shared clock so only this pill updates near the catering time. */
function CateringStripCountdown({ eventDate, timeSlot }: { eventDate: string; timeSlot: string }) {
  const now = useNow()
  if (now === null) return null
  const match = /^(\d{1,2}):(\d{2})/.exec(timeSlot.trim())
  if (!match) return null
  const current = warsawClockMinutes(now)
  if (eventDate !== current.dayKey) return null
  const targetMinutes = Number(match[1]) * 60 + Number(match[2])
  const diffMinutes = targetMinutes - current.minutes
  if (diffMinutes > 60) return null

  const urgent = diffMinutes <= 20
  const late = diffMinutes < 0
  const label = late
    ? `po czasie ${Math.abs(diffMinutes)} min`
    : diffMinutes === 0
    ? 'teraz'
    : `za ${diffMinutes} min`

  return (
    <span
      role="timer"
      aria-live="off"
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums leading-none ${
        urgent
          ? 'bg-red-600 text-white'
          : 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300'
      }${late ? ' animate-pulse motion-reduce:animate-none' : ''}`}
    >
      <Clock className="size-3" aria-hidden="true" />
      {label}
    </span>
  )
}

function HeaderClock() {
  const now = useNow()
  return <div className="hidden min-w-[66px] text-right sm:block"><p className="text-[14px] font-bold leading-tight tabular-nums">{now ? new Date(now).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }) : '—:—'}</p><p className="mt-0.5 text-[10px] text-[#756e67]">{now ? new Date(now).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', timeZone: 'Europe/Warsaw' }) : 'Warsztat'}</p></div>
}
