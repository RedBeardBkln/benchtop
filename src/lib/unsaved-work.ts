'use client'

import { useEffect, useSyncExternalStore } from 'react'

// A page-wide record of whether anything on screen has unsaved work, so app-wide features (the
// "new version available" notice) can tell without knowing which editor is open.

const holders = new Set<symbol>()
const listeners = new Set<() => void>()
let leavingOnPurpose = false

function emit() {
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const snapshot = () => holders.size > 0

/** Marks the page as holding unsaved work while `dirty` is true. */
export function useRegisterUnsavedWork(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const key = Symbol('unsaved')
    holders.add(key)
    emit()
    return () => {
      holders.delete(key)
      emit()
    }
  }, [dirty])
}

/** Whether anything on the page has unsaved work right now. */
export function useHasUnsavedWork(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}

/** Reloads the page, skipping the "leave without saving?" prompt (the person already chose). */
export function reloadPage() {
  leavingOnPurpose = true
  window.location.reload()
}

/** True once reloadPage has been called, so beforeunload warnings stand aside. */
export function isLeavingOnPurpose() {
  return leavingOnPurpose
}
