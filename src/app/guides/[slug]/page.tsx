import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArticlePage } from '@/components/site/article-page'
import { articlesOfKind, findArticle } from '@/lib/articles'
import { pageMetadata } from '@/lib/seo'

type Props = { params: Promise<{ slug: string }> }

// Built at deploy time from content/articles; an unknown slug is a 404
export const dynamicParams = false
export function generateStaticParams() {
  return articlesOfKind('guide').map(a => ({ slug: a.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = findArticle('guide', (await params).slug)
  if (!article) return {}
  return pageMetadata({ title: `${article.title} | Benchtop`, description: article.description, path: article.path })
}

export default async function GuidePage({ params }: Props) {
  const article = findArticle('guide', (await params).slug)
  if (!article) notFound()
  return <ArticlePage article={article} />
}
