'use client'

import { useSyncExternalStore } from 'react'

/**
 * Per-device "Mute" for the whole workshop: order chimes, the external-order alarm, chat sounds,
 * vibration and the sound of system notifications. Notifications still appear, just silently.
 */
const STORAGE_KEY = 'yummy-workshop-muted'
const LEGACY_KEY = 'yummy-chat-muted'
// The service worker can't read localStorage, so the flag is mirrored into Cache Storage for push handling.
const PREFS_CACHE = 'yummy-prefs'
const MUTED_URL = '/__prefs/workshop-muted'
const listeners = new Set<() => void>()

export function isWorkshopMuted() {
  try { return localStorage.getItem(STORAGE_KEY) === '1' || localStorage.getItem(LEGACY_KEY) === '1' } catch { return false }
}

async function mirrorToServiceWorker(muted: boolean) {
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(PREFS_CACHE)
    if (muted) await cache.put(MUTED_URL, new Response('1'))
    else await cache.delete(MUTED_URL)
  } catch {}
}

export function setWorkshopMuted(muted: boolean) {
  try {
    localStorage.removeItem(LEGACY_KEY)
    if (muted) localStorage.setItem(STORAGE_KEY, '1')
    else localStorage.removeItem(STORAGE_KEY)
  } catch {}
  void mirrorToServiceWorker(muted)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY || event.key === LEGACY_KEY) listener() }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function useWorkshopMuted() {
  return useSyncExternalStore(subscribe, isWorkshopMuted, () => false)
}
