'use client'

import { useCallback, useRef, useSyncExternalStore } from 'react'
import { guardLeave, hasUnsavedChanges } from './unsaved-changes'

const SYNC_EVENT = 'history-view-sync'
const INDEX_KEY = '__viewIndex'

type HistoryState = Record<string, unknown> | null

// The state the rendered views reflect. It lags behind window.history.state while a back/forward move waits for the
// "discard unsaved changes?" confirmation, so the form stays mounted with its draft until the user decides.
let committed: HistoryState | undefined
let skipNextPop = false
let popListening = false

const readState = (): HistoryState => (committed === undefined ? window.history.state : committed)
const indexOf = (state: HistoryState) => (state?.[INDEX_KEY] as number | undefined) ?? 0

function onPopState() {
  const next = window.history.state as HistoryState
  if (skipNextPop) {
    skipNextPop = false
    return
  }
  const delta = indexOf(next) - indexOf(readState())
  if (delta !== 0 && hasUnsavedChanges()) {
    skipNextPop = true
    window.history.go(-delta)
    guardLeave(() => window.history.go(delta))
    return
  }
  committed = next
  window.dispatchEvent(new Event(SYNC_EVENT))
}

function subscribe(onChange: () => void) {
  if (!popListening) {
    popListening = true
    window.addEventListener('popstate', onPopState)
  }
  window.addEventListener(SYNC_EVENT, onChange)
  return () => window.removeEventListener(SYNC_EVENT, onChange)
}

/**
 * View state stored in browser history: every change adds an entry, so the phone back button / back gesture
 * returns to the previous view instead of leaving the page. `clears` lists keys of nested views that should start
 * fresh when this view changes (e.g. marketing sub-page when switching the workshop section).
 *
 * Read through useSyncExternalStore: hydration renders the server value first and then switches to the value kept in
 * history, so after a refresh on another section the sidebar and the content never disagree (a mismatch left the
 * sidebar highlighting the wrong item and swallowed the first tap).
 *
 * Navigation (clicks and back/forward) asks for confirmation first when a form has unsaved changes.
 */
export function useHistoryView<T extends string>(key: string, initial: T, clears: string[] = []) {
  const clearsRef = useRef(clears)
  clearsRef.current = clears

  const view = useSyncExternalStore(
    subscribe,
    () => (readState()?.[key] as T | undefined) ?? initial,
    () => initial,
  )

  const navigate = useCallback((next: T) => {
    const current = (readState()?.[key] as T | undefined) ?? initial
    if (next === current) return
    guardLeave(() => {
      const base = window.history.state as HistoryState
      const state: Record<string, unknown> = { ...base, [key]: next, [INDEX_KEY]: indexOf(base) + 1 }
      delete state.modal
      for (const nested of clearsRef.current) delete state[nested]
      window.history.pushState(state, '')
      committed = state
      // Every hook bound to the same (or a cleared) key — e.g. the sidebar's marketing list — re-reads history state.
      window.dispatchEvent(new Event(SYNC_EVENT))
    })
  }, [key, initial])

  return [view, navigate] as const
}
