import { createClient } from '@/lib/supabase/client'

export const CHRISTMAS_STATE_KEY = 'christmas-state'
export const CHRISTMAS_LEADERBOARD_KEY = 'christmas-leaderboard'
export const CHRISTMAS_CHALLENGES_KEY = 'christmas-challenges'

export type ChristmasPrizeItem = { name: string; quantity: number; choice: boolean }
export type ChristmasPrize = { place: string; title: string; short: string; items?: ChristmasPrizeItem[] }
export type ChristmasWinner = { place: number; name: string; score: number; prize: string; short: string; me?: boolean | null }
export type ChristmasMyWin = { game: ChristmasGameKind; place: number; score: number; prize: string; stars: number; code: string | null; expires_at: string | null }

export type ChristmasState = {
  active: boolean
  upcoming: boolean
  ended: boolean
  finalized: boolean
  showcase?: boolean
  showcase_until?: string
  starts_at: string
  ends_at: string
  runner_up_stars: number
  prizes: ChristmasPrize[]
  gift_runner_up_stars: number
  gift_prizes: ChristmasPrize[]
  best_score: number
  rank: number | null
  games: number
  gift_best: number
  gift_games: number
  winners?: { stack: ChristmasWinner[]; gift: ChristmasWinner[] }
  my_wins?: ChristmasMyWin[]
}

export type ChristmasGameKind = 'stack' | 'gift'

export type ChristmasLeaderboardEntry = { rank: number; name: string; score: number; me?: boolean }
export type ChristmasLeaderboard = { top: ChristmasLeaderboardEntry[]; me: ChristmasLeaderboardEntry | null; players: number }

export type ChristmasFinishResult = { score: number; flagged: boolean; best_score: number; record: boolean; rank: number | null }

export type ChallengeAction = 'push' | 'email' | 'install' | 'share' | 'game' | 'order' | 'review'
export type ChallengeVerify = 'push' | 'email' | 'install' | 'orders' | 'game' | 'gift' | 'honor' | 'advent' | 'big_order' | 'share' | 'google'
export type ChallengeStage = 'start' | 'game' | 'order'
export const CHALLENGE_STAGES: { id: ChallengeStage; label: string; hint: string }[] = [
  { id: 'start', label: 'Rozgrzewka', hint: 'Szybkie Stars na start' },
  { id: 'game', label: 'Minigry', hint: 'Świąteczny Burger i Łap Prezenty' },
  { id: 'order', label: 'Świąteczne zamówienia', hint: 'Kupony na jedzenie gratis' },
]
export type ChristmasChallenge = {
  key: string
  title: string
  description: string
  stars: number
  verify: ChallengeVerify
  target: number
  threshold: number | string
  action: ChallengeAction
  stage: ChallengeStage
  reward_title: string | null
  progress: number
  claimed: boolean
  review?: ShareReviewStatus | null
  review_url?: string | null
}
export type ShareReviewStatus = 'pending' | 'approved' | 'rejected'
export type ChristmasChallenges = { active: boolean; starts_at: string; ends_at: string; coupon_until: string; items: ChristmasChallenge[] }
export type ClaimResult = { key: string; stars: number; points: number; code: string | null; reward: string | null }

/** Etykieta nagrody wyzwania: kupon, Stars albo oba. */
export function challengeRewardLabel(challenge: Pick<ChristmasChallenge, 'stars' | 'reward_title'>) {
  const parts = [challenge.reward_title, challenge.stars > 0 ? `${challenge.stars} Stars` : null].filter(Boolean)
  return parts.join(' + ')
}

export const christmasErrors: Record<string, string> = {
  event_inactive: 'To wyzwanie jest teraz niedostępne.',
  too_fast: 'Chwila oddechu - spróbuj za sekundę.',
  already_claimed: 'Te Stars są już Twoje.',
  not_completed: 'Najpierw wykonaj wyzwanie.',
  not_authenticated: 'Zaloguj się ponownie.',
  invalid_url: 'To nie wygląda na link do posta na Facebooku.',
}

export function christmasErrorMessage(error: unknown) {
  const message = (error as { message?: string } | null)?.message ?? ''
  return christmasErrors[message] ?? 'Coś poszło nie tak. Spróbuj ponownie.'
}

async function rpc<T>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await createClient().rpc(name, args)
  if (error) throw error
  return data as T
}

export const fetchChristmasState = () => rpc<ChristmasState>('christmas_state')
export const fetchChristmasLeaderboard = () => rpc<ChristmasLeaderboard>('christmas_leaderboard')
export const CHRISTMAS_GAME_BOARD_KEY = 'christmas-game-leaderboard'
export const fetchChristmasGameLeaderboard = (game: ChristmasGameKind, limit = 10) =>
  rpc<ChristmasLeaderboard>('christmas_game_leaderboard', { p_game: game, p_limit: limit })
/** SWR key filter that matches every cached game ranking (all games and list lengths). */
export const isGameBoardKey = (key: unknown) => Array.isArray(key) && key[0] === CHRISTMAS_GAME_BOARD_KEY
export const fetchChristmasChallenges = () => rpc<ChristmasChallenges>('christmas_challenges_state')
export const startChristmasGame = (game: ChristmasGameKind = 'stack') => rpc<string>('christmas_start_game', { p_game: game })
export const finishChristmasGame = (game: string, score: number, perfects: number) =>
  rpc<ChristmasFinishResult>('christmas_finish_game', { p_game: game, p_score: score, p_perfects: perfects })
export const fetchChristmasShareCode = () => rpc<string>('christmas_share_link')
export const submitChristmasShare = () => rpc<ShareReviewStatus>('christmas_share_submit')
export const attachChristmasShareUrl = (url: string) => rpc<ShareReviewStatus>('christmas_share_attach_url', { p_url: url })
export const submitChristmasGoogleReview = (name: string) => rpc<ShareReviewStatus>('christmas_google_review_submit', { p_name: name })
export const claimChristmasChallenge = (key: string) => rpc<ClaimResult>('christmas_claim', { p_key: key })

/** Otwiera zakładkę gier w Yummy Club – w klubie bez przeładowania, z innych stron przez link. */
export const CLUB_OPEN_GAMES_EVENT = 'yummy:open-games'
export const CLUB_GAMES_HREF = '/yummy-club?zakladka=gry'
export function openClubGames() {
  if (window.location.pathname.startsWith('/yummy-club')) window.dispatchEvent(new Event(CLUB_OPEN_GAMES_EVENT))
  else window.location.assign(CLUB_GAMES_HREF)
}

const dateLabel = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long' })
export const christmasDate = (iso: string, endExclusive = false) =>
  dateLabel.format(new Date(new Date(iso).getTime() - (endExclusive ? 1 : 0)))
