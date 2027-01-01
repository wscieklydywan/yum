/** Asks the Yummy Club member area to switch to its order menu tab (e.g. from the empty cart). */
export const CLUB_OPEN_MENU_EVENT = 'yummy:open-menu'

/** Asks the Yummy Club member area to switch to its catering tab inside the club / PWA. */
export const CLUB_OPEN_CATERING_EVENT = 'yummy:open-catering'

export function openClubCatering() {
  if (typeof window === 'undefined') return
  if (window.location.pathname === '/yummy-club') {
    window.dispatchEvent(new Event(CLUB_OPEN_CATERING_EVENT))
    return
  }
  window.location.assign('/yummy-club/catering')
}
