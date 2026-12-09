import { Fragment } from 'react'
import Link from 'next/link'
import type { Inline, MdBlock } from '@/lib/chat-markdown'
import { headingId, inlineText } from '@/lib/articles'

// Renders a guide or blog post from parsed Markdown (lib/chat-markdown). No HTML is injected.

function Spans({ items }: { items: Inline[] }) {
  return (
    <>
      {items.map((n, i) => {
        switch (n.t) {
          case 'text': return <Fragment key={i}>{n.v}</Fragment>
          case 'strong': return <strong key={i} className="font-semibold text-gray-900"><Spans items={n.c} /></strong>
          case 'em': return <em key={i}><Spans items={n.c} /></em>
          case 'code': return <code key={i} className="px-1 py-0.5 rounded bg-gray-100 text-[0.9em] font-mono">{n.v}</code>
          case 'link':
            return n.href.startsWith('/')
              ? <Link key={i} href={n.href} className="text-blue-700 underline underline-offset-2 hover:text-blue-900"><Spans items={n.c} /></Link>
              : <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline underline-offset-2 hover:text-blue-900 break-words"><Spans items={n.c} /></a>
        }
      })}
    </>
  )
}

export function ArticleBody({ blocks }: { blocks: MdBlock[] }) {
  return (
    <div className="space-y-5 text-[17px] leading-relaxed text-gray-800">
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h':
            if (b.level === 1 || b.level === 2) {
              return (
                <h2 key={i} id={headingId(inlineText(b.c))} className="scroll-mt-20 pt-6 text-2xl font-semibold tracking-tight text-gray-900">
                  <Spans items={b.c} />
                </h2>
              )
            }
            return <h3 key={i} className="pt-2 text-lg font-semibold text-gray-900"><Spans items={b.c} /></h3>
          case 'p': return <p key={i}><Spans items={b.c} /></p>
          case 'ul':
            return <ul key={i} className="list-disc pl-6 space-y-1.5">{b.items.map((it, j) => <li key={j}><Spans items={it} /></li>)}</ul>
          case 'ol':
            return <ol key={i} start={b.start} className="list-decimal pl-6 space-y-1.5">{b.items.map((it, j) => <li key={j}><Spans items={it} /></li>)}</ol>
          case 'quote':
            return (
              <aside key={i} className="rounded-lg border-l-4 border-lcd-500 bg-lcd-50 px-4 py-3 text-[16px] text-gray-800">
                <Spans items={b.c} />
              </aside>
            )
          case 'code':
            return <pre key={i} className="p-4 rounded-lg bg-gray-50 border border-gray-200 text-sm font-mono overflow-x-auto whitespace-pre">{b.v}</pre>
          case 'hr': return <hr key={i} className="border-gray-200" />
          case 'table':
            return (
              <div key={i} className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                <table className="min-w-full text-[15px] border-collapse">
                  <thead>
                    <tr>{b.head.map((c, j) => <th key={j} scope="col" className="text-left font-semibold px-3 py-2 border-b border-gray-200 bg-gray-50"><Spans items={c} /></th>)}</tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j}>{r.map((c, k) => <td key={k} className="px-3 py-2 border-b border-gray-100 align-top"><Spans items={c} /></td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
        }
      })}
    </div>
  )
}
