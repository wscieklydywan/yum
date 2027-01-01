'use client'

import { useSyncExternalStore } from 'react'

// One shared 1-second clock: every timer ticks in the same frame, and only the components that show time re-render.
let current: number | null = null
let interval: number | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (interval === undefined) {
    current = Date.now()
    interval = window.setInterval(() => {
      current = Date.now()
      for (const notify of listeners) notify()
    }, 1000)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.clearInterval(interval)
      interval = undefined
    }
  }
}

const getSnapshot = () => current
const getServerSnapshot = () => null

export function useNow() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

const getWarsawDayKey = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
let currentDayKey = getWarsawDayKey()
let dayInterval: number | undefined
const dayListeners = new Set<() => void>()

function subscribeDayKey(listener: () => void) {
  dayListeners.add(listener)
  if (dayInterval === undefined) {
    currentDayKey = getWarsawDayKey()
    dayInterval = window.setInterval(() => {
      const next = getWarsawDayKey()
      if (next !== currentDayKey) {
        currentDayKey = next
        for (const notify of dayListeners) notify()
      }
    }, 60_000)
  }
  return () => {
    dayListeners.delete(listener)
    if (dayListeners.size === 0) {
      window.clearInterval(dayInterval)
      dayInterval = undefined
    }
  }
}

/** Warsaw YYYY-MM-DD date key that triggers a re-render only when midnight actually passes. */
export function useWarsawDayKey() {
  return useSyncExternalStore(subscribeDayKey, () => currentDayKey, () => currentDayKey)
}
