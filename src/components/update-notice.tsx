'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { CLIENT_BUILD_ID, isNewBuild } from '@/lib/build-id'
import { reloadPage, useHasUnsavedWork } from '@/lib/unsaved-work'

// After a deploy, open tabs keep running the old build until they reload, and the old code can
// misbehave against the new server. This checks for a new build now and then, and when there is
// one asks for a reload: a blocking prompt when nothing is unsaved, or a banner that stays put
// while there's work to save first.

const CHECK_EVERY_MS = 5 * 60 * 1000
/** Checks when the tab regains focus, at most this often */
const MIN_GAP_MS = 60 * 1000
/** "Save my work first" keeps the prompt away for this long, unless the person saves or moves on sooner */
const DEFER_MS = 10 * 60 * 1000

export function UpdateNotice() {
  const pathname = usePathname()
  const hasUnsaved = useHasUnsavedWork()
  const [available, setAvailable] = useState(false)
  const [deferred, setDeferred] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const lastCheck = useRef(0)

  const check = useCallback(async () => {
    if (!CLIENT_BUILD_ID || document.visibilityState !== 'visible') return
    if (Date.now() - lastCheck.current < MIN_GAP_MS) return
    lastCheck.current = Date.now()
    try {
      const r = await fetch('/api/version', { cache: 'no-store' })
      if (!r.ok) return
      const { buildId } = await r.json()
      if (isNewBuild(CLIENT_BUILD_ID, buildId)) setAvailable(true)
    } catch {
      // Offline or mid-deploy: try again next time
    }
  }, [])

  useEffect(() => {
    if (!CLIENT_BUILD_ID || available) return
    const timer = setInterval(check, CHECK_EVERY_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
    }
  }, [available, check])

  // Moving to another page is a good moment to update, so it brings the prompt back
  useEffect(() => { setDeferred(false) }, [pathname])

  // The prompt comes back once the unsaved work is saved, or after a while
  const hadUnsaved = useRef(hasUnsaved)
  useEffect(() => {
    if (hadUnsaved.current && !hasUnsaved) setDeferred(false)
    hadUnsaved.current = hasUnsaved
    if (!hasUnsaved) setConfirmDiscard(false)
  }, [hasUnsaved])
  useEffect(() => {
    if (!deferred) return
    const t = setTimeout(() => setDeferred(false), DEFER_MS)
    return () => clearTimeout(t)
  }, [deferred])

  // A print preview opened in its own tab isn't somewhere to interrupt
  if (!available || pathname.endsWith('/print')) return null

  if (!hasUnsaved && !deferred) {
    return (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 print:hidden"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="update-notice-title"
        aria-describedby="update-notice-body"
      >
        <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-600">
            <RefreshCw size={18} />
          </div>
          <h2 id="update-notice-title" className="text-base font-semibold text-gray-900">A new version of Benchtop is available</h2>
          <p id="update-notice-body" className="mt-2 text-sm text-gray-600">
            Reload to keep working on the latest version. It only takes a moment.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              autoFocus
              onClick={reloadPage}
              className="w-full px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => setDeferred(true)}
              data-tip="Hides this for a few minutes so you can save anything you're in the middle of. A banner stays at the top until you reload."
              className="w-full px-4 py-2 text-sm text-gray-600 hover:text-gray-900"
            >
              Save my work first
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[200] w-[calc(100%-1.5rem)] max-w-xl rounded-lg bg-ink-900 text-ink-50 px-4 py-3 shadow-lg print:hidden"
      role="status"
    >
      {confirmDiscard ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-sm flex-1 min-w-[12rem]">Reload without saving? Your unsaved changes will be lost.</span>
          <button type="button" onClick={() => setConfirmDiscard(false)} className="text-sm text-gray-300 hover:text-white">
            Keep editing
          </button>
          <button
            type="button"
            onClick={reloadPage}
            className="px-3 py-1.5 text-sm bg-amber-600 text-white rounded-md hover:bg-amber-700"
          >
            Reload anyway
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <RefreshCw size={16} className="shrink-0 text-blue-300" />
          <span className="text-sm flex-1 min-w-[12rem]">
            A new version of Benchtop is available.{' '}
            {hasUnsaved ? 'Save your changes, then reload.' : 'Reload when you’re ready.'}
          </span>
          <button
            type="button"
            onClick={() => (hasUnsaved ? setConfirmDiscard(true) : reloadPage())}
            className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700"
          >
            Reload
          </button>
        </div>
      )}
    </div>
  )
}
