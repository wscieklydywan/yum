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
  Sparkles,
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
  CHRISTMAS_CHALLENGES_KEY,
  attachChristmasShareUrl,
  submitChristmasGoogleReview,
  christmasErrorMessage,
  claimChristmasChallenge,
  fetchChristmasChallenges,
  fetchChristmasShareCode,
  type ChallengeAction,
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

/** Najpierw te do odebrania, potem otwarte wyzwania w kolejności. */
function nextUp(items: ChristmasChallenge[], limit: number) {
  const open = items.filter((c) => !c.claimed)
  return [...open.filter(isDone), ...open.filter((c) => !isDone(c))].slice(0, limit)
}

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

  if (!data || data.items.length === 0) return null
  const compact = variant === 'compact'
  const total = data.items.length
  const doneCount = data.items.filter((c) => c.claimed).length
  const readyCount = data.items.filter((c) => !c.claimed && isDone(c) && c.verify !== 'honor').length
  if (compact && doneCount === total) return null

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
      if (challenge.verify === 'advent') return void toast('Kalendarz adwentowy jest nieaktywny.')
      if (challenge.action === 'game') {
        if (onOpenGame) return onOpenGame()
        return
      }
      if (challenge.action === 'order') onOpenMenu?.()
    } catch (error) {
      toast.error(christmasErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const visible = compact ? nextUp(data.items, 3) : data.items
  const rowProps = (challenge: ChristmasChallenge) => ({
    challenge,
    active: data.active,
    busy: busy === challenge.key,
    shared,
    reviewOpened,
    onRun: () => run(challenge),
  })

  return (
    <section
      aria-label="Zbieraj punkty za wyzwania"
      className="min-w-0 overflow-hidden rounded-3xl border border-zinc-200/80 bg-white text-zinc-900 shadow-sm"
    >
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-sm font-extrabold leading-tight tracking-tight text-zinc-900 sm:text-base">
            Zbieraj punkty za wyzwania
          </h2>
          <p className="text-xs text-zinc-500">
            Ukończono {doneCount} z {total} · proste zadania o każdej porze roku
          </p>
        </div>
        {readyCount > 0 ? (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200/80">
            {readyCount} do odebrania
          </span>
        ) : (
          <span className="hidden shrink-0 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-bold tabular-nums text-zinc-600 sm:inline-flex">
            {doneCount}/{total}
          </span>
        )}
      </div>

      {visible.length > 0 ? (
        <ul className="divide-y divide-zinc-100 border-t border-zinc-100">
          {visible.map((challenge) => (
            <ChallengeRow key={challenge.key} {...rowProps(challenge)} dense={compact} />
          ))}
        </ul>
      ) : (
        <p className="border-t border-zinc-100 px-4 py-4 text-sm text-zinc-500 sm:px-5">
          Wszystkie wyzwania odebrane. Świetna robota!
        </p>
      )}

      {compact && total > visible.length && (
        <DraggableSheet
          title="Zbieraj punkty za wyzwania"
          description={`Ukończono ${doneCount} z ${total} wyzwań w Yummy Club`}
          trigger={
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/70 px-4 py-3 text-xs font-bold text-zinc-800 transition-colors hover:bg-zinc-100/80 sm:px-5 sm:text-sm"
            >
              <span>Zobacz wszystkie wyzwania ({total})</span>
              <ChevronRight className="size-4 text-zinc-500" aria-hidden="true" />
            </button>
          }
        >
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-4 sm:px-5">
            <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
              {data.items.map((challenge) => (
                <ChallengeRow key={challenge.key} {...rowProps(challenge)} />
              ))}
            </ul>
            <p className="px-1 text-xs text-zinc-500">Każde wyzwanie możesz odebrać raz. Stars trafiają od razu na Twoje konto.</p>
          </div>
        </DraggableSheet>
      )}
      {guide}
    </section>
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
      <p className="mt-2 flex items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5 text-xs font-semibold text-zinc-700">
        <Clock className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0">Sprawdzamy opinię od „{name}”. Stars dopiszemy po weryfikacji.</span>
      </p>
    )
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5 text-xs">
      <label htmlFor={inputId} className="leading-snug text-zinc-600">
        Po dodaniu opinii wpisz imię lub nick widoczny przy niej w Google:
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
          className="h-9 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 outline-none placeholder:text-zinc-400 focus-visible:ring-2 focus-visible:ring-primary/30"
        />
        <button
          type="submit"
          disabled={sending || value.trim().length < 2}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 text-xs font-bold text-white disabled:opacity-50"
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
    <div className="mt-2 flex flex-col gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5 text-xs">
      {postUrl && (
        <p className="flex items-center gap-1.5 font-semibold text-zinc-800">
          <Clock className="size-3.5 text-primary" aria-hidden="true" />
          Weryfikacja w toku
        </p>
      )}
      {postUrl ? (
        <p className="flex min-w-0 items-center gap-1.5 text-zinc-600">
          <Check className="size-3.5 shrink-0 text-[#1f7a4a]" aria-hidden="true" />
          <span className="min-w-0 truncate">Link do posta przesłany - sprawdzimy go w pierwszej kolejności.</span>
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-1.5">
          <label htmlFor={inputId} className="leading-snug text-zinc-600">
            Wklej link do publicznego posta (kliknij datę posta lub „Kopiuj link”):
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
              className="h-9 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs text-zinc-900 outline-none placeholder:text-zinc-400 focus-visible:ring-2 focus-visible:ring-primary/30"
            />
            <button
              type="submit"
              disabled={sending || !url.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 text-xs font-bold text-white disabled:opacity-50"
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
        : challenge.action === 'email' ? 'Zgadzam się'
        : challenge.verify === 'google' ? 'Napisz opinię'
        : challenge.action === 'order' ? 'Zamów'
        : challenge.action === 'share' ? (rejected ? 'Ponów' : 'Udostępnij')
        : challenge.action === 'push' ? 'Włącz'
        : challenge.action === 'install' ? 'Dodaj'
        : 'Zrób to'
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
    <li className={cn('flex gap-3 px-4 py-3 sm:px-5', challenge.claimed && 'opacity-55')}>
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-xl',
          challenge.claimed || canClaim ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-700',
        )}
      >
        {challenge.claimed ? <Check className="size-4" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2.5">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-bold leading-snug text-zinc-900 sm:text-sm">{titleOf(challenge)}</span>
              {challenge.stars > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 ring-1 ring-amber-200/70">
                  <Star className="size-2.5 fill-amber-400 text-amber-500" aria-hidden="true" />+{challenge.stars}
                </span>
              )}
              {challenge.reward_title && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                  <Ticket className="size-2.5" aria-hidden="true" />
                  {challenge.reward_title}
                </span>
              )}
            </div>
            <span className={cn('text-xs leading-snug text-zinc-500', dense && 'line-clamp-1')}>{descriptionOf(challenge)}</span>
          </div>
          <button
            type="button"
            disabled={challenge.claimed || reviewing || !active || busy}
            onClick={onRun}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors disabled:cursor-not-allowed',
              challenge.claimed
                ? 'bg-transparent text-zinc-400'
                : canClaim
                  ? 'bg-[#1f7a4a] text-white hover:bg-[#1a6a40]'
                  : 'bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50',
            )}
          >
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            {label}
          </button>
        </div>
        {showProgress && (
          <div className="flex items-center gap-2 text-[11px] font-semibold text-zinc-500">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-100" aria-hidden="true">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (challenge.progress / challenge.target) * 100)}%` }} />
            </span>
            <span className="tabular-nums">
              {challenge.progress}/{challenge.target}
            </span>
          </div>
        )}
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
