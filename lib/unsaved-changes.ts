'use client'

import { useEffect, useId, useSyncExternalStore } from 'react'

const dirtyForms = new Set<string>()
const listeners = new Set<() => void>()
let pendingLeave: (() => void) | null = null

const emit = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  // Older Chromium/Safari only show the native "leave site?" prompt when returnValue is set.
  event.returnValue = ''
}

function syncUnloadListener() {
  if (dirtyForms.size > 0) window.addEventListener('beforeunload', onBeforeUnload)
  else window.removeEventListener('beforeunload', onBeforeUnload)
}

function setFormDirty(id: string, dirty: boolean) {
  if (dirty) dirtyForms.add(id)
  else dirtyForms.delete(id)
  syncUnloadListener()
}

export function hasUnsavedChanges() {
  return dirtyForms.size > 0
}

/** Registers a form's unsaved state: closing/reloading the tab and in-app navigation ask before discarding it. */
export function useUnsavedChanges(dirty: boolean) {
  const id = useId()
  useEffect(() => {
    setFormDirty(id, dirty)
    return () => setFormDirty(id, false)
  }, [id, dirty])
}

/** Runs `proceed` right away when nothing is dirty, otherwise waits for the user to confirm in UnsavedChangesDialog. */
export function guardLeave(proceed: () => void) {
  if (!hasUnsavedChanges()) {
    proceed()
    return
  }
  pendingLeave = proceed
  emit()
}

export function usePendingLeave() {
  return useSyncExternalStore(subscribe, () => pendingLeave !== null, () => false)
}

export function confirmLeave() {
  const proceed = pendingLeave
  pendingLeave = null
  dirtyForms.clear()
  syncUnloadListener()
  emit()
  proceed?.()
}

export function cancelLeave() {
  pendingLeave = null
  emit()
}
