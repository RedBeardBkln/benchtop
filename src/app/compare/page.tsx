import type { Metadata } from 'next'
import Link from 'next/link'
import { SignupCta, PageIntro, SiteLayout } from '@/components/site/site-layout'
import { COMPARISONS } from '@/lib/compare'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Compare Benchtop with ReciPal, ESHA Genesis and spreadsheets | Benchtop',
  description: 'Fair, side-by-side comparisons of Benchtop with other ways to formulate and label food: ReciPal, ESHA Genesis (Trustwell) and spreadsheets.',
  path: '/compare',
})

export default function CompareIndex() {
  return (
    <SiteLayout>
      <PageIntro
        eyebrow="Compare"
        title="The right tool for the job."
        lead="Honest comparisons, including where another tool is the better fit."
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <ul className="grid gap-4 sm:grid-cols-3">
          {COMPARISONS.map(c => (
            <li key={c.slug}>
              <Link href={`/compare/${c.slug}`} className="block h-full rounded-lg border border-gray-200 bg-white p-5 hover:border-gray-400 transition-colors">
                <h2 className="text-lg font-semibold text-gray-900">Benchtop vs {c.them}</h2>
                <p className="mt-1.5 text-[15px] text-gray-600">{c.description}</p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <SignupCta />
    </SiteLayout>
  )
}
