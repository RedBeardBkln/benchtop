import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SignupCta, SiteLayout } from '@/components/site/site-layout'
import { JsonLd } from '@/components/site/json-ld'
import { COMPARISONS, findComparison } from '@/lib/compare'
import { formatDate } from '@/lib/articles'
import { breadcrumbJsonLd, pageMetadata } from '@/lib/seo'

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false
export function generateStaticParams() {
  return COMPARISONS.map(c => ({ slug: c.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = findComparison((await params).slug)
  if (!c) return {}
  return pageMetadata({ title: c.title, description: c.description, path: `/compare/${c.slug}` })
}

export default async function ComparePage({ params }: Props) {
  const c = findComparison((await params).slug)
  if (!c) notFound()
  const path = `/compare/${c.slug}`
  const themTitle = c.them[0].toUpperCase() + c.them.slice(1)

  return (
    <SiteLayout>
      <JsonLd data={breadcrumbJsonLd([{ name: 'Compare', path: '/compare' }, { name: `Benchtop vs ${c.them}`, path }])} />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-12 pb-10 sm:pt-16">
        <nav aria-label="Breadcrumb" className="font-mono text-xs uppercase tracking-wider text-lcd-600">
          <Link href="/compare" className="hover:underline">Compare</Link>
        </nav>
        <h1 className="mt-3 text-4xl sm:text-5xl font-semibold tracking-tight text-gray-900">Benchtop vs {c.them}</h1>
        <p className="mt-4 text-lg text-gray-600">{c.intro}</p>

        <div className="mt-10 overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="min-w-full text-[15px] border-collapse">
            <thead>
              <tr className="bg-gray-50 text-left">
                <th scope="col" className="px-4 py-3 font-semibold text-gray-600 w-1/5"><span className="sr-only">Feature</span></th>
                <th scope="col" className="px-4 py-3 font-semibold text-gray-900 w-2/5">Benchtop</th>
                <th scope="col" className="px-4 py-3 font-semibold text-gray-900 w-2/5">{themTitle}</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map(r => (
                <tr key={r.feature} className="border-t border-gray-100 align-top">
                  <th scope="row" className="px-4 py-3 text-left font-medium text-gray-700">{r.feature}</th>
                  <td className="px-4 py-3 text-gray-800">{r.benchtop}</td>
                  <td className="px-4 py-3 text-gray-800">{r.them}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          <section className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="text-xl font-semibold text-gray-900">Choose {c.them} if…</h2>
            <ul className="mt-3 list-disc pl-5 space-y-2 text-gray-800">{c.chooseThem.map(s => <li key={s}>{s}</li>)}</ul>
          </section>
          <section className="rounded-xl border-[1.5px] border-ink-900 bg-white p-5">
            <h2 className="text-xl font-semibold text-gray-900">Choose Benchtop if…</h2>
            <ul className="mt-3 list-disc pl-5 space-y-2 text-gray-800">{c.chooseBenchtop.map(s => <li key={s}>{s}</li>)}</ul>
          </section>
        </div>

        {c.checkedOn && (
          <p className="mt-10 text-sm text-gray-500">
            Details about {c.them} come from its own website and were checked on {formatDate(c.checkedOn)}:{' '}
            {c.sources.map((s, i) => (
              <span key={s.url}>
                {i > 0 && ', '}
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-700 hover:underline">{s.label}</a>
              </span>
            ))}
            . Products change, so check their site for the latest. Spotted something out of date? Tell us and we’ll fix it.
          </p>
        )}
      </div>
      <SignupCta />
    </SiteLayout>
  )
}
