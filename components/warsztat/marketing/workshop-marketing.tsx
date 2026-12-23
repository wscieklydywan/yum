'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { SWRConfig } from 'swr'
import { ArrowLeft, ChevronRight, Menu } from 'lucide-react'
import { MARKETING_VIEW_KEY, marketingItems as allItems, marketingSections as sections } from './marketing-nav'
import { WorkshopClubTiers } from '../workshop-club-tiers'
import { LoyaltyRateCard } from '../workshop-club-tools'
import { WorkshopCustomers } from '../workshop-customers'
import { usePointsRecoveryRequests, WorkshopPointsRecovery } from '../workshop-points-recovery'
import { usePendingReviews } from './use-pending-reviews'
import { WorkshopRewardsEconomics } from './workshop-rewards-economics'
import { WorkshopPointsPayment } from './workshop-points-payment'
import { WorkshopEngagement } from './workshop-engagement'
import { WorkshopCustomerPush } from './workshop-customer-push'
import type { UserRole } from '../workshop-access'
import { WorkshopAdvent } from './workshop-advent'
import { WorkshopHomeSlides } from './workshop-home-slides'
import { WorkshopChristmas } from './workshop-christmas'
import { ChristmasEconomics } from './christmas-economics'
import { cn } from '@/lib/utils'
import { useHistoryView } from '@/lib/use-history-view'
import { MarketingOverview } from './marketing-overview'
import { MarketingDashboard } from './marketing-dashboard'
import { MarketingStatsView } from './marketing-stats'
import { WorkshopWheelPrizes } from '../workshop-wheel-prizes'
import { WorkshopPromoCodes } from './workshop-promo-codes'
import { WorkshopPromotions } from './workshop-promotions'
import { WheelSettings } from './wheel-settings'
import { WorkshopInstallQr } from './workshop-install-qr'
import { ProfitView } from '../analytics/profit-view'
import { CostsView } from '../analytics/costs-view'
import { MarginsView } from '../analytics/margins-view'
import { BurgerBuilderView } from '../analytics/burger-builder-view'
import { FixedCostsView } from '../analytics/fixed-costs-view'
import { CampaignsView } from '../analytics/campaigns-view'
import { PromoCalculator } from '../analytics/promo-calculator'
import { CustomersAnalyticsView } from '../analytics/customers-view'
import { OperationsView } from '../analytics/operations-view'
import { WorkshopAbout } from './workshop-about'
import { WorkshopCatering } from './workshop-catering'
import { BrandIdentity } from './brand/brand-identity'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

// One cache policy for the whole marketing panel (see AGENTS.md): no timers, no focus refetch, no polling.
// Settings load once and are updated after a save (mutate) or via a Broadcast signal. Stats hooks opt into
// `STATS_SWR`: each visit sends one conditional request that the server answers with 304 while data is unchanged.
const MARKETING_SWR = { revalidateOnFocus: false, revalidateIfStale: false, keepPreviousData: true }

function usePendingBadges() {
  const { total: reviews } = usePendingReviews()
  const { data: recovery } = usePointsRecoveryRequests(true)
  const pendingRecovery = recovery?.pending.length ?? 0
  return { total: reviews + pendingRecovery, forItem: (id: string) => (id === 'club-engagement' ? reviews : id === 'club-recovery' ? pendingRecovery : 0) }
}

function PendingBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return <span aria-label={`Do sprawdzenia: ${count}`} className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{count}</span>
}

function SectionNav({ activeId, onSelect, compact }: { activeId: string; onSelect: (id: string) => void; compact?: boolean }) {
  const badges = usePendingBadges()
  return (
    <nav aria-label="Działy marketingu" className="flex flex-col gap-4">
      {sections.map((section) => (
        <div key={section.id} className="flex flex-col gap-0.5">
          <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">{section.label}</p>
          {section.items.map(({ id, label, hint, icon: Icon }) => {
            const selected = id === activeId
            return (
              <button
                key={id}
                type="button"
                aria-current={selected ? 'page' : undefined}
                onClick={() => onSelect(id)}
                className={cn(
                  'group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                  selected ? 'bg-primary/10 font-bold text-primary' : 'font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900',
                )}
              >
                <Icon className={cn('size-4 shrink-0', selected ? 'text-primary' : 'text-zinc-400 group-hover:text-zinc-600')} aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{label}</span>
                  {!compact && <span className="truncate text-[11px] font-normal text-zinc-500">{hint}</span>}
                </span>
                <PendingBadge count={badges.forItem(id)} />
                {!compact && <ChevronRight className="size-4 shrink-0 text-zinc-300" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

// Height of the panel's sticky top bar; the pinned button sits just below it.
const APP_BAR_OFFSET = 72

/** Copy of the header "Działy" button that stays in the top-right corner once the header one scrolls out of view. */
function PinnedSectionsButton({ anchorRef, pending, onOpen }: { anchorRef: RefObject<HTMLElement | null>; pending: number; onOpen: () => void }) {
  const [pinned, setPinned] = useState(false)
  useEffect(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    const observer = new IntersectionObserver(
      ([entry]) => setPinned(!entry.isIntersecting && entry.boundingClientRect.top < APP_BAR_OFFSET),
      { rootMargin: `-${APP_BAR_OFFSET}px 0px 0px 0px` },
    )
    observer.observe(anchor)
    return () => observer.disconnect()
  }, [anchorRef])

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-hidden={!pinned}
      tabIndex={pinned ? 0 : -1}
      style={{ top: APP_BAR_OFFSET }}
      className={cn(
        'fixed right-3 z-30 flex h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-bold text-zinc-700 shadow-lg transition-all duration-200 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none sm:right-5 xl:hidden',
        pinned ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0',
      )}
    >
      <Menu className="size-4" aria-hidden="true" />
      <span>Działy</span>
      <span className="sr-only">marketingu</span>
      <PendingBadge count={pending} />
    </button>
  )
}

export function WorkshopMarketing({ userRole }: { userRole: UserRole }) {
  const [activeId, setActiveId] = useHistoryView<string>(MARKETING_VIEW_KEY, 'overview')
  const [sheetOpen, setSheetOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const badges = usePendingBadges()
  const active = allItems.find((item) => item.id === activeId) ?? allItems[0]
  const isDashboard = active.id === 'overview'

  const open = (id: string) => {
    setActiveId(id)
    setSheetOpen(false)
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      document.querySelector('.workshop-dashboard main')?.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  return (
    <SWRConfig value={MARKETING_SWR}>
    <div className="mx-auto flex w-full min-w-0 max-w-[1600px] gap-6 px-0 py-1 sm:p-5">
            <section aria-labelledby="marketing-panel-title" className="flex min-w-0 flex-1 flex-col gap-4 lg:gap-5">
        <header className="flex items-start gap-3">
          {!isDashboard && (
            <button type="button" onClick={() => open('overview')} className="mt-1 flex size-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 xl:hidden">
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span className="sr-only">Wróć do pulpitu</span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">{isDashboard ? 'Marketing' : active.section.label}</p>
            <h2 id="marketing-panel-title" className="text-balance text-2xl font-black leading-tight tracking-tight text-zinc-900 sm:text-3xl">{isDashboard ? 'Pulpit marketingowy' : active.label}</h2>
            <p className="mt-1 text-sm text-zinc-500">{isDashboard ? 'Program lojalnościowy, promocje, gry i zawartość aplikacji w jednym miejscu.' : active.hint}</p>
          </div>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <PinnedSectionsButton anchorRef={triggerRef} pending={badges.total} onOpen={() => setSheetOpen(true)} />
            <SheetTrigger ref={triggerRef} className="mt-1 flex h-10 shrink-0 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-bold text-zinc-700 shadow-sm hover:bg-zinc-50 xl:hidden">
              <Menu className="size-4" aria-hidden="true" />
              <span>Działy</span>
              <span className="sr-only">marketingu</span>
              <PendingBadge count={badges.total} />
            </SheetTrigger>
            <SheetContent side="right" className="w-[88%] gap-0 overflow-y-auto bg-white p-0">
              <SheetHeader className="border-b border-zinc-100 p-4">
                <SheetTitle className="text-base font-extrabold">Działy marketingu</SheetTitle>
              </SheetHeader>
              <div className="p-3"><SectionNav activeId={active.id} onSelect={open} /></div>
            </SheetContent>
          </Sheet>
        </header>

        {isDashboard ? (
          <MarketingDashboard onOpen={open} />
        ) : active.id === 'stats' ? (
          <MarketingStatsView onOpen={open} />
        ) : (
          <div className="min-w-0 sm:overflow-hidden sm:rounded-2xl sm:border sm:border-zinc-200/80 sm:bg-white">
            <Panel id={active.id} userRole={userRole} onOpen={open} />
          </div>
        )}
      </section>
    </div>
    </SWRConfig>
  )
}

function Panel({ id, userRole, onOpen }: { id: string; userRole: UserRole; onOpen: (id: string) => void }) {
  const padded = (node: ReactNode) => <div className="sm:p-5">{node}</div>
  const onOpenBudget = () => onOpen('overview-budget')
  switch (id) {
    case 'profit': return padded(<ProfitView onOpen={onOpen} />)
    case 'costs': return padded(<CostsView />)
    case 'margins': return padded(<MarginsView />)
    case 'burger-builder': return padded(<BurgerBuilderView />)
    case 'fixed-costs': return padded(<FixedCostsView />)
    case 'campaigns': return padded(<CampaignsView />)
    case 'promo-calculator': return padded(<PromoCalculator />)
    case 'customer-analytics': return padded(<CustomersAnalyticsView />)
    case 'operations': return padded(<OperationsView />)
    case 'club-tiers': return padded(<WorkshopClubTiers />)
    case 'club-rate': return padded(<LoyaltyRateCard />)
    case 'club-rewards': return padded(<WorkshopRewardsEconomics />)
    case 'club-points-payment': return padded(<WorkshopPointsPayment />)
    case 'club-engagement': return padded(<WorkshopEngagement onOpen={onOpen} />)
    case 'club-push': return padded(<WorkshopCustomerPush />)
    case 'club-customers': return padded(<WorkshopCustomers userRole={userRole} embedded />)
    case 'club-recovery': return padded(<WorkshopPointsRecovery />)
    case 'promotions': return padded(<WorkshopPromotions />)
    case 'codes': return padded(<WorkshopPromoCodes />)
    case 'christmas': return padded(<WorkshopChristmas />)
    case 'christmas-economics': return padded(<ChristmasEconomics />)
    case 'advent': return padded(<WorkshopAdvent />)
    case 'home-slides': return padded(<WorkshopHomeSlides />)
    case 'catering': return padded(<WorkshopCatering />)
    case 'about': return padded(<WorkshopAbout />)
    case 'install-qr': return padded(<WorkshopInstallQr />)
    case 'brand-identity': return padded(<BrandIdentity />)
    case 'wheel':
      return (
        <>
          <div className="sm:px-5 sm:pt-5"><WheelSettings onOpenBudget={onOpenBudget} /></div>
          <WorkshopWheelPrizes />
        </>
      )
    default: return padded(<MarketingOverview onOpen={onOpen} />)
  }
}
