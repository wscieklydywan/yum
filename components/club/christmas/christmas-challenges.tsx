'use client'

import { useId, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Gamepad2,
  Gift,
  Link2,
  Loader2,
  Mail,
  MessageSquareHeart,
  Share2,
  ShoppingBag,
  Smartphone,
  Star,
  Ticket,
  type LucideIcon,
} from 'lucide-react'
import { DraggableSheet } from './draggable-sheet'
import { cn } from '@/lib/utils'
import { burstPoints } from '@/lib/points-burst'
import { RESTAURANT } from '@/lib/restaurant'
import { isPushSupported, subscribeCustomerPush } from '@/lib/pwa'
import {
  CHALLENGE_STAGES,
  CHRISTMAS_CHALLENGES_KEY,
  attachChristmasShareUrl,
  submitChristmasGoogleReview,
  christmasDate,
  christmasErrorMessage,
  claimChristmasChallenge,
  fetchChristmasChallenges,
  fetchChristmasShareCode,
  type ChallengeAction,
  type ChallengeStage,
  type ChristmasChallenge,
} from '@/lib/christmas'
import { useClubInstall } from '../club-install-banner'

const icons: Record<ChallengeAction, LucideIcon> = {
  push: Bell,
  email: Mail,
  install: Smartphone,
  share: Share2,
  game: Gamepad2,
  order: ShoppingBag,
  review: MessageSquareHeart,
}

const iconFor = (challenge: ChristmasChallenge) =>
  challenge.verify === 'advent' ? CalendarDays : challenge.verify === 'gift' ? Gift : icons[challenge.action] ?? Star
const isDone = (challenge: ChristmasChallenge) => challenge.progress >= challenge.target

const SHARE_TITLE = 'Udostępnij na Facebooku'
const SHARE_DESCRIPTION = 'Udostępnij post publicznie i wklej link do niego. Po sprawdzeniu dopiszemy Stars.'
const titleOf = (c: ChristmasChallenge) => (c.action === 'share' ? SHARE_TITLE : c.title)
const descriptionOf = (c: ChristmasChallenge) => (c.action === 'share' ? SHARE_DESCRIPTION : c.description)

/** Najpierw te do odebrania, potem w toku – w kolejności etapów. */
function nextUp(items: ChristmasChallenge[], limit: number) {
  const open = items.filter((c) => !c.claimed)
  return [...open.filter(isDone), ...open.filter((c) => !isDone(c))].slice(0, limit)
}

type Category = 'all' | ChallengeStage
const STAGE_SHORT: Record<ChallengeStage, string> = { start: 'Na start', game: 'Minigry', order: 'Zamówienia' }

export function ChristmasChallenges({
  onPointsChange,
  onOpenMenu,
  onOpenGame,
  onShowCoupons,
  variant = 'full',
}: {
  onPointsChange?: (points: number) => void
  onOpenMenu?: () => void
  onOpenGame?: () => void
  onShowCoupons?: () => void
  variant?: 'full' | 'compact'
}) {
  const { data, mutate } = useSWR(CHRISTMAS_CHALLENGES_KEY, fetchChristmasChallenges)
  const { install, guide } = useClubInstall()
  const [busy, setBusy] = useState<string | null>(null)
  const [shared, setShared] = useState(false)
  const [reviewOpened, setReviewOpened] = useState(false)
  const [category, setCategory] = useState<Category>('all')

  if (!data || data.items.length === 0) return null
  const compact = variant === 'compact'
  const total = data.items.length
  const doneCount = data.items.filter((c) => c.claimed).length
  const readyCount = data.items.filter((c) => !c.claimed && isDone(c) && c.verify !== 'honor').length
  const coupons = data.items.filter((c) => c.reward_title)
  const ended = !data.active && new Date(data.ends_at).getTime() < Date.now()
  if (compact && (ended || doneCount === total)) return null

  async function claim(challenge: ChristmasChallenge) {
    const result = await claimChristmasChallenge(challenge.key)
    onPointsChange?.(result.points)
    if (result.stars > 0) burstPoints(result.stars, result.points)
    if (result.code) {
      toast.success(`Kupon „${result.reward}” jest Twój!`, {
        description: `Kod ${result.code} czeka w zakładce Kupony.`,
        action: onShowCoupons ? { label: 'Pokaż', onClick: onShowCoupons } : undefined,
      })
    } else {
      toast.success(`+${result.stars} Stars za „${challenge.title}”`)
    }
    await mutate()
  }

  async function share() {
    const popup = window.open('', 'fb-share', 'width=600,height=640')
    const code = await fetchChristmasShareCode()
    const url = `${window.location.origin}/s/${code}`
    const sharer = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&hashtag=${encodeURIComponent('#YummyRybnik')}`
    if (popup) popup.location.href = sharer
    setShared(true)
    toast('Po publikacji skopiuj link do posta i wklej go tutaj.')
    if (!popup) window.location.assign(sharer)
  }

  async function run(challenge: ChristmasChallenge) {
    setBusy(challenge.key)
    try {
      const ready = challenge.verify === 'honor' ? challenge.key !== 'share' || shared : isDone(challenge)
      if (ready) return await claim(challenge)

      if (challenge.action === 'push') {
        if (!isPushSupported()) return void toast.error('Ta przeglądarka nie obsługuje powiadomień. Dodaj Yummy na ekran główny i spróbuj tam.')
        const permission = await Notification.requestPermission()
        if (permission !== 'granted') return void toast.error('Powiadomienia są zablokowane w ustawieniach przeglądarki.')
        if (!(await subscribeCustomerPush('club'))) return void toast.error('Nie udało się włączyć powiadomień.')
        return await claim(challenge)
      }
      if (challenge.action === 'email') {
        const consent = await fetch('/api/club/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: true }),
        })
        if (!consent.ok) return void toast.error('Nie udało się zapisać zgody na maile. Spróbuj ponownie.')
        return await claim(challenge)
      }
      if (challenge.action === 'install') {
        await install()
        return void toast('Po instalacji otwórz Yummy z ekranu głównego i wróć tu po Stars.')
      }
      if (challenge.action === 'share') return await share()
      if (challenge.verify === 'google') {
        setReviewOpened(true)
        return void window.open(RESTAURANT.mapsUrl, '_blank', 'noopener,noreferrer')
      }
      if (challenge.verify === 'advent') return void toast('Kalendarz adwentowy znajdziesz na stronie głównej Yummy Club.')
      if (challenge.action === 'game') {
        if (onOpenGame) return onOpenGame()
        document.getElementById('club-christmas-game')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
      if (challenge.action === 'order') onOpenMenu?.()
    } catch (error) {
      toast.error(christmasErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const visible = nextUp(data.items, 3)
  const percent = Math.round((doneCount / total) * 100)
  const stages = CHALLENGE_STAGES.filter((stage) => data.items.some((c) => c.stage === stage.id))
  const rowProps = (challenge: ChristmasChallenge) => ({
    challenge,
    active: data.active,
    busy: busy === challenge.key,
    shared,
    reviewOpened,
    onRun: () => run(challenge),
  })

  return (
    <section aria-label="Świąteczne wyzwania" className="min-w-0 overflow-hidden rounded-3xl border border-border bg-card">
      <div className="flex items-center gap-3 p-4 sm:p-5">
        <ProgressRing percent={percent} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-base font-extrabold leading-tight tracking-tight sm:text-lg">Świąteczne wyzwania</h2>
          <p className="text-xs text-muted-foreground">
            {doneCount} z {total} ukończonych ·{' '}
            {data.active ? `do ${christmasDate(data.ends_at, true)}` : `start ${christmasDate(data.starts_at)}`}
          </p>
        </div>
        {readyCount > 0 && (
          <span className="shrink-0 rounded-full bg-[#1f7a4a]/10 px-2.5 py-1 text-[11px] font-bold text-[#1f7a4a] dark:text-[#5fd197]">
            {readyCount} do odebrania
          </span>
        )}
      </div>

      {visible.length > 0 ? (
        <ul className="divide-y divide-border border-t border-border">
          {visible.map((challenge) => (
            <ChallengeRow key={challenge.key} {...rowProps(challenge)} dense />
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-5 py-4 text-sm text-muted-foreground">Wszystkie wyzwania odebrane. Brawo!</p>
      )}

      <DraggableSheet
        title="Świąteczne wyzwania"
        description={`${doneCount} z ${total} ukończonych${coupons.length > 0 ? ` · kupony ważne do ${christmasDate(data.coupon_until)}` : ''}`}
        toolbar={
          <div role="tablist" aria-label="Kategorie wyzwań" className="flex gap-2 overflow-x-auto px-5 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(['all', ...stages.map((s) => s.id)] as Category[]).map((id) => {
              const items = id === 'all' ? data.items : data.items.filter((c) => c.stage === id)
              const selected = category === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setCategory(id)}
                  className={cn(
                    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-bold transition-colors',
                    selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted',
                  )}
                >
                  {id === 'all' ? 'Wszystkie' : STAGE_SHORT[id]}
                  <span className={cn('text-xs tabular-nums', selected ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                    {items.filter((c) => c.claimed).length}/{items.length}
                  </span>
                </button>
              )
            })}
          </div>
        }
        trigger={
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 border-t border-border px-4 py-3.5 text-sm font-bold text-primary transition-colors hover:bg-muted/60 sm:px-5"
          >
            Zobacz wszystkie wyzwania
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        }
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-5 sm:px-5">
          {stages
            .filter((stage) => category === 'all' || stage.id === category)
            .map((stage) => {
              const items = data.items.filter((c) => c.stage === stage.id)
              return (
                <div key={stage.id} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2 px-1">
                    <h3 className="text-sm font-extrabold tracking-tight">{stage.label}</h3>
                    <span className="text-xs text-muted-foreground">{stage.hint}</span>
                  </div>
                  <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                    {items.map((challenge) => (
                      <ChallengeRow key={challenge.key} {...rowProps(challenge)} />
                    ))}
                  </ul>
                </div>
              )
            })}
          <p className="px-1 text-xs text-muted-foreground">Każde wyzwanie możesz odebrać raz. Stars trafiają od razu na Twoje konto.</p>
        </div>
      </DraggableSheet>
      {guide}
    </section>
  )
}

function ProgressRing({ percent }: { percent: number }) {
  const r = 20
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid size-12 shrink-0 place-items-center" role="img" aria-label={`Postęp ${percent}%`}>
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="4" className="stroke-muted" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * percent) / 100}
          className="stroke-primary transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <Gift className="size-5 text-primary" aria-hidden="true" />
    </div>
  )
}

function GoogleVerification({ name }: { name?: string | null }) {
  const { mutate } = useSWR(CHRISTMAS_CHALLENGES_KEY, fetchChristmasChallenges)
  const [value, setValue] = useState('')
  const [sending, setSending] = useState(false)
  const inputId = useId()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (value.trim().length < 2) return
    setSending(true)
    try {
      await submitChristmasGoogleReview(value.trim())
      toast.success('Dzięki! Sprawdzimy opinię na wizytówce i dopiszemy Stars.')
      setValue('')
      await mutate()
    } catch (error) {
      toast.error(christmasErrorMessage(error))
    } finally {
      setSending(false)
    }
  }

  if (name) {
    return (
      <p className="mt-2 flex items-center gap-1.5 rounded-xl border border-border bg-muted/40 p-3 text-xs font-semibold">
        <Clock className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0">Sprawdzamy opinię od „{name}”. Stars dopiszemy po weryfikacji.</span>
      </p>
    )
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-1.5 rounded-xl border border-border bg-muted/40 p-3 text-xs">
      <label htmlFor={inputId} className="leading-snug text-muted-foreground">
        Po dodaniu opinii wpisz imię lub nick, który widać przy niej w Google.
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          required
          minLength={2}
          maxLength={60}
          autoComplete="name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="np. Anna K."
          className="h-9 min-w-0 flex-1 rounded-full border border-border bg-background px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        />
        <button
          type="submit"
          disabled={sending || value.trim().length < 2}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-bold text-background disabled:opacity-50"
        >
          {sending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
          Wyślij
        </button>
      </div>
    </form>
  )
}

function ShareVerification({ postUrl }: { postUrl?: string | null }) {
  const { mutate } = useSWR(CHRISTMAS_CHALLENGES_KEY, fetchChristmasChallenges)
  const [url, setUrl] = useState('')
  const [sending, setSending] = useState(false)
  const inputId = useId()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!url.trim()) return
    setSending(true)
    try {
      await attachChristmasShareUrl(url.trim())
      toast.success('Dzięki! Sprawdzimy Twój post i dopiszemy Stars.')
      setUrl('')
      await mutate()
    } catch (error) {
      toast.error(christmasErrorMessage(error))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs">
      {postUrl && (
        <p className="flex items-center gap-1.5 font-semibold">
          <Clock className="size-3.5 text-primary" aria-hidden="true" />
          Weryfikacja w toku
        </p>
      )}
      {postUrl ? (
        <p className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          <Check className="size-3.5 shrink-0 text-[#1f7a4a] dark:text-[#5fd197]" aria-hidden="true" />
          <span className="min-w-0 truncate">Link do posta przesłany – sprawdzimy go w pierwszej kolejności.</span>
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-1.5">
          <label htmlFor={inputId} className="leading-snug text-muted-foreground">
            Wklej link do swojego posta (kliknij datę posta lub „Kopiuj link”). Bez linku nie przyznamy Stars.
          </label>
          <div className="flex gap-2">
            <input
              id={inputId}
              type="url"
              inputMode="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.facebook.com/..."
              className="h-9 min-w-0 flex-1 rounded-full border border-border bg-background px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            />
            <button
              type="submit"
              disabled={sending || !url.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-bold text-background disabled:opacity-50"
            >
              {sending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Link2 className="size-3.5" aria-hidden="true" />}
              Wyślij
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function challengeState(challenge: ChristmasChallenge, shared: boolean, reviewOpened = false) {
  const done = isDone(challenge)
  const showProgress = challenge.target > 1 && !challenge.claimed
  const canClaim = !challenge.claimed && (done || (challenge.verify === 'honor' && (challenge.key !== 'share' || shared)))
  const isShare = !challenge.claimed && challenge.verify === 'share'
  const isGoogle = !challenge.claimed && challenge.verify === 'google'
  const reviewing = (isShare && challenge.review === 'pending' && Boolean(challenge.review_url)) || (isGoogle && challenge.review === 'pending')
  const rejected = (isShare || isGoogle) && challenge.review === 'rejected'
  const needsUrl = isShare && !reviewing && (shared || rejected || challenge.review === 'pending')
  const needsName = isGoogle && !reviewing && (reviewOpened || rejected)
  const label = challenge.claimed
    ? 'Odebrane'
    : reviewing
      ? 'Sprawdzamy'
      : canClaim
        ? 'Odbierz'
        : challenge.action === 'game' && challenge.verify !== 'advent'
          ? 'Graj'
          : challenge.action === 'email' ? 'Zgadzam się'
          : challenge.verify === 'google' ? 'Napisz opinię'
          : challenge.action === 'order' ? 'Zamów' : challenge.action === 'share' ? (rejected ? 'Ponów' : 'Udostępnij') : 'Zrób to'
  return { showProgress, canClaim, reviewing, rejected, needsUrl, needsName, label }
}

function ChallengeRow({
  challenge,
  active,
  busy,
  shared,
  reviewOpened,
  onRun,
  dense,
}: {
  challenge: ChristmasChallenge
  active: boolean
  busy: boolean
  shared: boolean
  reviewOpened?: boolean
  onRun: () => void
  dense?: boolean
}) {
  const Icon = iconFor(challenge)
  const { showProgress, canClaim, reviewing, rejected, needsUrl, needsName, label } = challengeState(challenge, shared, reviewOpened)

  return (
    <li className={cn('flex gap-3 px-4 py-3.5 sm:px-5', challenge.claimed && 'opacity-60')}>
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-xl',
          challenge.claimed || canClaim ? 'bg-[#1f7a4a]/10 text-[#1f7a4a] dark:text-[#5fd197]' : 'bg-primary/10 text-primary',
        )}
      >
        {challenge.claimed ? <Check className="size-5" aria-hidden="true" /> : <Icon className="size-5" aria-hidden="true" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-bold leading-snug">{titleOf(challenge)}</span>
            <span className={cn('text-xs leading-snug text-muted-foreground', dense && 'line-clamp-1')}>{descriptionOf(challenge)}</span>
          </div>
          <button
            type="button"
            disabled={challenge.claimed || reviewing || !active || busy}
            onClick={onRun}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors disabled:cursor-not-allowed',
              challenge.claimed
                ? 'bg-transparent text-muted-foreground'
                : canClaim
                  ? 'bg-[#1f7a4a] text-white hover:bg-[#1a6a40]'
                  : 'bg-foreground text-background hover:bg-foreground/85 disabled:opacity-50',
            )}
          >
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            {label}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
          {challenge.stars > 0 && (
            <span className="inline-flex items-center gap-1 text-[#a06512] dark:text-[#f1c572]">
              <Star className="size-3 fill-current" aria-hidden="true" />+{challenge.stars} Stars
            </span>
          )}
          {challenge.reward_title && (
            <span className="inline-flex items-center gap-1 text-primary">
              <Ticket className="size-3" aria-hidden="true" />
              {challenge.reward_title}
            </span>
          )}
          {showProgress && (
            <span className="ml-auto inline-flex items-center gap-2 text-muted-foreground">
              <span className="h-1 w-16 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (challenge.progress / challenge.target) * 100)}%` }} />
              </span>
              <span className="tabular-nums">
                {challenge.progress}/{challenge.target}
              </span>
            </span>
          )}
        </div>
        {rejected && (
          <span className="text-xs font-semibold text-destructive">
            {challenge.verify === 'google'
              ? 'Nie znaleźliśmy opinii pod tym imieniem. Sprawdź, czy jest widoczna, i podaj imię jeszcze raz.'
              : 'Nie znaleźliśmy posta. Opublikuj go publicznie i spróbuj ponownie.'}
          </span>
        )}
        {challenge.verify === 'google'
          ? (reviewing || needsName) && <GoogleVerification name={reviewing ? challenge.review_url : null} />
          : (reviewing || needsUrl) && <ShareVerification postUrl={reviewing ? challenge.review_url : null} />}
      </div>
    </li>
  )
}
