import type { Metadata } from 'next'
import { ClubPageHeader } from '@/components/club/club-page-header'
import { ClubHero } from '@/components/club/club-hero'
import { ClubBenefits } from '@/components/club/club-benefits'
import { ChristmasWinnersPublicStrip } from '@/components/club/christmas/christmas-winners-strip'
import { ClubAuthPanel } from '@/components/club/club-auth-panel'
import { ClubMemberArea } from '@/components/club/club-member-area'
import { ClubPhoneGate } from '@/components/club/club-phone-gate'
import { ClubInstallBanner } from '@/components/club/club-install-banner'
import { ClubHeroSlider } from '@/components/yummy/hero'
import { createClient } from '@/lib/supabase/server'
import { getCachedCateringPackages, getCachedPromotions } from '@/lib/public-cache'
import { getPublicInfo } from '@/lib/public-info'
import { loadPublicHomeSlides } from '@/lib/home-slides-public'
import { ensureCustomerProfile } from '@/lib/customer-profile'
import { loadCustomerOrders } from '@/lib/customer-orders-server'
import { packages as defaultCateringPackages } from '@/lib/catering'
import { isFreeSpinAvailable, type PointTransaction } from '@/lib/loyalty'

export const metadata: Metadata = {
  title: 'Yummy Club – program lojalnościowy, kupony i punkty',
  description:
    'Twoja strefa Yummy Club: zamawiaj burgery, sprawdzaj saldo Stars, odbieraj nagrody i kupony oraz zarządzaj swoim kontem. Darmowy klub Yummy Rybnik.',
  alternates: { canonical: '/yummy-club' },
  openGraph: { url: '/yummy-club', title: 'Yummy Club – Yummy Rybnik' },
  manifest: '/yummy-club/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Yummy Club', statusBarStyle: 'default' },
  icons: { apple: '/club-apple-icon.png' },
}

export default async function YummyClubPage({ searchParams }: { searchParams: Promise<{ error?: string; sledz?: string; zakladka?: string }> }) {
  const { error, sledz, zakladka } = await searchParams
  const trackOrder = typeof sledz === 'string' && /^\d{1,10}$/.test(sledz) ? sledz : null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const [profile, transactionsResult, promotions, homeSlides, initialOrders, cateringPackages] = user
    ? await Promise.all([
        ensureCustomerProfile(user),
        supabase
          .from('point_transactions')
          .select('id, amount, kind, note, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(5),
        getCachedPromotions(),
        loadPublicHomeSlides().catch(() => null),
        loadCustomerOrders(user.id).catch(() => null),
        getCachedCateringPackages().catch(() => defaultCateringPackages.filter((p) => (p.status ?? 'active') !== 'hidden')),
      ])
    : [null, null, [], null, null, undefined]

  const isActiveMember = Boolean(user && profile?.phone)
  const initialTab = trackOrder
    ? 'home'
    : zakladka === 'gry' || zakladka === 'bonusy' || zakladka === 'wyzwania'
      ? 'game'
      : zakladka === 'catering' || zakladka === 'katering'
        ? 'catering'
        : 'home'

  return (
    // The document scrolls (not this box), so mobile browser toolbars can hide while scrolling.
    <div id="club-scroll" className={`relative isolate min-h-svh bg-background ${isActiveMember ? 'club-member-page' : ''}`}>
      <ClubPageHeader isMember={Boolean(user && profile)} inMemberArea={isActiveMember} />
      <main className={`mx-auto w-full px-4 sm:px-6 lg:px-8 lg:pb-16 ${isActiveMember ? 'max-w-[1440px] pb-0 pt-5 sm:pt-7 lg:pt-10' : 'max-w-6xl pb-10'}`}>
        {!isActiveMember && <ClubInstallBanner />}
        {user && profile && !profile.phone ? (
          <ClubPhoneGate defaultName={profile.fullName ?? ''} />
        ) : user && profile ? (
          <ClubMemberArea
            email={user.email ?? ''}
            fullName={profile.fullName}
            phone={profile.phone}
            address={profile.address ?? null}
            role={profile.role}
            initialPoints={profile.points}
            statusPoints={profile.statusPoints}
            savings={profile.savings}
            promotions={promotions.filter((promotion) => promotion.online || promotion.in_store)}
            freeSpinAvailable={isFreeSpinAvailable(profile.lastFreeSpinAt)}
            initialTransactions={(transactionsResult?.data ?? []) as PointTransaction[]}
            initialOrders={initialOrders ?? undefined}
            cateringPackages={cateringPackages}
            trackOrder={trackOrder}
            initialTab={initialTab}
            slider={<ClubHeroSlider />}
            feedHidden={homeSlides?.body.clubFeedHidden ?? []}
            clubTiles={homeSlides?.body.clubTiles}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 pt-2 lg:grid-cols-[minmax(0,1fr)_27rem] lg:grid-rows-[auto_1fr] lg:gap-x-16 lg:gap-y-10 lg:pt-10">
            <ClubHero />
            <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <ClubAuthPanel
                initialNotice={error === 'auth' ? 'Link wygasł lub jest nieprawidłowy. Zaloguj się lub poproś o nowy.' : ''}
              />
            </div>
            <div className="flex flex-col gap-6">
              <ChristmasWinnersPublicStrip />
              <ClubBenefits rate={(await getPublicInfo()).loyalty.rate} />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
