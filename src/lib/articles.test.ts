import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { allArticles, articleOutline, headingId, parseArticle } from './articles'
import { TOOLS } from './tools'
import { HELP_SECTIONS } from './help'

const ok = `---
title: A guide
description: What it covers.
kind: guide
topic: labeling
published: 2026-12-09
---

## First

Body.`

describe('parseArticle', () => {
  it('reads front matter and the body', () => {
    const a = parseArticle('a-guide', ok)
    expect(a).toMatchObject({ title: 'A guide', kind: 'guide', topic: 'labeling', pillar: false, updated: '2026-12-09', path: '/guides/a-guide' })
    expect(a.body.startsWith('## First')).toBe(true)
  })
  it('posts live under /blog', () => {
    expect(parseArticle('news', ok.replace('kind: guide', 'kind: post')).path).toBe('/blog/news')
  })
  it('rejects bad files so the build fails, not the page', () => {
    expect(() => parseArticle('x', 'no front matter')).toThrow(/front matter/)
    expect(() => parseArticle('x', ok.replace('topic: labeling', 'topic: nope'))).toThrow(/topic/)
    expect(() => parseArticle('x', ok.replace('2026-12-09', '12/9/2026'))).toThrow(/dates/)
  })
})

describe('headings', () => {
  it('makes stable anchors', () => {
    expect(headingId('Protein and PDCAAS')).toBe('protein-and-pdcaas')
    expect(headingId('Margin vs. markup')).toBe('margin-vs-markup')
    expect(headingId('What can’t scale')).toBe('what-cant-scale')
  })
})

describe('the published articles', () => {
  const articles = allArticles()
  const pages = new Set([
    '/', '/features', '/pricing', '/faq', '/trust', '/request-invite', '/guides', '/blog', '/blog/rss.xml', '/tools', '/help',
    ...TOOLS.map(t => `/tools/${t.slug}`),
    ...HELP_SECTIONS.map(s => `/help/${s.slug}`),
    ...articles.map(a => a.path),
  ])

  it('exist and have unique slugs', () => {
    expect(articles.length).toBeGreaterThan(0)
    expect(new Set(articles.map(a => a.slug)).size).toBe(articles.length)
  })

  it.each(articles.map(a => [a.slug, a] as const))('%s keeps its description short enough for search results', (_, a) => {
    expect(a.description.length).toBeLessThanOrEqual(170)
  })

  it.each(articles.map(a => [a.slug, a] as const))('%s links only to pages and headings that exist', (_, a) => {
    for (const [, href] of a.body.matchAll(/\]\((\/[^)\s]*)\)/g)) {
      const [p, hash] = href.split('#')
      expect(pages, `${a.slug} → ${href}`).toContain(p)
      if (hash) {
        const target = articles.find(x => x.path === p)
        if (target) expect(articleOutline(target.body).toc.map(t => t.id), `${a.slug} → ${href}`).toContain(hash)
      }
    }
  })

  it('links from the tool pages point at real guide headings', () => {
    const dir = path.join(process.cwd(), 'src', 'app', 'tools')
    const files = fs.readdirSync(dir).map(d => path.join(dir, d, 'page.tsx')).filter(f => fs.existsSync(f))
    for (const f of files) {
      for (const [, p, hash] of fs.readFileSync(f, 'utf8').matchAll(/href="(\/guides\/[^"#]+)(?:#([^"]+))?"/g)) {
        const target = articles.find(x => x.path === p)
        expect(target, `${f} → ${p}`).toBeDefined()
        if (hash) expect(articleOutline(target!.body).toc.map(t => t.id)).toContain(hash)
      }
    }
  })
})

describe('comparison pages', () => {
  it('date every page that makes claims about another product, and cite sources', async () => {
    const { COMPARISONS } = await import('./compare')
    for (const c of COMPARISONS) {
      if (c.sources.length) expect(c.checkedOn, c.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      for (const s of c.sources) expect(s.url).toMatch(/^https:\/\//)
      expect(c.description.length).toBeLessThanOrEqual(170)
    }
  })
})
