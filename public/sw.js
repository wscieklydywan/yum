// Yummy Warsztat service worker: makes the panel installable and shows "new order" push notifications.
// It deliberately does not cache orders – the panel must always show live data.
//
// Push messages are data-only (web-push sends an encrypted payload without an FCM `notification` block),
// so the browser never displays anything on its own – this worker is the single place that decides
// whether a system notification appears. That is what prevents duplicates.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {})
  await self.clients.claim()
})()))

const isPanelUrl = (url) => new URL(url).pathname.startsWith('/warsztat')
const isStaffAppPath = (pathname) => pathname.startsWith('/warsztat') || pathname.startsWith('/kierowca')

/**
 * When a phone discards a minimized panel, returning to it reloads the page while the radio is still waking up.
 * That request often aborts (ERR_CONNECTION_ABORTED) and the browser shows a dead error page that only a manual
 * restart fixes. For staff app pages we retry a few times, then serve a small self-healing screen that reloads
 * as soon as the server answers. Nothing is cached, so the panel always shows live data.
 */
const NAVIGATION_RETRY_DELAYS_MS = [400, 1200, 2500]
const NAVIGATION_TIMEOUT_MS = 10_000
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function fetchNavigation(event) {
  let lastError
  for (let attempt = 0; attempt <= NAVIGATION_RETRY_DELAYS_MS.length; attempt++) {
    try {
      const preloaded = attempt === 0 ? await event.preloadResponse : null
      if (preloaded) return preloaded
      return await fetch(event.request, { signal: AbortSignal.timeout(NAVIGATION_TIMEOUT_MS) })
    } catch (error) {
      lastError = error
      if (attempt < NAVIGATION_RETRY_DELAYS_MS.length) await wait(NAVIGATION_RETRY_DELAYS_MS[attempt])
    }
  }
  throw lastError
}

const reconnectPage = `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f7f3ef"><title>Łączenie…</title>
<style>
html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;background:#f7f3ef;color:#36312d;font-family:system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box}
main{max-width:340px;text-align:center}.spin{width:36px;height:36px;margin:0 auto 20px;border:3px solid #e8e3dd;border-top-color:#36312d;border-radius:50%;animation:s 0.9s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}h1{font-size:18px;margin:0 0 8px}p{font-size:14px;line-height:1.5;margin:0 0 20px;color:#6b635c}
button{font:inherit;font-weight:600;padding:12px 20px;border-radius:12px;border:1px solid #e8e3dd;background:#fff;color:#36312d;min-height:44px}
</style></head><body><main role="status" aria-live="polite">
<div class="spin" aria-hidden="true"></div><h1>Łączenie z panelem…</h1>
<p id="msg">Aplikacja była w tle i telefon przerwał połączenie. Wczytam ją sama, gdy tylko sieć wróci.</p>
<button type="button" id="retry">Spróbuj teraz</button>
</main><script>
(function(){var delays=[1000,2000,3000,5000,8000,10000],i=0,timer=null,busy=false;
function schedule(){clearTimeout(timer);timer=setTimeout(attempt,delays[Math.min(i++,delays.length-1)])}
function attempt(){if(busy)return;if(document.visibilityState!=='visible'){schedule();return}busy=true;
fetch(location.href,{method:'HEAD',cache:'no-store'}).then(function(r){if(r.ok||r.status<500){location.reload()}else{busy=false;schedule()}})
.catch(function(){busy=false;schedule()})}
document.getElementById('retry').addEventListener('click',function(){i=0;busy=false;attempt()});
window.addEventListener('online',function(){i=0;attempt()});
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'){i=0;attempt()}});
schedule()})();
</script></body></html>`

/**
 * Instant return after the phone discarded the minimized panel: the last signed-in page (HTML shell only – orders
 * are always loaded live by the page itself) is kept per path. If the network does not answer quickly, that shell is
 * shown at once and the page syncs data in the background, instead of a blank "Łączenie…" screen.
 * Only pages marked with <meta name="yummy-staff-shell"> are kept, so a sign-in page never replaces it,
 * and the copy is dropped on sign-out (message `clear-staff-shell`).
 */
const SHELL_CACHE = 'yummy-staff-shell-v1'
const STATIC_CACHE = 'yummy-static-v1'
const SHELL_MARKER = 'name="yummy-staff-shell"'
const SHELL_FALLBACK_AFTER_MS = 2500
const shellKey = (url) => new URL(new URL(url).pathname, self.location.origin).href

async function readShell(url) {
  const cache = await caches.open(SHELL_CACHE)
  return cache.match(shellKey(url))
}

/** Stores a fresh page as the shell. Returns false when it is not a signed-in staff page (e.g. sign-in after logout). */
async function storeShell(url, response) {
  if (!response || response.status !== 200 || response.redirected) return false
  if (!(response.headers.get('content-type') || '').includes('text/html')) return false
  const html = await response.clone().text().catch(() => '')
  const cache = await caches.open(SHELL_CACHE)
  if (!html.includes(SHELL_MARKER)) {
    await cache.delete(shellKey(url))
    return false
  }
  await cache.put(shellKey(url), new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }))
  return true
}

async function notifyShellOutdated(url) {
  const windows = await self.clients.matchAll({ type: 'window' })
  for (const client of windows) if (shellKey(client.url) === shellKey(url)) client.postMessage({ type: 'staff-shell-outdated' })
}

async function handleStaffNavigation(event) {
  const { request } = event
  const network = fetchNavigation(event)
  const cached = await readShell(request.url).catch(() => null)
  if (!cached) {
    const response = await network
    event.waitUntil(storeShell(request.url, response).catch(() => {}))
    return response
  }
  let timer
  const fallback = new Promise((resolve) => { timer = setTimeout(() => resolve(null), SHELL_FALLBACK_AFTER_MS) })
  const first = await Promise.race([network.catch(() => null), fallback])
  clearTimeout(timer)
  if (first) {
    event.waitUntil(storeShell(request.url, first).catch(() => {}))
    return first
  }
  // Network is slow or down: show the saved panel now, refresh the copy once the server answers.
  // If the server no longer serves the signed-in panel (logged out, role removed), the page is told to reload.
  event.waitUntil((async () => {
    const fresh = await network.catch(() => null)
    if (!fresh) return
    const stillStaff = await storeShell(request.url, fresh).catch(() => true)
    if (!stillStaff) await notifyShellOutdated(request.url)
  })())
  return cached
}

/** Next.js build assets are content-hashed and immutable, so a saved shell can always boot even with a weak signal. */
async function handleStaticAsset(request) {
  const cache = await caches.open(STATIC_CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok && (response.headers.get('cache-control') || '').includes('immutable')) await cache.put(request, response.clone()).catch(() => {})
  return response
}

/**
 * Menu photos live in Supabase Storage, which answers with `no-cache`, so every open of the menu re-downloaded them.
 * They change rarely: serve the saved copy instantly and refresh it quietly in the background.
 */
const MENU_IMAGE_CACHE = 'yummy-menu-images-v1'
const MENU_IMAGE_LIMIT = 300
const isMenuImage = (url, request) => request.destination === 'image' && /\/storage\/v1\/(object|render\/image)\/public\//.test(url.pathname)

async function trimMenuImages(cache) {
  const keys = await cache.keys()
  for (const key of keys.slice(0, Math.max(0, keys.length - MENU_IMAGE_LIMIT))) await cache.delete(key)
}

async function handleMenuImage(event) {
  const cache = await caches.open(MENU_IMAGE_CACHE)
  const hit = await cache.match(event.request)
  const isCors = event.request.mode === 'cors'
  // An opaque (no-cors) entry causes CORS errors for <img crossOrigin="anonymous">, so never serve it to CORS requests.
  const usableHit = hit && !(isCors && hit.type === 'opaque') ? hit : null
  const refresh = fetch(event.request).then(async (response) => {
    if (response.ok || (response.type === 'opaque' && !isCors)) {
      const existing = await cache.match(event.request)
      if (!(response.type === 'opaque' && existing?.ok)) {
        await cache.put(event.request, response.clone())
        await trimMenuImages(cache)
      }
    }
    return response
  })
  if (usableHit) {
    event.waitUntil(refresh.catch(() => {}))
    return usableHit
  }
  return refresh
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'clear-staff-shell') event.waitUntil(caches.delete(SHELL_CACHE))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin === self.location.origin && url.pathname.startsWith('/_next/static/')) {
    event.respondWith(handleStaticAsset(request))
    return
  }
  if (isMenuImage(url, request)) {
    event.respondWith(handleMenuImage(event))
    return
  }
  if (request.mode !== 'navigate') return
  if (!isStaffAppPath(url.pathname)) return
  event.respondWith(handleStaffNavigation(event).catch(() => new Response(reconnectPage, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })))
})

/**
 * Push is only a fallback: whenever a panel window is visible on screen, the panel itself alerts (sound + toast),
 * so no system notification is shown. `focused` is intentionally ignored – on tablets/split screen a visible
 * panel can report focused=false after a tap elsewhere. Another tab/app in front, minimized window, locked
 * screen or closed panel all make it hidden (or absent), so the system notification appears.
 */
async function isPanelActiveOnScreen() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return windows.some((client) => isPanelUrl(client.url) && client.visibilityState === 'visible')
}

/** Global workshop "Mute" set on this device (mirrored from localStorage by lib/workshop-mute.ts). */
async function isWorkshopMuted() {
  try { return Boolean(await caches.match('/__prefs/workshop-muted', { cacheName: 'yummy-prefs' })) } catch { return false }
}

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { title: 'Yummy Warsztat', body: event.data?.text() } }
  event.waitUntil((async () => {
    // General notifications for members of the installed Yummy Club app (rewards, coupons, promotions).
    if (data.audience === 'public') {
      await self.registration.showNotification(data.title || 'Yummy Club', {
        body: data.body || '',
        tag: data.tag,
        icon: '/club-icon-192.png',
        badge: '/club-badge.png',
        data: { url: data.url || '/yummy-club', campaignId: data.campaignId || null },
      })
      return
    }

    // Chat message: skip only when the recipient already has this very conversation open on screen
    // (an open chat keeps ?czat=<orderId> in its page URL).
    if (data.audience === 'chat') {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        client.postMessage({ type: 'chat-push', orderId: data.chat ?? null })
      }
      const chatOnScreen = windows.some((client) => client.visibilityState === 'visible' && new URL(client.url).searchParams.get('czat') === data.chat)
      if (chatOnScreen) return
      const staffUrl = /^\/(warsztat|kierowca)/.test(data.url || '')
      const icon = staffUrl ? '/warsztat-icon-192.png' : '/club-icon-192.png'
      const silent = staffUrl && await isWorkshopMuted()
      await self.registration.showNotification(data.title || 'Nowa wiadomość', {
        body: data.body || '',
        tag: data.tag,
        renotify: !silent,
        vibrate: silent ? [] : [200, 100, 200],
        icon,
        badge: '/notification-badge.png',
        silent,
        data: { url: data.url || '/' },
      })
      return
    }

    if (await isPanelActiveOnScreen()) return

    // The page may already have shown its local fallback with the same tag – don't alert twice for one order.
    if (data.tag) {
      const existing = await self.registration.getNotifications({ tag: data.tag })
      if (existing.length) return
    }

    const silent = await isWorkshopMuted()
    await self.registration.showNotification(data.title || 'Nowe zamówienie', {
      body: data.body || '',
      tag: data.tag,
      renotify: Boolean(data.tag) && !silent,
      requireInteraction: true,
      vibrate: silent ? [] : [300, 150, 300, 150, 300],
      icon: '/warsztat-icon-192.png',
      badge: '/notification-badge.png',
      silent,
      data: { url: data.url || '/warsztat' },
    })
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url || '/warsztat'
  const campaignId = event.notification.data?.campaignId || null
  event.waitUntil((async () => {
    if (campaignId) {
      fetch('/api/push/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId }),
        keepalive: true,
      }).catch(() => {})
    }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!isPanelUrl(new URL(url, self.location.origin).href)) {
      const isClubTarget = new URL(url, self.location.origin).pathname.startsWith('/yummy-club')
      const isClubUrl = (clientUrl) => new URL(clientUrl).pathname.startsWith('/yummy-club')
      const customerWindow = isClubTarget
        ? windows.find((client) => isClubUrl(client.url))
        : windows.find((client) => !isPanelUrl(client.url))
      if (customerWindow) {
        await customerWindow.focus()
        return customerWindow.navigate ? customerWindow.navigate(url).catch(() => null) : null
      }
      return self.clients.openWindow(url)
    }
    const existing = windows.find((client) => isPanelUrl(client.url))
    if (existing) {
      await existing.focus()
      // Chat deep link (?czat=…) must reach the panel so it opens the conversation.
      if (new URL(url, self.location.origin).search && existing.navigate) return existing.navigate(url).catch(() => null)
      return existing
    }
    return self.clients.openWindow(url)
  })())
})
