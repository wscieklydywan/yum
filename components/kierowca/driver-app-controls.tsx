'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { BellRing, Download, RotateCw } from 'lucide-react'
import { hasForeignInstallPrompt, isDriverAppWindow, isInstalledPwa, isPushSupported, promptInstall, registerServiceWorker, subscribeToPush } from '@/lib/pwa'
import { useInstallPrompt } from '@/components/warsztat/workshop-pwa-controls'
import { cn } from '@/lib/utils'

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isAndroid = () => /Android/i.test(navigator.userAgent)

type Platform = 'installed' | 'other-app' | 'ios' | 'other'

function detectPlatform(): Platform {
  if (isInstalledPwa()) return isDriverAppWindow() ? 'installed' : 'other-app'
  return isIos() ? 'ios' : 'other'
}

/** Opens the install page in Chrome itself, outside the Yummy/Warsztat app that captured the link. */
function openInstallPageInBrowser() {
  const { host } = window.location
  if (isAndroid()) {
    window.location.href = `intent://${host}/kierowca/instaluj#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://${host}/kierowca/instaluj`)};end`
    return
  }
  const url = `https://${host}/kierowca/instaluj`
  void navigator.clipboard?.writeText(url).catch(() => {})
  toast.info('Otwórz link w przeglądarce', { description: `Ta strona otworzyła się w innej aplikacji Yummy. Wklej w Safari: ${url}`, duration: 12_000 })
}

const buttonClass = 'flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#706961] hover:bg-[#eae5de] hover:text-[#211e1b] disabled:opacity-60'

/** `alwaysShow`: keep the button visible in a browser even without an install prompt – it then opens the install guide. */
export function DriverInstallButton({ className, label = 'Zainstaluj', alwaysShow = false }: { className?: string; label?: string; alwaysShow?: boolean }) {
  const installPrompt = useInstallPrompt()
  const [platform, setPlatform] = useState<Platform | null>(null)
  const [foreignPrompt, setForeignPrompt] = useState(false)

  useEffect(() => {
    void registerServiceWorker()
    setPlatform(detectPlatform())
    setForeignPrompt(hasForeignInstallPrompt())
  }, [installPrompt])

  if (platform === 'installed' || platform === null) return null
  if (platform === 'other' && !installPrompt && !foreignPrompt && !alwaysShow) return null

  async function install() {
    if (platform === 'other-app') {
      openInstallPageInBrowser()
      return
    }
    if (platform === 'ios') {
      toast.info('Zainstaluj na iPhonie', { description: 'W Safari stuknij „Udostępnij”, potem „Do ekranu początkowego”.', duration: 10_000 })
      return
    }
    // The browser still holds the prompt of the app the user came from (e.g. Yummy Club) – reload for the driver one.
    if (!installPrompt) {
      window.location.assign('/kierowca/instaluj')
      return
    }
    const accepted = await promptInstall()
    if (accepted) toast.success('Aplikacja kierowcy zainstalowana', { description: 'Otwieraj ją z ikony „Kierowca” na ekranie telefonu.' })
  }

  return (
    <button type="button" onClick={() => void install()} className={className ?? buttonClass}>
      <Download className="size-4" aria-hidden="true" />
      <span className={className ? undefined : 'hidden sm:inline'}>{label}</span>
      <span className="sr-only sm:hidden">Zainstaluj aplikację</span>
    </button>
  )
}

/** Full page reload: the board comes back from the database, so nothing is lost and a stuck connection is reset. */
export function DriverRefreshButton() {
  const [reloading, setReloading] = useState(false)
  return (
    <button
      type="button"
      disabled={reloading}
      onClick={() => {
        setReloading(true)
        window.location.reload()
      }}
      className={buttonClass}
    >
      <RotateCw className={cn('size-4', reloading && 'animate-spin')} aria-hidden="true" />
      <span className="hidden sm:inline">Odśwież</span>
      <span className="sr-only sm:hidden">Odśwież</span>
    </button>
  )
}

/** Lets the driver receive customer chat messages as system notifications while the app is in the background. */
export function DriverChatPushButton({ className }: { className?: string }) {
  const [state, setState] = useState<'unknown' | 'off' | 'on' | 'denied'>('unknown')

  useEffect(() => {
    if (!isPushSupported()) return
    const permission = Notification.permission
    if (permission === 'denied') { setState('denied'); return }
    if (permission !== 'granted') { setState('off'); return }
    navigator.serviceWorker?.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then(async (subscription) => {
        if (!subscription) { setState('off'); return }
        setState((await subscribeToPush('driver')) ? 'on' : 'off')
      })
      .catch(() => setState('off'))
  }, [])

  if (state === 'unknown' || state === 'on') return null

  const enable = async () => {
    if (state === 'denied') {
      toast.error('Powiadomienia są zablokowane. Włącz je w ustawieniach przeglądarki dla tej strony.')
      return
    }
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      setState(permission === 'denied' ? 'denied' : 'off')
      return
    }
    const ok = await subscribeToPush('driver')
    setState(ok ? 'on' : 'off')
    if (ok) toast.success('Powiadomienia o wiadomościach od klientów są włączone.')
    else toast.error('Nie udało się włączyć powiadomień.')
  }

  return (
    <button type="button" onClick={enable} aria-label="Włącz powiadomienia o wiadomościach"
      className={className ?? 'flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#706961] hover:bg-[#eae5de] hover:text-[#211e1b]'}>
      <BellRing className="size-4" aria-hidden="true" />
      <span className={className ? undefined : 'hidden sm:inline'}>{className ? 'Włącz powiadomienia o wiadomościach' : 'Powiadomienia'}</span>
    </button>
  )
}
