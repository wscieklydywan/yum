import type { ChallengeStage, ChallengeVerify } from './christmas'

export const CHRISTMAS_ADMIN_KEY = '/api/workshop/christmas'

export type PrizeItem = { name: string; quantity: number; product_id?: string; choice?: boolean }
export type ChristmasPrizeConfig = { place: number; title: string; short: string; items: PrizeItem[] }

export type ChristmasAdminSettings = {
  starts_at: string
  ends_at: string
  prizes: ChristmasPrizeConfig[]
  runner_up_stars: number
  gift_runner_up_stars: number
  coupon_days: number
  finalized_at: string | null
}

export type ChristmasAdminChallenge = {
  key: string
  title: string
  description: string
  stars: number
  verify: ChallengeVerify
  target: number
  threshold: number
  stage: ChallengeStage
  reward_title: string | null
  reward_items: PrizeItem[]
  active: boolean
  sort: number
}

export type ChallengeStat = {
  key: string
  completed: number
  claimed: number
  stars_issued: number
  coupons: number
  coupons_used: number
}

export type ChristmasStats = {
  players: number
  games: number
  today_games: number
  today_players: number
  flagged: number
  avg_best: number
  median_best: number
  top_score: number
  games_per_player: number
  gift?: { players: number; games: number; median_best: number; top_score: number; games_per_player: number }
  both_games_players?: number
  buckets: { label: string; count: number }[]
  daily: { day: string; games: number; gift_games?: number; players: number }[]
  challenges: ChallengeStat[]
  claimers: number
  participants: number
  club_members: number
  participant_orders: number
  participant_revenue: number
  other_orders: number
  other_customers: number
  leaderboard: { rank: number; name: string; score: number }[]
}

export type MenuPriceItem = { id: string; name: string; price: number }

export type ChristmasAdminData = {
  settings: ChristmasAdminSettings
  challenges: ChristmasAdminChallenge[]
  stats: ChristmasStats
  menu: MenuPriceItem[]
}

export const VERIFY_LABELS: Record<ChallengeVerify, string> = {
  push: 'Powiadomienia włączone',
  email: 'Zgoda na maile',
  install: 'Aplikacja zainstalowana',
  orders: 'Liczba odebranych zamówień',
  big_order: 'Zamówienie od kwoty',
  game: 'Świąteczny Burger (warstwy)',
  gift: 'Łap Prezenty (punkty)',
  advent: 'Otwarte okienka kalendarza',
  honor: 'Klient potwierdza sam',
  share: 'Unikalne wejścia z linku FB',
  google: 'Opinia Google (sprawdzana ręcznie)',
}

/** Wartość pozycji w cenach menu (zł). Nieznane pozycje liczone jako 0. */
export function itemsMenuValue(items: PrizeItem[], menu: MenuPriceItem[]) {
  const byId = new Map(menu.map((item) => [item.id, item.price]))
  const byName = new Map(menu.map((item) => [item.name.toLowerCase(), item.price]))
  return items.reduce((sum, item) => sum + item.quantity * (byId.get(item.product_id ?? '') ?? byName.get(item.name.toLowerCase()) ?? 0), 0)
}

export const itemsToText = (items: PrizeItem[]) => items.map((item) => `${item.quantity}x ${item.name}`).join('\n')
export const textToItems = (text: string): PrizeItem[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\d+)\s*[x×*]\s*(.+)$/i)
      return match ? { quantity: Number(match[1]), name: match[2].trim() } : { quantity: 1, name: line }
    })
