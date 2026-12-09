import Link from 'next/link'
import { InviteCta, SiteLayout } from '@/components/site/site-layout'
import { ArticleBody } from '@/components/site/article-body'
import { JsonLd } from '@/components/site/json-ld'
import { ARTICLE_AUTHOR, TOPICS, articleOutline, formatDate, guidesForTopic, readingMinutes, type Article } from '@/lib/articles'
import { articleJsonLd, breadcrumbJsonLd } from '@/lib/seo'

// One guide or blog post: title band, byline, "On this page", the body, then related guides.
export function ArticlePage({ article }: { article: Article }) {
  const { blocks, toc } = articleOutline(article.body)
  const topic = TOPICS[article.topic]
  const section = article.kind === 'guide' ? { name: 'Guides', path: '/guides' } : { name: 'Blog', path: '/blog' }
  const related = guidesForTopic(article.topic).filter(a => a.slug !== article.slug).slice(0, 4)

  return (
    <SiteLayout>
      <JsonLd data={[
        articleJsonLd(article),
        breadcrumbJsonLd([section, { name: article.title, path: article.path }]),
      ]} />
      <article>
        <header className="border-b border-gray-200">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-12 pb-8 sm:pt-16">
            <nav aria-label="Breadcrumb" className="font-mono text-xs uppercase tracking-wider text-lcd-600">
              <Link href={section.path} className="hover:underline">{section.name}</Link>
              <span className="mx-2 text-gray-400">/</span>
              <Link href={`/guides#${article.topic}`} className="hover:underline">{topic.title}</Link>
            </nav>
            <h1 className="mt-3 text-4xl sm:text-5xl font-semibold tracking-tight text-gray-900">{article.title}</h1>
            <p className="mt-4 text-lg text-gray-600">{article.description}</p>
            <p className="mt-5 text-sm text-gray-500">
              By {ARTICLE_AUTHOR} · {article.updated !== article.published ? 'Updated ' : ''}
              <time dateTime={article.updated}>{formatDate(article.updated)}</time> · {readingMinutes(article.body)} min read
            </p>
          </div>
        </header>

        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
          {toc.length >= 3 && (
            <nav aria-label="On this page" className="mb-10 rounded-lg border border-gray-200 bg-white p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">On this page</h2>
              <ol className="space-y-1.5 text-[15px]">
                {toc.map(t => <li key={t.id}><a href={`#${t.id}`} className="text-blue-700 hover:underline">{t.text}</a></li>)}
              </ol>
            </nav>
          )}
          <ArticleBody blocks={blocks} />
          <p className="mt-12 text-sm text-gray-500 border-t border-gray-200 pt-6">
            This guide is general information, not legal or regulatory advice. Check the current regulations, or ask a
            regulatory specialist, before you finalize a label.
          </p>
        </div>
      </article>

      {related.length > 0 && (
        <section className="max-w-3xl mx-auto px-4 sm:px-6 pb-4">
          <h2 className="text-xl font-semibold tracking-tight text-gray-900">More on {topic.title.toLowerCase()}</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {related.map(a => (
              <li key={a.slug}>
                <Link href={a.path} className="block h-full rounded-lg border border-gray-200 bg-white p-4 hover:border-gray-400 transition-colors">
                  <div className="font-semibold text-gray-900">{a.title}</div>
                  <p className="mt-1 text-sm text-gray-600">{a.description}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <InviteCta title="Do this math without the spreadsheet" text="Benchtop builds the formula, the Nutrition Facts panel, the ingredient statement and the cost per serving in one place. It is invitation only during the beta." />
    </SiteLayout>
  )
}

export function ArticleCard({ article }: { article: Article }) {
  return (
    <Link href={article.path} className="block h-full rounded-lg border border-gray-200 bg-white p-5 hover:border-gray-400 transition-colors">
      <div className="font-mono text-[11px] uppercase tracking-wider text-lcd-600">{TOPICS[article.topic].title}</div>
      <h3 className="mt-2 text-lg font-semibold text-gray-900">{article.title}</h3>
      <p className="mt-1.5 text-[15px] text-gray-600">{article.description}</p>
      <p className="mt-3 text-xs text-gray-400">{formatDate(article.updated)} · {readingMinutes(article.body)} min read</p>
    </Link>
  )
}
