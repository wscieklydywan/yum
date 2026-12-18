'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import useSWR from 'swr'
import { Bell, Mail, X } from 'lucide-react'
import { toast } from 'sonner'
import { isCustomerPushDisabled, isPushSupported, subscribeCustomerPush, type CustomerPushApp } from '@/lib/pwa'

const DISMISS_KEY = 'yummy-pwa-notifications-dismissed'
const DISMISS_FOR_MS = 7 * 24 * 60 * 60 * 1000
const CLUB_SCOPE = '/yummy-club'
const CONSENT_KEY = '/api/club/consent'

type Consent = { loggedIn: boolean; email: boolean | null }
type Step = 'email' | 'push' | null

const fetchConsent = (url: string) => fetch(url).then((r) => (r.ok ? (r.json() as Promise<Consent>) : null))

function recentlyDismissed() {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < DISMISS_FOR_MS
  } catch {
    return false
  }
}

function rememberDismiss() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
  } catch {}
}

function canAskPush() {
  return isPushSupported() && Notification.permission === 'default' && !recentlyDismissed()
}

/**
 * Inside Yummy Club, asks a logged-in customer for e-mail marketing consent first (once), then – in the
 * installed app or any browser that supports Web Push – for push permission. Browsers require a user gesture, so both are soft prompts.
 */
export function PwaNotificationPrompt() {
  const pathname = usePathname()
  const [step, setStep] = useState<Step>(null)
  const [busy, setBusy] = useState(false)
  const [emailOptIn, setEmailOptIn] = useState(false)
  const isClubApp = pathname === CLUB_SCOPE || Boolean(pathname?.startsWith(`${CLUB_SCOPE}/`))
  const app: CustomerPushApp = 'club'
  const { data: consent, mutate } = useSWR(isClubApp ? CONSENT_KEY : null, fetchConsent, { revalidateOnFocus: false })

  useEffect(() => {
    if (!isClubApp || !consent?.loggedIn) return
    if (isPushSupported() && Notification.permission === 'granted' && !isCustomerPushDisabled()) void subscribeCustomerPush(app)
    const needsEmail = consent.email === null
    const askPush = canAskPush()
    if (!needsEmail && !askPush) return
    const timer = window.setTimeout(() => setStep(askPush ? 'push' : 'email'), 1500)
    return () => window.clearTimeout(timer)
  }, [isClubApp, app, consent])

  if (!step || !isClubApp) return null
  const offerEmail = Boolean(consent?.loggedIn && consent.email !== true)

  function close() {
    rememberDismiss()
    setStep(null)
  }

  async function answerEmail(email: boolean) {
    setBusy(true)
    try {
      const response = await fetch(CONSENT_KEY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
      if (!response.ok) throw new Error()
      await mutate({ loggedIn: true, email }, { revalidate: false })
      if (email) toast.success('Dziękujemy!', { description: 'Będziemy wysyłać maile o nagrodach i promocjach.' })
      setStep(null)
    } catch {
      toast.error('Nie udało się zapisać zgody', { description: 'Spróbuj ponownie później.' })
      setStep(null)
    } finally {
      setBusy(false)
    }
  }

  async function enablePush() {
    setBusy(true)
    try {
      if (offerEmail && emailOptIn) {
        const saved = await fetch(CONSENT_KEY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: true }) })
        if (saved.ok) await mutate({ loggedIn: true, email: true }, { revalidate: false })
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        close()
        return
      }
      const ok = await subscribeCustomerPush(app)
      setStep(null)
      if (ok) toast.success('Powiadomienia włączone', { description: 'Damy znać o nagrodach i promocjach w Yummy Club.' })
      else toast.error('Nie udało się włączyć powiadomień', { description: 'Spróbuj ponownie później.' })
    } finally {
      setBusy(false)
    }
  }

  const isEmail = step === 'email'
  const Icon = isEmail ? Mail : Bell

  return (
    <div
      role="dialog"
      aria-labelledby="pwa-notify-title"
      aria-describedby="pwa-notify-text"
      className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-sm rounded-2xl bg-[#191513] p-3 text-white shadow-2xl ring-1 ring-white/10 lg:bottom-4"
    >
      <div className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p id="pwa-notify-title" className="text-sm font-extrabold leading-tight">
            {isEmail ? 'Chcesz dostawać maile od Yummy?' : 'Włączyć powiadomienia?'}
          </p>
          <p id="pwa-notify-text" className="mt-0.5 text-xs leading-snug text-white/65">
            {isEmail
              ? 'Kupony, bonusowe Stars i promocje na maila. Zgodę wycofasz w każdej chwili w profilu lub linkiem w mailu.'
              : 'Damy znać o nagrodach, kuponach i bonusowych Stars. Wyłączysz to w każdej chwili.'}
          </p>
        </div>
        {!isEmail && (
          <button type="button" onClick={close} aria-label="Zamknij" className="-m-1 shrink-0 rounded-full p-1 text-white/60 hover:text-white">
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {!isEmail && offerEmail && (
        <label className="mt-2.5 flex w-full cursor-pointer items-center gap-2.5 rounded-xl bg-white/5 px-3 py-2 text-xs leading-snug ring-1 ring-white/10">
          <input
            type="checkbox"
            checked={emailOptIn}
            onChange={(e) => setEmailOptIn(e.target.checked)}
            className="size-4 shrink-0 accent-primary"
          />
          <span className="min-w-0 flex-1 text-white/80">
            Chcę też maile z kuponami i promocjami <span className="whitespace-nowrap font-semibold text-club-gold">+50 Stars</span>
          </span>
        </label>
      )}
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() => (isEmail ? void answerEmail(false) : close())}
          disabled={busy}
          className="h-9 flex-1 rounded-xl bg-white/10 text-xs font-bold hover:bg-white/15 disabled:opacity-60"
        >
          {isEmail ? 'Nie, dziękuję' : 'Nie teraz'}
        </button>
        <button
          type="button"
          onClick={() => void (isEmail ? answerEmail(true) : enablePush())}
          disabled={busy}
          className="h-9 flex-1 rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {busy ? 'Zapisywanie…' : isEmail ? 'Tak, zgadzam się' : 'Włącz'}
        </button>
      </div>
    </div>
  )
}
