import type { Metadata } from 'next'
import { Download, FileText, FlaskConical, FolderOpen, Leaf, Lock, Truck } from 'lucide-react'
import { lookupPackage } from '@/lib/client-packages-server'
import { isAccountLogoPath, logoContentType } from '@/lib/logo'
import { readLogo } from '@/lib/logo-server'
import { FORMAT_LABEL, PACKAGE_CATEGORY_KEYS, type PackageChoices } from '@/lib/export/model'
import type { PackageContents } from '@/lib/export/client-scope'
import { ViewBeacon } from '@/components/package/view-beacon'

// Public page for a client data package link. The firm's client opens it to see what's in the package
// and download it. The token is the only credential; views are logged by the page's script and downloads
// by the download route, so the firm can see the client got it.

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Your data package',
  robots: { index: false, follow: false },
  // Keep the link out of other sites' referrer logs
  referrer: 'no-referrer',
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

function fileSize(bytes: number | null) {
  if (!bytes) return null
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const longDate = (d: Date) => d.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })

async function logoDataUri(accountId: string, path: string | null) {
  const type = path ? logoContentType(path) : null
  if (!isAccountLogoPath(accountId, path) || !type) return null
  const bytes = await readLogo(path).catch(() => null)
  return bytes ? `data:${type};base64,${bytes.toString('base64')}` : null
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 px-4 py-10 sm:py-16">
      <div className="mx-auto w-full max-w-2xl">{children}</div>
    </div>
  )
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <Shell>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8 text-center">
        <Lock size={28} className="mx-auto text-gray-300 mb-4" />
        <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
        <p className="text-sm text-gray-500 mt-2">{text}</p>
      </div>
    </Shell>
  )
}

export default async function PackagePage({ params, searchParams }: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ error?: string; preview?: string }>
}) {
  const { token } = await params
  const { error, preview } = await searchParams
  // The firm looking at what their client will see: not logged, and the download is off
  const isPreview = preview === '1'
  const found = await lookupPackage(token)
  if (!found) return <Notice title="Link not found" text="Check that you copied the whole link, or ask whoever sent it for a new one." />

  const { pkg, firmName, state } = found
  if (state === 'revoked') return <Notice title="This link has been turned off" text={`Ask ${firmName} for a new link if you still need your data.`} />
  if (state === 'expired' || pkg.fileRemovedAt) return <Notice title="This link has expired" text={`It worked until ${longDate(pkg.expiresAt)}. Ask ${firmName} for a new link.`} />
  if (state === 'building') return <Notice title="Not quite ready" text={`${firmName} is still preparing this package. Try again in a few minutes.`} />

  const logo = await logoDataUri(pkg.accountId, found.logoPath)
  const contents = pkg.contents as Partial<PackageContents> & { panels?: number }
  const counts = contents.counts
  const choices = (pkg.options as { choices?: PackageChoices }).choices
  const includeCosts = !!(pkg.options as { includeCosts?: boolean }).includeCosts
  const size = fileSize(pkg.bytes)

  const highlights = [
    counts && { icon: FlaskConical, label: plural(counts.formulations, 'formulation'), detail: `${plural(counts.iterations, 'iteration')}, with process steps and nutrition`, on: choices?.formulations !== 'skip' },
    counts && { icon: FolderOpen, label: plural(counts.projects, 'project'), detail: 'Objectives, nutrition targets and your company record', on: choices?.projects !== 'skip' },
    counts && { icon: Leaf, label: plural(counts.ingredients, 'ingredient'), detail: 'Nutrient values, allergens and certifications', on: choices?.suppliers !== 'skip' },
    counts && { icon: Truck, label: plural(counts.suppliers, 'supplier'), detail: 'With their contacts', on: choices?.suppliers !== 'skip' },
    contents.panels ? { icon: FileText, label: plural(contents.panels, 'Nutrition Facts panel'), detail: 'Ready to use', on: choices?.nfp !== 'skip' } : null,
    counts?.documents ? { icon: FileText, label: plural(counts.documents, 'document'), detail: 'Spec sheets and COAs, as uploaded', on: choices?.documents !== 'skip' } : null,
  ].filter((h): h is NonNullable<typeof h> => !!h && h.on)

  const formats = choices
    ? PACKAGE_CATEGORY_KEYS.filter(k => choices[k] !== 'skip' && k !== 'documents')
        .map(k => ({ formulations: 'Formulations', projects: 'Projects', suppliers: 'Suppliers and ingredients', nfp: 'Nutrition Facts panels' } as Record<string, string>)[k] + ` (${FORMAT_LABEL[choices[k]]})`)
    : []

  return (
    <Shell>
      {!isPreview && <ViewBeacon token={token} />}
      {isPreview && (
        <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Preview: this is the page your client sees. Opening it here isn’t logged, and the download is turned off.
        </p>
      )}
      <div className="mb-8 flex items-center gap-3">
        {logo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={logo} alt={firmName} className="h-10 max-w-[200px] object-contain" />
          : <span className="text-lg font-semibold text-gray-900">{firmName}</span>}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Data package</p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold text-gray-900">{pkg.clientName}</h1>
          <p className="mt-2 text-sm text-gray-500">
            Prepared by {firmName} on {longDate(pkg.createdAt)}. Everything here is your data to keep.
          </p>

          {pkg.message && (
            <blockquote className="mt-5 border-l-4 border-gray-200 pl-4 text-sm text-gray-700 whitespace-pre-wrap">
              {pkg.message}
            </blockquote>
          )}

          {error && (
            <p className="mt-5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              The download couldn’t start. Try again in a moment.
            </p>
          )}

          <form method="post" action={`/package/${encodeURIComponent(token)}/download`} className="mt-6">
            <button type="submit" disabled={isPreview}
              className="disabled:opacity-50 disabled:cursor-not-allowed inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">
              <Download size={16} /> Download your data{size ? ` (${size})` : ''}
            </button>
          </form>
          <p className="mt-2 text-xs text-gray-400">
            One zip file. This link works until {longDate(pkg.expiresAt)}, so save a copy somewhere safe.
          </p>
        </div>

        {highlights.length > 0 && (
          <div className="border-t border-gray-100 bg-gray-50/60 p-6 sm:p-8">
            <h2 className="text-sm font-semibold text-gray-900">What’s inside</h2>
            <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {highlights.map(h => (
                <li key={h.label} className="flex gap-3">
                  <h.icon size={18} className="mt-0.5 shrink-0 text-blue-600" />
                  <div>
                    <div className="text-sm font-medium text-gray-900">{h.label}</div>
                    <div className="text-xs text-gray-500">{h.detail}</div>
                  </div>
                </li>
              ))}
            </ul>
            {formats.length > 0 && <p className="mt-5 text-xs text-gray-500">Files: {formats.join(' · ')}. A README in the zip lists everything.</p>}
            {!includeCosts && <p className="mt-1 text-xs text-gray-500">Ingredient costs and supplier prices aren’t included.</p>}
          </div>
        )}

        {contents.projects && contents.projects.length > 0 && choices?.formulations !== 'skip' && (
          <div className="border-t border-gray-100 p-6 sm:p-8">
            <h2 className="text-sm font-semibold text-gray-900">Projects and formulations</h2>
            <div className="mt-4 space-y-5">
              {contents.projects.map(p => (
                <div key={p.name}>
                  <div className="text-sm font-medium text-gray-800">{p.name}</div>
                  {p.formulations.length ? (
                    <ul className="mt-1.5 divide-y divide-gray-100 rounded-lg border border-gray-200">
                      {p.formulations.map(f => (
                        <li key={f.name} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <span className="min-w-0 truncate text-gray-700">{f.name}</span>
                          <span className="shrink-0 text-xs text-gray-400">
                            v{f.latestVersion}{f.iterations > 1 ? ` · ${f.iterations} iterations` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-gray-400">No formulations.</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <p className="mt-6 text-center text-xs text-gray-400">
        Questions about your data? Contact {firmName}.
      </p>
    </Shell>
  )
}
