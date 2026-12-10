import type { Metadata } from 'next'
import Link from 'next/link'
import { SignupCta, PageIntro, SiteLayout } from '@/components/site/site-layout'
import { ArticleCard } from '@/components/site/article-page'
import { TOPICS, guidesForTopic, type Topic } from '@/lib/articles'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Food formulation and nutrition labeling guides | Benchtop',
  description: 'Practical guides for food, beverage and supplement developers: FDA Nutrition Facts rules, formulation math, recipe costing and running a formulation business.',
  path: '/guides',
})

export default function GuidesPage() {
  const topics = (Object.keys(TOPICS) as Topic[]).map(t => ({ id: t, ...TOPICS[t], guides: guidesForTopic(t) }))
    .filter(t => t.guides.length > 0)

  return (
    <SiteLayout>
      <PageIntro
        eyebrow="Guides"
        title="The formulation math, written down."
        lead={<>Plain-language guides to the numbers behind a food product: labels, formulas, costs and clients. Want to try the math? Use the <Link href="/tools" className="text-blue-700 hover:underline">free calculators</Link>.</>}
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-14">
        {topics.map(t => (
          <section key={t.id} id={t.id} className="scroll-mt-20">
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900">{t.title}</h2>
            <p className="mt-1 text-gray-600">{t.blurb}</p>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {t.guides.map(a => <li key={a.slug}><ArticleCard article={a} /></li>)}
            </ul>
          </section>
        ))}
      </div>
      <SignupCta />
    </SiteLayout>
  )
}
