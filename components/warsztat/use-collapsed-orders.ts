'use client'

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'workshop:collapsed-orders'
const listeners = new Set<() => void>()
let collapsed: Set<string> | null = null

function read() {
  if (collapsed) return collapsed
  try {
    collapsed = new Set(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as string[])
  } catch {
    collapsed = new Set()
  }
  return collapsed
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setCollapsed(orderId: string, value: boolean) {
  const next = new Set(read())
  if (value) next.add(orderId)
  else next.delete(orderId)
  collapsed = next
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...next])) } catch {}
  listeners.forEach((listener) => listener())
}

/** Bar-only, per tab: a waiting card the staff folded away stays folded across re-renders and reloads. */
export function useCollapsedOrder(orderId: string) {
  const isCollapsed = useSyncExternalStore(subscribe, () => read().has(orderId), () => false)
  return [isCollapsed, (value: boolean) => setCollapsed(orderId, value)] as const
}
