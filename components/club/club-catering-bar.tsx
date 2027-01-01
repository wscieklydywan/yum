'use client'

import { useEffect, useState } from 'react'
import { CateringAnnouncementBar } from '@/components/catering/catering-announcement-bar'
import { openClubCatering } from '@/lib/club-events'

/** Pasek cateringu przypięty razem z nagłówkiem Yummy Club - w klubie otwiera katering bez opuszczania aplikacji. */
export function ClubCateringBar({ inMemberArea = false }: { inMemberArea?: boolean }) {
  const [hasMemberView, setHasMemberView] = useState(inMemberArea)

  useEffect(() => {
    setHasMemberView(inMemberArea)
  }, [inMemberArea])

  return hasMemberView ? (
    <CateringAnnouncementBar onSelect={openClubCatering} />
  ) : (
    <CateringAnnouncementBar href="/yummy-club/catering" />
  )
}
