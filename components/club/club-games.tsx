'use client'

import useSWR from 'swr'
import { CHRISTMAS_STATE_KEY, fetchChristmasState } from '@/lib/christmas'
import { ClubSectionHeader } from './club-section-header'
import { ClubWheelPanel } from './club-wheel-panel'
import { ClubGroup } from './club-member-sections'
import { ChristmasLeaderboard } from './christmas/christmas-leaderboard'
import { ChristmasChallenges } from './christmas/christmas-challenges'

export function ClubGames({ freeSpinAvailable, onSpin, onFreeSpinReady, onPointsChange, onOpenMenu, onShowCoupons }: {
  freeSpinAvailable: boolean
  onSpin: () => void
  onFreeSpinReady: () => void
  onPointsChange?: (points: number) => void
  onOpenMenu?: () => void
  onShowCoupons?: () => void
}) {
  const { data: event } = useSWR(CHRISTMAS_STATE_KEY, fetchChristmasState)
  const showLeaderboard = Boolean(event?.finalized && event?.showcase !== false)

  return (
    <div className="flex min-w-0 flex-col gap-6 sm:gap-8">
      <ClubSectionHeader
        eyebrow="Więcej Stars na koncie"
        title="Wyzwania i bonusy"
        description="Zbieraj punkty za proste akcje, sprawdzaj ranking i zakręć kołem każdego dnia."
      />

      <div id="club-christmas-challenges" className="min-w-0 scroll-mt-28">
        <ChristmasChallenges onPointsChange={onPointsChange} onOpenMenu={onOpenMenu} onShowCoupons={onShowCoupons} />
      </div>

      <ClubGroup id="club-daily-game" title="Spróbuj szczęścia" description="Codziennie jedno darmowe zakręcenie">
        <div className="min-w-0 xl:max-w-2xl">
          <ClubWheelPanel freeSpinAvailable={freeSpinAvailable} onOpen={onSpin} onFreeSpinReady={onFreeSpinReady} />
        </div>
      </ClubGroup>

      {showLeaderboard && <ChristmasLeaderboard onShowCoupons={onShowCoupons} />}
    </div>
  )
}
