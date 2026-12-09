import Link from 'next/link'
import { InviteCta, SiteLayout } from '@/components/site/site-layout'
import { JsonLd } from '@/components/site/json-ld'
import { TOOLS, tool, type ToolSlug } from '@/lib/tools'
import { breadcrumbJsonLd, SITE_URL } from '@/lib/seo'

// Frame for one free calculator: heading, the calculator, an explanation, then the other tools
export function ToolPage({ slug, intro, children, explainer }: {
  slug: ToolSlug
  intro: React.ReactNode
  children: React.ReactNode
  explainer: React.ReactNode
}) {
  const t = tool(slug)
  const path = `/tools/${slug}`
  return (
    <SiteLayout>
      <JsonLd data={[
        breadcrumbJsonLd([{ name: 'Free tools', path: '/tools' }, { name: t.name, path }]),
        {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: t.name,
          description: t.description,
          url: `${SITE_URL}${path}`,
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web browser',
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        },
      ]} />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-12 pb-10 sm:pt-16">
        <nav aria-label="Breadcrumb" className="font-mono text-xs uppercase tracking-wider text-lcd-600">
          <Link href="/tools" className="hover:underline">Free tools</Link>
        </nav>
        <h1 className="mt-3 text-4xl sm:text-5xl font-semibold tracking-tight text-gray-900">{t.name}</h1>
        <p className="mt-4 text-lg text-gray-600">{intro}</p>
        <div className="mt-8">{children}</div>
        <p className="mt-3 text-xs text-gray-500">Runs in your browser. Nothing you type is sent anywhere.</p>
        <div className="mt-12 space-y-4 text-[17px] leading-relaxed text-gray-800 [&_h2]:pt-4 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-gray-900 [&_a]:text-blue-700 [&_a]:underline [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5">
          {explainer}
        </div>
      </div>
      <section className="max-w-3xl mx-auto px-4 sm:px-6 pb-4">
        <h2 className="text-xl font-semibold tracking-tight text-gray-900">More free tools</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-3">
          {TOOLS.filter(o => o.slug !== slug).map(o => (
            <li key={o.slug}>
              <Link href={`/tools/${o.slug}`} className="block h-full rounded-lg border border-gray-200 bg-white p-4 hover:border-gray-400 transition-colors">
                <div className="font-semibold text-gray-900">{o.name}</div>
                <p className="mt-1 text-sm text-gray-600">{o.blurb}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <InviteCta title="Skip the calculator" text="Benchtop does this math from your formula and keeps the Nutrition Facts panel, ingredient statement and costs up to date as you change it. It is invitation only during the beta." />
    </SiteLayout>
  )
}
