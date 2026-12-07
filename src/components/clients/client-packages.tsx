'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Check, ChevronDown, ChevronRight, Copy, Loader2, Mail, Package, X } from 'lucide-react'
import { readErrorMessage } from '@/lib/utils'
import { Section } from '@/components/records/record-fields'
import { btnPrimary, btnSecondary } from '@/components/settings/ui'
import { addPanels } from '@/components/settings/export-data-dialog'
import { createClient } from '@/lib/supabase/client'
import {
  DEFAULT_PACKAGE_CHOICES, EXPORT_CATEGORIES, FORMAT_LABEL, PACKAGE_CATEGORY_KEYS, PACKAGE_LABELS,
  type AnyFormat, type PackageCategory, type PackageChoices, type PanelFormat, type PanelJob,
} from '@/lib/export/model'

// Client data packages: hand a client everything held for them, through a private download link whose
// every view and download is logged (see lib/client-packages-server.ts). Account admins only.

const PACKAGE_BUCKET = 'client-packages'
const EXPIRY_DAYS = [30, 7, 14, 90]

type Contact = { name: string; email: string | null }

type PackageEvent = { kind: 'viewed' | 'code_sent' | 'code_failed' | 'unlocked' | 'downloaded' | 'emailed'; at: string; ip: string | null; userAgent: string | null; detail: string | null }

type ClientPackage = {
  id: string
  state: 'ready' | 'building' | 'expired' | 'revoked'
  createdAt: string
  createdByEmail: string | null
  expiresAt: string
  revokedAt: string | null
  bytes: number | null
  message: string | null
  /** Who the link was emailed to: the code that opens the package can only go to them */
  recipients: string[]
  options: { choices?: PackageChoices; includeCosts?: boolean }
  contents: { counts?: { projects: number; formulations: number; ingredients: number; suppliers: number; documents: number }; panels?: number }
  link: string | null
  events: PackageEvent[]
}

type CreateResponse = {
  id: string
  link: string
  panels: null | {
    format: PanelFormat
    jobs: PanelJob[]
    root: string
    downloadUrl: string
    upload: { path: string; token: string }
  }
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium' })
const mb = (b: number | null) => (b ? (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`) : '')

/** A short description of the browser that opened the link */
function browserOf(ua: string | null) {
  if (!ua) return ''
  const b = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : ''
  return [b, os].filter(Boolean).join(' on ')
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-center gap-2">
      <input readOnly value={link} onFocus={e => e.target.select()} aria-label="Download link"
        className="min-w-0 flex-1 px-2.5 py-1.5 text-xs font-mono text-gray-700 bg-gray-50 border border-gray-200 rounded-md" />
      <button type="button"
        onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) }
          catch { toast.error('Couldn’t copy. Select the link and copy it.') }
        }}
        data-tip="Copy the link to send it yourself"
        className="inline-flex shrink-0 items-center gap-1 px-2.5 py-1.5 text-xs border border-gray-200 rounded-md hover:bg-gray-50">
        {copied ? <Check size={12} className="text-green-600" /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

/** Pick client contacts (or type addresses) and email them the link */
function EmailLink({ clientId, pkg, contacts, onSent }: { clientId: string; pkg: ClientPackage; contacts: Contact[]; onSent: () => void }) {
  const withEmail = contacts.filter(c => c.email)
  const [picked, setPicked] = useState<Set<string>>(() => new Set(withEmail.slice(0, 1).map(c => c.email!.toLowerCase())))
  const [extra, setExtra] = useState('')
  const extraList = extra.split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean)
  const to = [...new Set([...picked, ...extraList])]

  const send = useMutation({
    mutationFn: async () => {
      const r = await fetch(`/api/clients/${clientId}/packages/${pkg.id}/email`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to }),
      })
      if (!r.ok) throw new Error(await readErrorMessage(r, 'The email couldn’t be sent'))
    },
    onSuccess: () => { toast.success(`Link emailed to ${to.join(', ')}`); setExtra(''); onSent() },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div className="space-y-2">
      {withEmail.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {withEmail.map(c => {
            const email = c.email!.toLowerCase()
            return (
              <label key={email} className="flex items-center gap-1.5 text-sm text-gray-700">
                <input type="checkbox" className="rounded border-gray-300" checked={picked.has(email)}
                  onChange={e => setPicked(prev => { const n = new Set(prev); if (e.target.checked) n.add(email); else n.delete(email); return n })} />
                {c.name} <span className="text-gray-400">{c.email}</span>
              </label>
            )
          })}
        </div>
      )}
      <div className="flex items-center gap-2">
        <input value={extra} onChange={e => setExtra(e.target.value)} type="text" inputMode="email"
          placeholder={withEmail.length ? 'Other addresses (optional)' : 'name@client.com'} aria-label="Email addresses"
          className="min-w-0 flex-1 px-2.5 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" />
        <button type="button" onClick={() => send.mutate()} disabled={to.length === 0 || send.isPending}
          data-tip={to.length === 0 ? 'Choose or type who to send it to.' : 'Emails the link from Benchtop with your message. Replies come to you.'}
          className="inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
          {send.isPending ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />} Send
        </button>
      </div>
    </div>
  )
}

function PackageDialog({ clientId, clientName, contacts, onClose }: { clientId: string; clientName: string; contacts: Contact[]; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [choices, setChoices] = useState<PackageChoices>(DEFAULT_PACKAGE_CHOICES)
  const [includeCosts, setIncludeCosts] = useState(false)
  const [expiresInDays, setExpiresInDays] = useState(30)
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<ClientPackage | null>(null)
  const busy = status !== null
  const nothing = PACKAGE_CATEGORY_KEYS.every(k => choices[k] === 'skip')

  async function build() {
    setError(null)
    setStatus('Packaging the data. This can take a minute.')
    try {
      const r = await fetch(`/api/clients/${clientId}/packages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choices, includeCosts, expiresInDays, message: message.trim() || undefined, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The package couldn’t be made. Try again.')
      const created = data as CreateResponse

      if (created.panels) {
        // Draw the Nutrition Facts panels into the zip and put it back (the server can't draw them)
        const p = created.panels
        const file = await fetch(p.downloadUrl).catch(() => null)
        if (!file?.ok) throw new Error('Couldn’t add the Nutrition Facts panels. Try again, or skip the panels.')
        const total = p.jobs.length
        setStatus(`Adding Nutrition Facts panels (0 of ${total})…`)
        const zip = await addPanels(await file.blob(), p.root, p.format, p.jobs, n => setStatus(`Adding Nutrition Facts panels (${n} of ${total})…`))
        setStatus('Saving the package…')
        const { error: upErr } = await createClient().storage.from(PACKAGE_BUCKET)
          .uploadToSignedUrl(p.upload.path, p.upload.token, zip, { contentType: 'application/zip', upsert: true })
        if (upErr) throw new Error('Couldn’t save the package with its Nutrition Facts panels. Try again.')
        const fin = await fetch(`/api/clients/${clientId}/packages/${created.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ finish: true }),
        })
        if (!fin.ok) throw new Error(await readErrorMessage(fin, 'Couldn’t finish the package. Try again.'))
      }

      await queryClient.invalidateQueries({ queryKey: ['client-packages', clientId] })
      const list = queryClient.getQueryData<ClientPackage[]>(['client-packages', clientId])
      setDone(list?.find(x => x.id === created.id) ?? {
        id: created.id, state: 'ready', createdAt: new Date().toISOString(), createdByEmail: null, expiresAt: '', revokedAt: null,
        bytes: null, message: null, recipients: [], options: {}, contents: {}, link: created.link, events: [],
      })
      setStatus(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The package couldn’t be made. Try again.')
      setStatus(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={busy ? undefined : onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 p-5 space-y-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-gray-900">{done ? 'Package ready' : `Package data for ${clientName}`}</h3>
            <p className="text-sm text-gray-500 mt-0.5">
              {done
                ? 'Email the link to your client. It opens with a code we email to the same addresses, and you’ll see here when they open it and download it.'
                : 'Bundles everything you hold for this client into one zip they download from a private link.'}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="p-1 -m-1 text-gray-400 hover:text-gray-600 disabled:opacity-40">
            <X size={16} />
          </button>
        </div>

        {done ? (
          <>
            <div>
              <div className="text-xs font-medium text-gray-600 mb-1.5">Email the link</div>
              <EmailLink clientId={clientId} pkg={done} contacts={contacts}
                onSent={() => queryClient.invalidateQueries({ queryKey: ['client-packages', clientId] })} />
            </div>
            {done.link && (
              <div className="space-y-1">
                <div className="text-xs font-medium text-gray-600">Link</div>
                <CopyLink link={done.link} />
                <p className="text-xs text-gray-500">If you send the link yourself, email it from Benchtop too (or first), so your client can get the code that opens it.</p>
              </div>
            )}
            <div className="flex justify-end pt-1">
              <button type="button" onClick={onClose} className={btnSecondary}>Done</button>
            </div>
          </>
        ) : (
          <form onSubmit={e => { e.preventDefault(); if (!busy && !nothing) void build() }} className="space-y-4">
            <fieldset disabled={busy} className="space-y-4">
              <div className="divide-y divide-gray-100 border border-gray-200 rounded-lg">
                {PACKAGE_CATEGORY_KEYS.map((key: PackageCategory) => {
                  const cat = EXPORT_CATEGORIES[key]
                  const selected = choices[key] as AnyFormat
                  return (
                    <div key={key} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-3 py-2.5">
                      <div className="min-w-0 flex-1 text-sm font-medium text-gray-800">{PACKAGE_LABELS[key]}</div>
                      <div role="radiogroup" aria-label={`${PACKAGE_LABELS[key]} format`} className="inline-flex shrink-0 self-start sm:self-auto rounded-md border border-gray-200 p-0.5 bg-gray-50">
                        {(cat.options as readonly AnyFormat[]).map(format => {
                          const on = selected === format
                          return (
                            <label key={format} className={`px-2.5 py-1 text-xs rounded cursor-pointer transition-colors ${
                              on ? (format === 'skip' ? 'bg-white text-gray-700 font-medium shadow-sm ring-1 ring-gray-400' : 'bg-white text-blue-700 font-medium shadow-sm ring-1 ring-blue-500') : 'text-gray-600 hover:text-gray-900'
                            }`}>
                              <input type="radio" name={`package-${key}`} value={format} checked={on}
                                onChange={() => setChoices(prev => ({ ...prev, [key]: format }))} className="sr-only" />
                              {FORMAT_LABEL[format]}
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>

              <label className="flex items-start gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={includeCosts} onChange={e => setIncludeCosts(e.target.checked)} className="mt-0.5 rounded border-gray-300" />
                <span>
                  Include costs and supplier prices
                  <span className="block text-xs text-gray-500">Ingredient costs, supplier pack prices and formulation costing. Left out unless you tick this.</span>
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-gray-600 mb-1">Link works for</span>
                  <select value={expiresInDays} onChange={e => setExpiresInDays(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-sm border border-gray-200 rounded-md bg-white">
                    {[...EXPIRY_DAYS].sort((a, b) => a - b).map(d => <option key={d} value={d}>{d} days</option>)}
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="block text-xs font-medium text-gray-600 mb-1">Message to the client (optional)</span>
                  <textarea value={message} onChange={e => setMessage(e.target.value)} rows={2} maxLength={2000}
                    placeholder="Thanks for working with us. Here's everything from your projects."
                    className="w-full px-2.5 py-1.5 text-sm border border-gray-200 rounded-md resize-y" />
                </label>
              </div>

              <p className="text-xs text-gray-500">
                Includes {clientName}’s projects (archived ones too), every iteration of their formulations with process steps and
                nutrition, and the ingredients and suppliers those use. Your team, time entries, lab stock, other clients’ work
                and Sous Chef are never included.
              </p>
            </fieldset>

            {nothing && <p className="text-sm text-gray-600">Every part is skipped. Choose at least one to include.</p>}
            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              {status && <span className="text-xs text-gray-500 mr-auto" aria-live="polite">{status}</span>}
              <button type="button" onClick={onClose} disabled={busy} className={btnSecondary}>Cancel</button>
              <button type="submit" disabled={busy || nothing} className={`${btnPrimary} gap-1.5`}
                data-tip="Builds the zip and makes a private download link. Nothing is sent until you send the link.">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Package size={14} />}
                {busy ? 'Packaging…' : 'Create package'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

const STATE_BADGE: Record<ClientPackage['state'], { label: string; cls: string }> = {
  ready: { label: 'Link active', cls: 'bg-green-100 text-green-700' },
  building: { label: 'Not finished', cls: 'bg-amber-100 text-amber-700' },
  expired: { label: 'Expired', cls: 'bg-gray-100 text-gray-500' },
  revoked: { label: 'Turned off', cls: 'bg-gray-100 text-gray-500' },
}

const EVENT_LABEL: Record<PackageEvent['kind'], string> = {
  viewed: 'Opened the link', code_sent: 'Access code emailed', code_failed: 'Wrong code entered', unlocked: 'Entered the code',
  downloaded: 'Downloaded', emailed: 'Link emailed',
}

/** Who can get the code that opens it; a warning when nobody can yet */
function Recipients({ list }: { list: string[] }) {
  return list.length
    ? <p className="text-xs text-gray-500">Access codes go to {list.join(', ')}.</p>
    : <p className="text-xs text-amber-700">Not emailed yet. The package opens with a code sent to the addresses you email the link to, so email it before your client opens it.</p>
}

function PackageCard({ clientId, pkg, contacts }: { clientId: string; pkg: ClientPackage; contacts: Contact[] }) {
  const queryClient = useQueryClient()
  const [showLog, setShowLog] = useState(false)
  const [showEmail, setShowEmail] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['client-packages', clientId] })

  const turnOff = useMutation({
    mutationFn: async () => {
      const r = await fetch(`/api/clients/${clientId}/packages/${pkg.id}`, { method: 'DELETE' })
      if (!r.ok) throw new Error(await readErrorMessage(r, 'Couldn’t turn off the link'))
    },
    onSuccess: () => { toast.success('Link turned off'); setConfirmOff(false); refresh() },
    onError: (e: Error) => toast.error(e.message),
  })

  const downloads = pkg.events.filter(e => e.kind === 'downloaded')
  const views = pkg.events.filter(e => e.kind === 'viewed')
  const badge = STATE_BADGE[pkg.state]
  const c = pkg.contents.counts
  const summary = c
    ? [`${c.projects} project${c.projects === 1 ? '' : 's'}`, `${c.formulations} formulation${c.formulations === 1 ? '' : 's'}`, `${c.ingredients} ingredient${c.ingredients === 1 ? '' : 's'}`, `${c.suppliers} supplier${c.suppliers === 1 ? '' : 's'}`].join(' · ')
    : ''

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-gray-900">{day(pkg.createdAt)}</span>
        <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${badge.cls}`}>{badge.label}</span>
        {downloads.length > 0
          ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-700"
              data-tip={`First downloaded ${when(downloads[0].at)}`}>
              <Check size={11} /> Downloaded{downloads.length > 1 ? ` ${downloads.length} times` : ''}, last {day(downloads[downloads.length - 1].at)}
            </span>
          : views.length > 0
            ? <span className="text-xs text-gray-500">Opened {day(views[views.length - 1].at)}, not downloaded yet</span>
            : pkg.state === 'ready' && <span className="text-xs text-gray-400">Not opened yet</span>}
      </div>
      <p className="mt-0.5 text-xs text-gray-500">
        {[summary, mb(pkg.bytes), pkg.options.includeCosts ? 'with costs' : 'no costs',
          pkg.createdByEmail && `by ${pkg.createdByEmail}`,
          pkg.state === 'ready' && `link works until ${day(pkg.expiresAt)}`,
          pkg.state === 'revoked' && pkg.revokedAt && `turned off ${day(pkg.revokedAt)}`,
          pkg.state === 'expired' && `expired ${day(pkg.expiresAt)}`].filter(Boolean).join(' · ')}
      </p>

      {pkg.state === 'ready' && pkg.link && (
        <div className="mt-2 space-y-2">
          <CopyLink link={pkg.link} />
          <Recipients list={pkg.recipients} />
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button type="button" onClick={() => setShowEmail(v => !v)} className="inline-flex items-center gap-1 text-blue-600 hover:underline">
              <Mail size={12} /> Email link
            </button>
            <a href={`${pkg.link}?preview=1`} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline"
              data-tip="Opens the page your client sees. Previews aren’t logged.">Preview page</a>
            {confirmOff ? (
              <span className="inline-flex items-center gap-2">
                <span className="text-gray-700">Turn off this link? It stops working right away.</span>
                <button type="button" onClick={() => turnOff.mutate()} disabled={turnOff.isPending} className="text-red-600 font-medium hover:underline">
                  {turnOff.isPending ? 'Turning off…' : 'Turn off'}
                </button>
                <button type="button" onClick={() => setConfirmOff(false)} className="text-gray-500 hover:underline">Cancel</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmOff(true)} className="text-red-600 hover:underline"
                data-tip="Stops the link working and deletes the stored zip. The access log stays.">Turn off link</button>
            )}
          </div>
          {showEmail && <EmailLink clientId={clientId} pkg={pkg} contacts={contacts} onSent={() => { setShowEmail(false); refresh() }} />}
        </div>
      )}
      {pkg.state === 'building' && (
        <div className="mt-1 flex items-center gap-3 text-xs">
          <span className="text-gray-500">The package wasn’t finished (the window closed while adding Nutrition Facts panels). Create a new one.</span>
          <button type="button" onClick={() => turnOff.mutate()} disabled={turnOff.isPending} className="text-red-600 hover:underline">Remove</button>
        </div>
      )}

      {pkg.events.length > 0 && (
        <div className="mt-2">
          <button type="button" onClick={() => setShowLog(v => !v)} className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800">
            {showLog ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Access log ({pkg.events.length})
          </button>
          {showLog && (
            <ul className="mt-1.5 ml-4 space-y-1">
              {[...pkg.events].reverse().map((e, i) => (
                <li key={i} className="text-xs text-gray-600">
                  <span className="text-gray-400 tabular-nums">{when(e.at)}</span>{' · '}
                  <span className={e.kind === 'downloaded' ? 'font-medium text-gray-900' : ''}>{EVENT_LABEL[e.kind]}</span>
                  {(e.kind === 'emailed' || e.kind === 'code_sent') && e.detail ? ` to ${e.detail}` : ''}
                  {e.kind === 'unlocked' && e.detail ? ` (code sent to ${e.detail})` : ''}
                  {e.kind !== 'emailed' && (e.ip || e.userAgent) && (
                    <span className="text-gray-400">{' · '}{[browserOf(e.userAgent), e.ip].filter(Boolean).join(', ')}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  )
}

export function ClientPackages({ clientId, clientName, contacts }: { clientId: string; clientName: string; contacts: Contact[] }) {
  const [open, setOpen] = useState(false)
  const { data = [], isLoading } = useQuery<ClientPackage[]>({
    queryKey: ['client-packages', clientId],
    queryFn: async () => {
      const r = await fetch(`/api/clients/${clientId}/packages`)
      if (!r.ok) throw new Error(await readErrorMessage(r, 'Couldn’t load data packages'))
      return r.json()
    },
  })

  return (
    <Section
      title="Hand over data"
      description="Give the client a download of everything you hold for them, e.g. when a project wraps up and they’re moving on. You’ll see when they open and download it."
      action={
        <button type="button" onClick={() => setOpen(true)}
          data-tip="Choose what to include and make a private download link. Nothing is sent until you send the link."
          className="inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-sm border border-blue-200 text-blue-700 rounded-md hover:bg-blue-50">
          <Package size={14} /> Package data
        </button>
      }
    >
      {isLoading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : data.length === 0 ? (
        <p className="text-sm text-gray-400">No data packages yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {data.map(p => <PackageCard key={p.id} clientId={clientId} pkg={p} contacts={contacts} />)}
        </ul>
      )}
      {open && <PackageDialog clientId={clientId} clientName={clientName} contacts={contacts} onClose={() => setOpen(false)} />}
    </Section>
  )
}
