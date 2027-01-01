import type { Product } from './menu'

export const OPEN_RESERVATION_EVENT = 'yummy:open-reservation'
export const OPEN_BOX_CHOICE_EVENT = 'yummy:open-box-choice'

export type OpenReservationDetail = { slug?: string; occasion?: string }
export type OpenBoxChoiceDetail = { slug?: string; product?: Product }

/** Otwiera okno rezerwacji z wyprzedzeniem (inny termin / Sylwester / Business Box). */
export function openReservation(detail: OpenReservationDetail = {}) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<OpenReservationDetail>(OPEN_RESERVATION_EVENT, { detail }))
}

/** Pyta przy Party Boxie czy klient zamawia na dzisiaj czy rezerwuje inny termin. */
export function openBoxChoice(detail: OpenBoxChoiceDetail = {}) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<OpenBoxChoiceDetail>(OPEN_BOX_CHOICE_EVENT, { detail }))
}
