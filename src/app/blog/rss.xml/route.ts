import { allArticles } from '@/lib/articles'
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/seo'

// RSS 2.0 feed of every guide and post, built at deploy time
export const dynamic = 'force-static'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const rfc822 = (iso: string) => new Date(`${iso}T12:00:00Z`).toUTCString()

export function GET() {
  const articles = allArticles()
  const items = articles.map(a => `    <item>
      <title>${esc(a.title)}</title>
      <link>${SITE_URL}${a.path}</link>
      <guid isPermaLink="true">${SITE_URL}${a.path}</guid>
      <description>${esc(a.description)}</description>
      <pubDate>${rfc822(a.published)}</pubDate>
    </item>`).join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(`${SITE_NAME} blog`)}</title>
    <link>${SITE_URL}/blog</link>
    <atom:link href="${SITE_URL}/blog/rss.xml" rel="self" type="application/rss+xml" />
    <description>${esc(SITE_DESCRIPTION)}</description>
    <language>en-us</language>
${articles[0] ? `    <lastBuildDate>${rfc822(articles[0].updated)}</lastBuildDate>\n` : ''}${items}
  </channel>
</rss>
`
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } })
}
