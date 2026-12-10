'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, X } from 'lucide-react'
import type { StartHereStep } from '@/lib/start-here'

// The "Start here" checklist for a new account's owners and admins (see lib/start-here.ts).
// Hidden for good once every step is done, or in this browser when the person hides it.
export function StartHere({ accountId, steps, onNewProject }: { accountId: string; steps: StartHereStep[]; onNewProject: () => void }) {
  const storageKey = `benchtop:start-here-hidden:${accountId}`
  // Hidden until the stored choice is read, so it doesn't flash for people who hid it
  const [hidden, setHidden] = useState(true)
  useEffect(() => { setHidden(localStorage.getItem(storageKey) === '1') }, [storageKey])

  if (hidden) return null
  const done = steps.filter(s => s.done).length
  const next = steps.find(s => !s.done && !s.optional) ?? steps.find(s => !s.done)

  function hide() {
    localStorage.setItem(storageKey, '1')
    setHidden(true)
  }

  return (
    <section aria-labelledby="start-here-title" className="mb-6 sm:mb-8 rounded-lg border border-gray-200 bg-white p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="start-here-title" className="text-base font-semibold text-gray-900">Start here</h2>
          <p className="text-sm text-gray-500 mt-0.5">{done} of {steps.length} done. A few steps to get the most from your trial.</p>
        </div>
        <button type="button" onClick={hide} aria-label="Hide the start-here checklist" data-tip="Hide this checklist"
          className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100">
          <X size={16} />
        </button>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuemin={0}
        aria-valuemax={steps.length} aria-valuenow={done} aria-label="Start-here steps done">
        <div className="h-full rounded-full bg-lcd-400" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-4 divide-y divide-gray-100">
        {steps.map(s => (
          <li key={s.id} className="flex items-start gap-3 py-3">
            <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
              s.done ? 'border-lcd-500 bg-lcd-400 text-ink-900' : 'border-gray-300 bg-white'}`}>
              {s.done && <Check size={12} strokeWidth={3} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium ${s.done ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                {s.title}
                {s.optional && <span className="ml-2 text-xs font-normal text-gray-400 no-underline">Optional</span>}
                <span className="sr-only">{s.done ? ' (done)' : ''}</span>
              </p>
              {!s.done && <p className="text-sm text-gray-500 mt-0.5">{s.text}</p>}
            </div>
            {!s.done && s.href && (
              s.href === 'new-project' ? (
                <button type="button" onClick={onNewProject}
                  className={`shrink-0 text-sm font-medium ${s === next ? 'text-blue-600 hover:underline' : 'text-gray-600 hover:underline'}`}>
                  {s.action}
                </button>
              ) : (
                <Link href={s.href} className={`shrink-0 text-sm font-medium ${s === next ? 'text-blue-600 hover:underline' : 'text-gray-600 hover:underline'}`}>
                  {s.action}
                </Link>
              )
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
