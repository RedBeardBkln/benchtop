import type { Metadata } from 'next'
import { InviteCta, PageIntro, SiteLayout } from '@/components/site/site-layout'
import { ArticleCard } from '@/components/site/article-page'
import { allArticles } from '@/lib/articles'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Benchtop blog: food formulation and labeling',
  description: 'New guides, regulatory notes and product updates from Benchtop, the food formulation software for food, beverage and supplement developers.',
  path: '/blog',
})

// Everything new, guides and posts together, newest first
export default function BlogPage() {
  return (
    <SiteLayout>
      <PageIntro
        eyebrow="Blog"
        title="Notes from the bench."
        lead={<>New guides, regulatory notes and product updates. Subscribe with the <a href="/blog/rss.xml" className="text-blue-700 hover:underline">RSS feed</a>.</>}
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {allArticles().map(a => <li key={a.path}><ArticleCard article={a} /></li>)}
        </ul>
      </div>
      <InviteCta />
    </SiteLayout>
  )
}
