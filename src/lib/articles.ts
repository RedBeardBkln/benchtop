import fs from 'node:fs'
import path from 'node:path'
import { parseMarkdown, type Inline, type MdBlock } from '@/lib/chat-markdown'

// Guides and blog posts: Markdown files in content/articles, one per article, named <slug>.md.
// Each starts with a small front matter block:
//
//   ---
//   title: How to read FDA rounding rules
//   description: One or two sentences for search results (under 160 characters).
//   kind: guide            (guide = evergreen, at /guides/<slug>; post = dated news, at /blog/<slug>)
//   topic: labeling        (one of TOPICS below)
//   pillar: true           (optional: the main guide for its topic, listed first)
//   published: 2026-12-09
//   updated: 2026-12-09    (optional; defaults to published)
//   ---
//
// The body is the same Markdown Sous Chef replies use (lib/chat-markdown): no raw HTML, ever.
// Pages that read these are static, so the files are read once at build time.

export const TOPICS = {
  labeling: { title: 'Nutrition labeling', blurb: 'Nutrition Facts panels, rounding, %DV, serving sizes and ingredient statements.' },
  'formulation-math': { title: 'Formulation math', blurb: 'Percentages and weights, batch scaling, yields, process losses and unit conversions.' },
  costing: { title: 'Costing', blurb: 'Cost per batch, serving and package, and pricing a product.' },
  business: { title: 'The business of formulating', blurb: 'Pricing consulting work, client handoff, spec sheets and co-packers.' },
} as const

export type Topic = keyof typeof TOPICS
export type ArticleKind = 'guide' | 'post'

export type Article = {
  slug: string
  title: string
  description: string
  kind: ArticleKind
  topic: Topic
  pillar: boolean
  /** ISO dates, YYYY-MM-DD */
  published: string
  updated: string
  body: string
  /** Site-relative URL */
  path: string
}

export const ARTICLE_AUTHOR = 'Benchtop team'

const DIR = path.join(process.cwd(), 'content', 'articles')
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Parse one article file. Throws on a malformed file so a bad article fails the build, not the page. */
export function parseArticle(slug: string, raw: string): Article {
  const m = raw.replace(/\r\n?/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) throw new Error(`content/articles/${slug}.md: missing front matter`)
  const meta: Record<string, string> = {}
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w+):\s*(.*?)\s*$/)
    if (kv) meta[kv[1]] = kv[2]
  }
  const need = (k: string) => {
    if (!meta[k]) throw new Error(`content/articles/${slug}.md: missing "${k}"`)
    return meta[k]
  }
  const kind = need('kind')
  if (kind !== 'guide' && kind !== 'post') throw new Error(`content/articles/${slug}.md: kind must be guide or post`)
  const topic = need('topic')
  if (!(topic in TOPICS)) throw new Error(`content/articles/${slug}.md: unknown topic "${topic}"`)
  const published = need('published')
  const updated = meta.updated || published
  if (!DATE.test(published) || !DATE.test(updated)) throw new Error(`content/articles/${slug}.md: dates must be YYYY-MM-DD`)
  return {
    slug,
    title: need('title'),
    description: need('description'),
    kind,
    topic: topic as Topic,
    pillar: meta.pillar === 'true',
    published,
    updated,
    body: m[2].trim(),
    path: `${kind === 'guide' ? '/guides' : '/blog'}/${slug}`,
  }
}

let cache: Article[] | null = null

/** Every article, newest first */
export function allArticles(): Article[] {
  if (cache) return cache
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(f => f.endsWith('.md')) : []
  cache = files
    .map(f => parseArticle(f.replace(/\.md$/, ''), fs.readFileSync(path.join(DIR, f), 'utf8')))
    .sort((a, b) => b.published.localeCompare(a.published) || a.title.localeCompare(b.title))
  return cache
}

export function articlesOfKind(kind: ArticleKind): Article[] {
  return allArticles().filter(a => a.kind === kind)
}

export function findArticle(kind: ArticleKind, slug: string): Article | undefined {
  return articlesOfKind(kind).find(a => a.slug === slug)
}

/** Guides for one topic, its pillar guide first */
export function guidesForTopic(topic: Topic): Article[] {
  return articlesOfKind('guide')
    .filter(a => a.topic === topic)
    .sort((a, b) => Number(b.pillar) - Number(a.pillar) || a.title.localeCompare(b.title))
}

// ─── Headings and table of contents ─────────────────────────────────────────

export function inlineText(items: Inline[]): string {
  return items.map(n => (n.t === 'text' || n.t === 'code' ? n.v : inlineText(n.c))).join('')
}

export function headingId(text: string): string {
  return text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** Parsed body plus the level-2 headings for "On this page" */
export function articleOutline(body: string): { blocks: MdBlock[]; toc: { id: string; text: string }[] } {
  const blocks = parseMarkdown(body)
  const toc = blocks
    .filter((b): b is Extract<MdBlock, { t: 'h' }> => b.t === 'h' && b.level === 2)
    .map(b => ({ id: headingId(inlineText(b.c)), text: inlineText(b.c) }))
  return { blocks, toc }
}

/** Rough reading time at 230 words a minute */
export function readingMinutes(body: string): number {
  return Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 230))
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
}
