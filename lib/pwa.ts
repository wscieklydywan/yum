import { isWorkshopMuted } from '@/lib/workshop-mute'
export type PushStation = 'kitchen' | 'cashier' | 'driver'

export type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let registrationPromise: Promise<ServiceWorkerRegistration | null> | null = null

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return Promise.resolve(null)
  registrationPromise ??= navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null)
  return registrationPromise
}

let deferredInstallPrompt: InstallPromptEvent | null = null
/** Manifest the deferred prompt was issued for. Chrome binds the prompt to it, so after a client-side navigation
 * (e.g. Yummy Club → /kierowca) the old prompt would still install the previous app. */
let deferredPromptManifest: string | null = null
let installGuardAttached = false
const installPromptListeners = new Set<() => void>()
const emitInstallPromptChange = () => installPromptListeners.forEach((listener) => listener())

const currentManifest = () => typeof document === 'undefined' ? null : document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href ?? null

/** True when a prompt was captured, but for another app's manifest – a full reload gets a fresh one for this page. */
export const hasForeignInstallPrompt = () => Boolean(deferredInstallPrompt) && deferredPromptManifest !== currentManifest()

/**
 * Stops the browser from showing its own install banner on page entry. The event is kept so the install
 * can still happen when a staff member deliberately clicks "Zainstaluj".
 */
function attachInstallGuard() {
  if (installGuardAttached || typeof window === 'undefined') return
  installGuardAttached = true
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredInstallPrompt = event as InstallPromptEvent
    deferredPromptManifest = currentManifest()
    emitInstallPromptChange()
  })
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null
    deferredPromptManifest = null
    emitInstallPromptChange()
  })
}

export function subscribeToInstallPrompt(listener: () => void) {
  attachInstallGuard()
  installPromptListeners.add(listener)
  return () => {
    installPromptListeners.delete(listener)
  }
}

/** Only a prompt issued for the current page's manifest – never one left over from another app. */
export const getInstallPrompt = () => deferredInstallPrompt && deferredPromptManifest === currentManifest() ? deferredInstallPrompt : null
export const getServerInstallPrompt = () => null

export async function promptInstall() {
  const prompt = getInstallPrompt()
  if (!prompt) return false
  deferredInstallPrompt = null
  deferredPromptManifest = null
  emitInstallPromptChange()
  await prompt.prompt()
  const { outcome } = await prompt.userChoice
  return outcome === 'accepted'
}

function base64UrlToBytes(value: string) {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index)
  return bytes
}

/**
 * Reuses this device's subscription when it matches our key. Some browsers (Opera, Samsung) reject a fresh
 * subscribe while a stale one lingers, so on failure the old one is dropped and subscribe is retried once.
 */
async function ensurePushSubscription(registration: ServiceWorkerRegistration, applicationServerKey: Uint8Array<ArrayBuffer>) {
  let subscription = await registration.pushManager.getSubscription().catch(() => null)
  const currentKey = subscription?.options.applicationServerKey
  if (subscription && (!currentKey || new Uint8Array(currentKey).toString() !== applicationServerKey.toString())) {
    await subscription.unsubscribe().catch(() => false)
    subscription = null
  }
  if (subscription) return subscription
  try {
    return await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
  } catch {
    const stale = await registration.pushManager.getSubscription().catch(() => null)
    await stale?.unsubscribe().catch(() => false)
    return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
  }
}

/** Waits for the active worker, but never hangs forever when registration failed. */
async function readyRegistration() {
  const registered = await registerServiceWorker()
  if (!registered) throw new Error('no-sw')
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((resolve) => setTimeout(() => resolve(registered), 8000)),
  ])
}

/** Per-device opt-out: a disabled device gets neither server push nor the local fallback notification. */
const PUSH_DISABLED_KEY = 'yummy-push-disabled'
const pushPreferenceListeners = new Set<() => void>()
const emitPushPreferenceChange = () => pushPreferenceListeners.forEach((listener) => listener())

function setPushDisabled(disabled: boolean) {
  try {
    if (disabled) localStorage.setItem(PUSH_DISABLED_KEY, '1')
    else localStorage.removeItem(PUSH_DISABLED_KEY)
  } catch {}
  emitPushPreferenceChange()
}

export function isPushDisabled() {
  try {
    return localStorage.getItem(PUSH_DISABLED_KEY) === '1'
  } catch {
    return false
  }
}

export function subscribeToPushPreference(listener: () => void) {
  pushPreferenceListeners.add(listener)
  const onStorage = (event: StorageEvent) => { if (event.key === PUSH_DISABLED_KEY) listener() }
  window.addEventListener('storage', onStorage)
  return () => {
    pushPreferenceListeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** Removes this device's subscription on the server and in the browser, so no push can reach it. */
export async function unsubscribeFromPush() {
  setPushDisabled(true)
  try {
    const registration = await registerServiceWorker()
    const subscription = await registration?.pushManager.getSubscription()
    if (!subscription) return true
    await fetch('/api/workshop/push', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    })
    await subscription.unsubscribe()
    return true
  } catch {
    return false
  }
}

/** Subscribes this device to server-sent Web Push for the given station (works while minimized or locked). */
export async function subscribeToPush(station: PushStation) {
  const ok = await saveSubscription(station)
  if (ok) setPushDisabled(false)
  return ok
}

async function saveSubscription(station: PushStation) {
  try {
    const registration = await readyRegistration()
    const response = await fetch('/api/workshop/push')
    if (!response.ok) return false
    const { publicKey } = (await response.json()) as { publicKey: string }
    const applicationServerKey = base64UrlToBytes(publicKey)

    const subscription = await ensurePushSubscription(registration, applicationServerKey)

    const saved = await fetch('/api/workshop/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...subscription.toJSON(), station }),
    })
    return saved.ok
  } catch {
    return false
  }
}

export type CustomerPushApp = 'site' | 'club'

/** True only inside an installed app window (Android/desktop standalone or iOS home-screen app), never in a browser tab. */
const PWA_SESSION_KEY = 'yummy-pwa-session'

export function isInstalledPwa() {
  if (typeof window === 'undefined') return false
  if (new URLSearchParams(window.location.search).get('source') === 'pwa' || document.referrer.startsWith('android-app://')) {
    try { sessionStorage.setItem(PWA_SESSION_KEY, '1') } catch {}
    return true
  }
  let rememberedLaunch = false
  try { rememberedLaunch = sessionStorage.getItem(PWA_SESSION_KEY) === '1' } catch {}
  return (
    rememberedLaunch ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/**
 * The main site and Warsztat apps are scoped to "/", so on Android they capture /kierowca links and open them
 * inside themselves – where the driver app cannot be installed. The driver app's start_url carries ?app=kierowca,
 * which tells its own window apart from one of those.
 */
const DRIVER_APP_SESSION_KEY = 'yummy-driver-app-session'

export function isDriverAppWindow() {
  if (typeof window === 'undefined') return false
  if (new URLSearchParams(window.location.search).get('app') === 'kierowca') {
    try { sessionStorage.setItem(DRIVER_APP_SESSION_KEY, '1') } catch {}
    return true
  }
  try { return sessionStorage.getItem(DRIVER_APP_SESSION_KEY) === '1' } catch { return false }
}

export const isPushSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator

const CUSTOMER_PUSH_DISABLED_KEY = 'yummy-customer-push-disabled'

export function isCustomerPushDisabled() {
  try {
    return localStorage.getItem(CUSTOMER_PUSH_DISABLED_KEY) === '1'
  } catch {
    return false
  }
}

function setCustomerPushDisabled(disabled: boolean) {
  try {
    if (disabled) localStorage.setItem(CUSTOMER_PUSH_DISABLED_KEY, '1')
    else localStorage.removeItem(CUSTOMER_PUSH_DISABLED_KEY)
  } catch {}
}

export type CustomerPushStatus = 'unsupported' | 'blocked' | 'on' | 'off'

/** Inspects browser permission and active Web Push subscription for customer notifications. */
export async function getCustomerPushStatus(): Promise<CustomerPushStatus> {
  if (!isPushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted' || isCustomerPushDisabled()) return 'off'
  try {
    const registration = await navigator.serviceWorker.getRegistration('/') ?? await registerServiceWorker()
    const subscription = await registration?.pushManager.getSubscription()
    return subscription ? 'on' : 'off'
  } catch {
    return 'off'
  }
}

/** Subscribes a customer device (installed public PWA or browser) to general Yummy notifications. */
export async function subscribeCustomerPush(app: CustomerPushApp, extraHeaders: Record<string, string> = {}) {
  try {
    const registration = await readyRegistration()
    const response = await fetch('/api/push')
    if (!response.ok) return false
    const { publicKey } = (await response.json()) as { publicKey: string }
    const applicationServerKey = base64UrlToBytes(publicKey)

    const subscription = await ensurePushSubscription(registration, applicationServerKey)

    const saved = await fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify({ ...subscription.toJSON(), app }),
    })
    if (saved.ok) setCustomerPushDisabled(false)
    return saved.ok
  } catch {
    return false
  }
}

/** Unsubscribes this customer device from public Web Push on both the server and the browser. */
export async function unsubscribeCustomerPush() {
  setCustomerPushDisabled(true)
  try {
    const registration = await navigator.serviceWorker.getRegistration('/') ?? await registerServiceWorker()
    const subscription = await registration?.pushManager.getSubscription()
    if (!subscription) return true
    await fetch('/api/push', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    })
    await subscription.unsubscribe()
    return true
  } catch {
    return false
  }
}

/** Same rule as the service worker: the panel is "active" only when it is visible and focused. */
const isPanelActiveOnScreen = () => document.visibilityState === 'visible' && document.hasFocus()

/**
 * Local fallback notification for when the page is alive but not in front of the user and push is not set up.
 * Same tag as the push; the service worker skips a push whose tag is already shown, so they never double up.
 */
export async function showSystemNotification(title: string, body: string, tag?: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return
  if (Notification.permission !== 'granted' || isPushDisabled() || isPanelActiveOnScreen()) return
  const options: NotificationOptions = { body, tag, icon: '/warsztat-icon-192.png', badge: '/notification-badge.png', silent: isWorkshopMuted(), requireInteraction: true, data: { url: '/warsztat' } }
  const registration = await registerServiceWorker()
  if (registration) await registration.showNotification(title, options)
  else new Notification(title, options)
}
