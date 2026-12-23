'use client'

import { useEffect } from 'react'

/** Drops the saved panel page in the service worker, so a signed-out device never boots into the old panel. */
export async function clearStaffShell() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  registration?.active?.postMessage({ type: 'clear-staff-shell' })
  await caches?.delete('yummy-staff-shell-v1').catch(() => false)
}

/**
 * Marks a signed-in staff page so the service worker may keep it for an instant return after the phone discarded
 * the minimized app (see public/sw.js). When the saved copy turns out to be outdated (logged out, role changed),
 * the worker asks the page to reload from the server.
 */
export function StaffShellMarker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'staff-shell-outdated') window.location.reload()
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])
  return <meta name="yummy-staff-shell" content="1" />
}
