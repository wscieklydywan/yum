'use client'

import { ClubSectionHeader } from './club-section-header'
import { ClubWheelPanel } from './club-wheel-panel'
import { ClubGroup } from './club-member-sections'
import { ChristmasStackGame } from './christmas/christmas-stack-game'
import { ChristmasGiftGame } from './christmas/christmas-gift-game'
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
  return (
    <div className="flex min-w-0 flex-col gap-6 sm:gap-8">
      <ClubSectionHeader eyebrow="Więcej niż jedzenie" title="Mała gra. Wielka frajda." description="Twoja codzienna porcja zabawy, Stars i pysznych nagród." />
      <ClubGroup id="club-christmas-game" title="Świąteczne gry" description="Burger: TOP 10 wygrywa nagrody. Prezenty: punkty odblokowują zadania.">
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <ChristmasStackGame />
          <ChristmasGiftGame />
        </div>
      </ClubGroup>
      <div id="club-christmas-challenges" className="min-w-0 scroll-mt-24">
        <ChristmasChallenges onPointsChange={onPointsChange} onOpenMenu={onOpenMenu} onShowCoupons={onShowCoupons} />
      </div>
      <ChristmasLeaderboard />
      <ClubGroup id="club-daily-game" title="Spróbuj szczęścia" description="Codziennie jedno darmowe zakręcenie">
        <div className="min-w-0 xl:max-w-2xl">
          <ClubWheelPanel freeSpinAvailable={freeSpinAvailable} onOpen={onSpin} onFreeSpinReady={onFreeSpinReady} />
        </div>
      </ClubGroup>
    </div>
  )
}
