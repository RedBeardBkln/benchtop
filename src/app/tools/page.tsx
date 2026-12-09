import type { Metadata } from 'next'
import Link from 'next/link'
import { InviteCta, PageIntro, SiteLayout } from '@/components/site/site-layout'
import { TOOLS } from '@/lib/tools'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Free food formulation and labeling calculators | Benchtop',
  description: 'Free calculators for food developers: FDA Nutrition Facts rounding, protein %DV with PDCAAS, vitamin IU conversions and batch scaling. No sign-up.',
  path: '/tools',
})

export default function ToolsPage() {
  return (
    <SiteLayout>
      <PageIntro
        eyebrow="Free tools"
        title="Quick answers for the bench."
        lead={<>Free calculators built on the same code as Benchtop. No sign-up, and they run in your browser. For the reasoning behind them, read the <Link href="/guides" className="text-blue-700 hover:underline">guides</Link>.</>}
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <ul className="grid gap-4 sm:grid-cols-2">
          {TOOLS.map(t => (
            <li key={t.slug}>
              <Link href={`/tools/${t.slug}`} className="block h-full rounded-lg border border-gray-200 bg-white p-5 hover:border-gray-400 transition-colors">
                <h2 className="text-lg font-semibold text-gray-900">{t.name}</h2>
                <p className="mt-1.5 text-[15px] text-gray-600">{t.blurb}</p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <InviteCta />
    </SiteLayout>
  )
}
