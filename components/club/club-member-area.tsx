'use client'

import { useCallback, useEffect, useEffectEvent, useState, useTransition, type ReactNode } from 'react'
import useSWR, { SWRConfig } from 'swr'
import { Skeleton } from '@/components/ui/skeleton'
import { MenuListRowsSkeleton } from '@/components/yummy/product-card-skeleton'
import { CUSTOMER_ORDERS_KEY, isTrackableOrder, useCustomerOrders, type CustomerOrder } from '@/lib/use-customer-orders'
import { isComplaintActive } from '@/lib/order-complaints'
import { CLUB_OPEN_GAMES_EVENT } from '@/lib/christmas'
import { CLUB_OPEN_CATERING_EVENT, CLUB_OPEN_MENU_EVENT } from '@/lib/club-events'
import type { CateringPackage } from '@/lib/catering'
import { CateringSection } from '@/components/catering/catering-section'
import { ChristmasChallenges } from './christmas/christmas-challenges'
import { CartSheet } from '@/components/cart/cart-sheet'
import { ProductDialog } from '@/components/yummy/product-dialog'
import { ClubWheelDialog, type SpinResult } from './club-spin-wheel'
import { ClubRewards, type RedeemResult } from './club-rewards'
import { ClubBottomNav, ClubDesktopNav, type ClubTab } from './club-bottom-nav'
import { ClubInstallBanner } from './club-install-banner'
import { ClubPointsBurst } from './club-points-burst'
import { PwaNotificationPrompt } from '@/components/pwa/pwa-notification-prompt'
import { OrderChatDeepLink } from '@/components/chat/order-chat'
import { ClubActiveCoupons, fetchActiveCoupons, type CouponsTab } from './club-active-coupons'
import { ACTIVE_COUPONS_KEY } from '@/lib/coupons'
import { ClubHighlights } from './club-highlights'
import type { ClubFeedId } from '@/lib/home-slides'
import type { ClubTilesConfig } from '@/lib/club-tiles'
import { ClubPromoCode, type PromoRedeemResult } from './club-promo-code'
import { ClubOrderHistory } from './club-order-history'
import { ClubOrderTracking, ClubPinnedOrderBar, TrackingCardSkeleton } from './club-order-tracking'
import { ClubOrderMenu } from './club-order-menu'
import { ClubOffers } from './club-perks'
import { ClubAccountActions, ClubActivity, ClubGroup } from './club-member-sections'
import { ClubProfileOverview } from './club-profile-overview'
import { ClubHomeHero } from './club-points-card'
import { ClubQuickActions } from './club-quick-actions'
import { ClubAccountSettings, DeleteAccount, type AccountDetails } from './club-account-settings'

const staffRoles = ['admin', 'szef', 'kuchnia', 'kelner', 'kierowca']
import { getTier, type PointTransaction } from '@/lib/loyalty'
import { useWheelConfig } from '@/lib/use-wheel-config'
import { useClubTiers } from '@/lib/use-public-loyalty'
import type { Promotion } from '@/lib/promotions'
import { ClubGames } from './club-games'
import { ClubSectionHeader } from './club-section-header'

type ClubMemberAreaProps = {
  trackOrder?: string | null
  initialTab?: ClubTab
  slider?: ReactNode
  feedHidden?: ClubFeedId[]
  clubTiles?: ClubTilesConfig
  email: string
  fullName: string | null
  phone: string | null
  address?: string | null
  role: string
  initialPoints: number
  statusPoints: number
  savings: number
  promotions: Promotion[]
  freeSpinAvailable: boolean
  initialTransactions: PointTransaction[]
  initialOrders?: CustomerOrder[]
  cateringPackages?: CateringPackage[]
}

export function ClubMemberArea({ initialOrders, ...props }: ClubMemberAreaProps) {
  return (
    <SWRConfig value={initialOrders ? { fallback: { [CUSTOMER_ORDERS_KEY]: initialOrders } } : {}}>
      <ClubMemberAreaInner {...props} />
    </SWRConfig>
  )
}

function ClubMemberAreaInner({
  email,
  fullName,
  phone,
  address = null,
  role,
  initialPoints,
  statusPoints,
  savings,
  promotions,
  freeSpinAvailable: initialFreeSpin,
  initialTransactions,
  trackOrder = null,
  initialTab = 'home',
  slider = null,
  feedHidden = [],
  clubTiles,
  cateringPackages,
}: Omit<ClubMemberAreaProps, 'initialOrders'>) {
  const { data: orders = [] } = useCustomerOrders()
  const { data: activeCoupons } = useSWR(ACTIVE_COUPONS_KEY, fetchActiveCoupons, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    dedupingInterval: 30_000,
  })
  const activeCouponsCount = activeCoupons?.length ?? 0
  const hasTrackedOrder = orders.some((order) => isTrackableOrder(order) || isComplaintActive(order.complaint))
  const { extraSpinCost } = useWheelConfig()
  const clubTiers = useClubTiers()
  const [points, setPoints] = useState(initialPoints)
  const [freeSpinAvailable, setFreeSpinAvailable] = useState(initialFreeSpin)
  const [transactions, setTransactions] = useState(initialTransactions)
  const [wheelOpen, setWheelOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<ClubTab>(initialTab)
  const [pendingTab, setPendingTab] = useState<ClubTab | null>(null)
  const [isPending, startTransition] = useTransition()
  const [couponsTab, setCouponsTab] = useState<CouponsTab>('rewards')
  const [lastTrackOrder, setLastTrackOrder] = useState(trackOrder)
  if (trackOrder !== lastTrackOrder) {
    setLastTrackOrder(trackOrder)
    if (trackOrder) setActiveTab('home')
  }
  const [details, setDetails] = useState<AccountDetails>({ fullName, phone, email, address })
  const displayName = details.fullName?.split(/\s+/)[0] || email.split('@')[0]
  const enableFreeSpin = useCallback(() => setFreeSpinAvailable(true), [])
  const openWheel = () => setWheelOpen(true)
  const currentTab = pendingTab ?? activeTab
  const showTab = (tab: ClubTab) => {
    // Instant jump: smooth-scrolling while the tab content swaps underneath makes the page jump and stutter.
    window.scrollTo({ top: 0, behavior: 'instant' })
    // Firefox (mobile) scrolls inside #club-scroll so its toolbar stays put - see globals.css.
    document.getElementById('club-scroll')?.scrollTo({ top: 0, behavior: 'instant' })
    if (tab === activeTab) {
      setPendingTab(null)
      return
    }
    setPendingTab(tab)
    startTransition(() => {
      setActiveTab(tab)
      setPendingTab(null)
      window.requestAnimationFrame(() => document.getElementById('club-tab-content')?.focus({ preventScroll: true }))
    })
  }
  const showCoupons = (tab: CouponsTab) => {
    setCouponsTab(tab)
    showTab('coupons')
  }
  const showGames = useEffectEvent(() => showTab('game'))
  const showMenu = useEffectEvent(() => showTab('menu'))
  const showCatering = useEffectEvent(() => showTab('catering'))
  useEffect(() => {
    const open = () => showGames()
    const openMenu = () => showMenu()
    const openCatering = () => showCatering()
    window.addEventListener(CLUB_OPEN_GAMES_EVENT, open)
    window.addEventListener(CLUB_OPEN_MENU_EVENT, openMenu)
    window.addEventListener(CLUB_OPEN_CATERING_EVENT, openCatering)
    return () => {
      window.removeEventListener(CLUB_OPEN_GAMES_EVENT, open)
      window.removeEventListener(CLUB_OPEN_MENU_EVENT, openMenu)
      window.removeEventListener(CLUB_OPEN_CATERING_EVENT, openCatering)
    }
  }, [])

  function addTransactions(items: PointTransaction[]) {
    setTransactions((current) => [...items, ...current].slice(0, 5))
  }

  function handleSpin(result: SpinResult) {
    setPoints(result.points)
    setFreeSpinAvailable(false)
    const now = new Date().toISOString()
    addTransactions([
      ...(result.prize > 0 ? [{ id: Date.now(), amount: result.prize, kind: 'spin' as const, note: `Koło fortuny · ${result.label}`, created_at: now }] : []),
      ...(result.free
        ? []
        : [{ id: Date.now() - 1, amount: -extraSpinCost, kind: 'spin_cost' as const, note: 'Dodatkowe zakręcenie', created_at: now }]),
    ])
  }

  function handleRedeem(result: RedeemResult) {
    setPoints(result.points)
    addTransactions([{ id: Date.now(), amount: -result.cost, kind: 'redeem', note: result.reward, created_at: new Date().toISOString() }])
  }

  function handlePromo(result: PromoRedeemResult, promoCode: string) {
    setPoints(result.totalPoints)
    if (result.type === 'points') {
      addTransactions([{ id: Date.now(), amount: result.points, kind: 'promo', note: `Kod ${promoCode}`, created_at: new Date().toISOString() }])
    }
  }

  return (
    <>
      <div className="grid min-w-0 gap-8 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8 lg:pb-8 xl:gap-10">
        <ClubDesktopNav activeTab={currentTab} onNavigate={showTab} displayName={displayName} points={points} couponsCount={activeCouponsCount} />
        <div id="club-tab-content" tabIndex={-1} className="min-w-0 outline-none">
        <ClubPinnedOrderBar activeTab={currentTab} onShowHome={() => showTab('home')} />
        {pendingTab && isPending ? (
          <ClubTabSkeleton tab={pendingTab} hasTrackedOrder={hasTrackedOrder} />
        ) : (
        <>
        {activeTab === 'home' && (
          <div className="flex min-w-0 flex-col gap-7 sm:gap-8">
            <ClubOrderTracking highlight={trackOrder} />
            <div className="min-w-0">
              <ClubHomeHero
                displayName={displayName}
                points={points}
                statusPoints={statusPoints}
                savings={savings}
                onOrder={() => showTab('menu')}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-7 sm:gap-8">
              <ClubQuickActions
                freeSpinAvailable={freeSpinAvailable}
                couponsCount={activeCouponsCount}
                onSpin={openWheel}
                onChallenges={() => showTab('game')}
                onCoupons={() => showCoupons('mine')}
                onCatering={() => showTab('catering')}
              />
              <ClubHighlights
                slider={slider}
                hidden={feedHidden}
                tiles={clubTiles}
                freeSpinAvailable={freeSpinAvailable}
                onSpin={openWheel}
                onOpenGame={() => showTab('game')}
                onPointsChange={setPoints}
              />
              <ChristmasChallenges
                variant="compact"
                onPointsChange={setPoints}
                onOpenMenu={() => showTab('menu')}
                onOpenGame={() => showTab('game')}
                onShowCoupons={() => showCoupons('mine')}
              />
              <ClubOffers promotions={promotions} onShowPromotions={() => showCoupons('public')} onShowMine={() => showCoupons('mine')} />
              <ClubRewards points={points} onRedeemed={handleRedeem} variant="preview" onShowAll={() => showCoupons('rewards')} />
            </div>
          </div>
        )}
        {activeTab === 'menu' && <ClubOrderMenu />}
        {activeTab === 'catering' && (
          <CateringSection variant="club" packages={cateringPackages} onBackToMenu={() => showTab('menu')} />
        )}
        {activeTab === 'coupons' && (
          <ClubActiveCoupons
            promotions={promotions}
            tierPercent={getTier(statusPoints, clubTiers).percent}
            points={points}
            tab={couponsTab}
            onTabChange={setCouponsTab}
            onOpenChallenges={() => showTab('game')}
            rewards={<ClubRewards points={points} onRedeemed={handleRedeem} />}
          >
            <ClubPromoCode onRedeemed={handlePromo} />
          </ClubActiveCoupons>
        )}
        {activeTab === 'game' && (
          <ClubGames freeSpinAvailable={freeSpinAvailable} onSpin={openWheel} onFreeSpinReady={enableFreeSpin} onPointsChange={setPoints} onOpenMenu={() => showTab('menu')} onShowCoupons={() => showCoupons('mine')} />
        )}
        {activeTab === 'profile' && (
          <div className="flex w-full min-w-0 flex-col gap-6 sm:gap-8">
            <ClubSectionHeader eyebrow="Po Twojemu" title="Mój profil" description="Twoje dane, zamówienia i zebrane Stars. Wszystko w jednym miejscu." />
            <ClubProfileOverview
              displayName={displayName}
              fullName={details.fullName}
              email={details.email}
              role={role}
              points={points}
              tierName={getTier(statusPoints, clubTiers).name}
              savings={savings}
              onOrder={() => showTab('menu')}
            />
            <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <ClubAccountSettings details={details} onDetailsChange={setDetails} />
              <div className="flex min-w-0 flex-col gap-3">
                <ClubGroup id="aktywnosc-sekcja" title="Twoja aktywność" description="Zamówienia i historia Twoich Stars">
                  <div className="flex min-w-0 flex-col divide-y divide-border/70 overflow-hidden rounded-3xl border border-border/70 bg-card">
                    <ClubOrderHistory flat onStartOrdering={() => showTab('menu')} />
                    <ClubActivity flat transactions={transactions} />
                  </div>
                </ClubGroup>
                <ClubAccountActions email={email}>
                  <DeleteAccount isStaff={staffRoles.includes(role)} />
                </ClubAccountActions>
              </div>
            </div>
          </div>
        )}
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-5 text-[11px] text-muted-foreground">
          <span className="font-semibold">Yummy Club</span><span>Good burgers. Better days.</span>
        </footer>
        </>
        )}
        </div>
      </div>
      <ProductDialog />
      <CartSheet />
      <ClubWheelDialog
        open={wheelOpen}
        onOpenChange={setWheelOpen}
        points={points}
        freeSpinAvailable={freeSpinAvailable}
        onFreeSpinReady={enableFreeSpin}
        onSpinComplete={handleSpin}
      />
      <ClubInstallBanner floating />
      <PwaNotificationPrompt />
      <OrderChatDeepLink asCustomer />
      <ClubPointsBurst />
      <ClubBottomNav activeTab={currentTab} onNavigate={showTab} couponsCount={activeCouponsCount} />
    </>
  )
}

function ClubTabSkeleton({ tab, hasTrackedOrder = false }: { tab: ClubTab; hasTrackedOrder?: boolean }) {
  return (
    <div role="status" aria-label="Wczytywanie sekcji" className="flex min-w-0 flex-col gap-6 sm:gap-7">
      <span className="sr-only">Wczytywanie...</span>
      {tab === 'home' && hasTrackedOrder && <TrackingCardSkeleton />}

      <div className="flex flex-col gap-2">
        <Skeleton className="h-3 w-32 rounded-full" />
        <Skeleton className="h-8 w-52 rounded-xl sm:h-10 sm:w-64" />
        <Skeleton className="h-4 w-64 max-w-full rounded-lg" />
      </div>

      {tab === 'home' && (
        <>
          <div className="flex max-w-md flex-col gap-3">
            <Skeleton className="h-3.5 w-28 rounded-full" />
            <Skeleton className="h-12 w-48 rounded-2xl sm:h-14" />
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-9 w-36 rounded-full" />
          </div>
          <div className="grid max-w-2xl grid-cols-4 gap-3 sm:gap-4">
            {Array.from({ length: 4 }, (_, idx) => (
              <div key={idx} className="flex flex-col items-center gap-2 py-1.5">
                <Skeleton className="size-12 rounded-full sm:size-15" />
                <Skeleton className="h-3.5 w-14 rounded-full" />
                <Skeleton className="h-3 w-10 rounded-full" />
              </div>
            ))}
          </div>
          <div className="flex gap-3 overflow-hidden lg:grid lg:grid-cols-3">
            <Skeleton className="h-36 w-[82%] shrink-0 rounded-3xl sm:h-44 lg:w-full" />
            <Skeleton className="h-36 w-[82%] shrink-0 rounded-3xl sm:h-44 lg:w-full" />
            <Skeleton className="hidden h-44 rounded-3xl lg:block" />
          </div>
        </>
      )}

      {tab === 'menu' && (
        <>
          <div className="-mx-4 flex gap-2 overflow-hidden border-b border-border/60 px-4 py-2.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
            {Array.from({ length: 6 }, (_, idx) => (
              <Skeleton key={idx} className="h-10 w-28 shrink-0 rounded-full" />
            ))}
          </div>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <Skeleton className="h-7 w-40 rounded-xl" />
            <Skeleton className="h-10 w-full rounded-full md:w-80" />
          </div>
          <MenuListRowsSkeleton count={8} className="-mx-1 sm:mx-0 lg:rounded-3xl" />
        </>
      )}

      {tab === 'catering' && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-56 w-full rounded-3xl" />
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-64 rounded-3xl" />
            <Skeleton className="h-64 rounded-3xl" />
          </div>
        </div>
      )}

      {tab === 'coupons' && (
        <>
          <Skeleton className="h-11 w-full max-w-md rounded-full" />
          <Skeleton className="h-24 w-full rounded-3xl" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-36 rounded-3xl" />
            <Skeleton className="h-36 rounded-3xl" />
          </div>
        </>
      )}

      {tab === 'game' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-48 rounded-3xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      )}

      {tab === 'profile' && (
        <>
          <Skeleton className="h-36 w-full rounded-3xl" />
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <Skeleton className="h-64 rounded-3xl" />
            <Skeleton className="h-64 rounded-3xl" />
          </div>
        </>
      )}
    </div>
  )
}
