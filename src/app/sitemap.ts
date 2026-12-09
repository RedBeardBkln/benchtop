import type { MetadataRoute } from 'next'
import { getAppOrigin } from '@/lib/app-url'
import { HELP_SECTIONS } from '@/lib/help'
import { allArticles } from '@/lib/articles'
import { TOOLS } from '@/lib/tools'
import { COMPARISONS } from '@/lib/compare'

const ORIGIN = getAppOrigin('https://benchtop.solutions')

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    '', '/features', '/pricing', '/faq', '/trust', '/request-invite', '/legal/privacy', '/legal/terms',
    '/help', ...HELP_SECTIONS.map(s => `/help/${s.slug}`),
    '/guides', '/blog', '/tools', ...TOOLS.map(t => `/tools/${t.slug}`),
    '/compare', ...COMPARISONS.map(c => `/compare/${c.slug}`),
  ].map(path => ({ url: `${ORIGIN}${path}` }))
  // Articles carry their real last-updated date, so search engines know when to recrawl them
  const articles = allArticles().map(a => ({ url: `${ORIGIN}${a.path}`, lastModified: a.updated }))
  return [...pages, ...articles]
}
