'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2, X } from 'lucide-react'
import type { LogEntry } from '@/lib/formulation-log'

// The formulation's change log (Options › Change log): who changed what and when, across every
// iteration, from when it was created. See lib/formulation-log.ts.

const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

export function ChangeLogDialog({ formulationId, currentVersion, onClose }: {
  formulationId: string
  currentVersion: number
  onClose: () => void
}) {
  const [scope, setScope] = useState<'all' | 'this'>('all')
  const { data, isLoading, error } = useQuery<{ entries: LogEntry[] }>({
    queryKey: ['formulation-log', formulationId],
    queryFn: async () => {
      const r = await fetch(`/api/formulations/${formulationId}/log`)
      const body = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(body.error ?? 'Could not load the change log')
      return body
    },
    staleTime: 0,
  })

  const entries = useMemo(() => {
    const all = data?.entries ?? []
    return scope === 'this' ? all.filter(e => e.version === currentVersion) : all
  }, [data, scope, currentVersion])

  const days = useMemo(() => {
    const out: Array<{ day: string; items: LogEntry[] }> = []
    for (const e of entries) {
      const day = dayLabel(e.at)
      if (out[out.length - 1]?.day !== day) out.push({ day, items: [] })
      out[out.length - 1].items.push(e)
    }
    return out
  }, [entries])

  const hasOlder = entries.some(e => e.source === 'activity')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-log-title"
        onClick={e => e.stopPropagation()}
        className="bg-white rounded-xl shadow-xl w-full max-w-2xl mx-4 p-5 space-y-4 max-h-[90vh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 id="change-log-title" className="text-base font-semibold text-gray-900">Change log</h3>
            <p className="text-sm text-gray-500 mt-1">Every change to this formulation, newest first, from when it was created.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1 text-gray-400 hover:text-gray-600 rounded">
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center gap-1 text-xs" role="group" aria-label="Which iterations">
          {([['all', 'All iterations'], ['this', `v${currentVersion} only`]] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setScope(value)}
              aria-pressed={scope === value}
              className={`px-2.5 py-1 rounded-md border transition-colors ${
                scope === value ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto -mx-1 px-1 flex-1">
          {isLoading && (
            <div className="flex items-center gap-2 text-sm text-gray-500 py-6 justify-center">
              <Loader2 size={14} className="animate-spin" /> Loading the change log…
            </div>
          )}
          {error && <p className="text-sm text-red-700 py-4">{error instanceof Error ? error.message : 'Could not load the change log'}</p>}
          {!isLoading && !error && entries.length === 0 && (
            <p className="text-sm text-gray-500 py-6 text-center">No changes recorded yet.</p>
          )}

          <div className="space-y-5">
            {days.map(({ day, items }) => (
              <section key={day}>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">{day}</h4>
                <ol className="space-y-2">
                  {items.map(e => (
                    <li key={e.id} className="rounded-lg border border-gray-100 px-3 py-2">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
                        <span className="font-medium text-gray-900">{e.summary}</span>
                        {e.count && e.count > 1 && (
                          <span className="text-[11px] text-gray-400" data-tip="Several saves in a row, shown as one change">{e.count} saves</span>
                        )}
                        <span className="ml-auto flex items-center gap-2 text-xs text-gray-500">
                          {e.version != null && (
                            <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-600">v{e.version}</span>
                          )}
                          <span>{timeLabel(e.at)}</span>
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">{e.userName}</div>
                      {e.details.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 text-xs text-gray-700">
                          {e.details.map((d, i) => <li key={i} className="break-words">· {d}</li>)}
                        </ul>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>

          {hasOlder && (
            <p className="mt-4 text-[11px] text-gray-400">
              Changes without details were made before the change log started recording them, so only the kind of change, who made it and when were kept.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
