import { z } from 'zod'
import type { Block, Cell, Column, DocFormat, Report, Section, SectionSheet, Sheet, Workbook } from '@/lib/export/model'

// Documents Sous Chef makes on request (reports, summaries, spec sheets, comparison tables): the
// create_document tool's input, the document as it is stored, and how it becomes a Word or PDF report
// or an Excel workbook. Pure (no DB access) so it is unit-testable and the chat card can use the types.
//
// A document is written once, format-neutral: the person downloads it in the format they asked for,
// and can download the same document in the other two. Sous Chef writes the prose and tables itself,
// and puts in "data blocks" for a formulation or a conversation, which the server fills from the live
// records when the document is made (lib/sous-chef-documents-server.ts), so the figures are exact.

export const DOCUMENT_FORMATS = ['pdf', 'docx', 'xlsx'] as const satisfies readonly DocFormat[]
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number]

export const DOCUMENT_FORMAT_LABEL: Record<DocumentFormat, string> = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel' }

export const FORMULATION_PARTS = ['summary', 'ingredients', 'process', 'nutrition', 'targets'] as const
export type FormulationPart = (typeof FORMULATION_PARTS)[number]

const MAX_BLOCKS = 400
const MAX_ROWS = 2000
const MAX_COLUMNS = 30

const text = (max: number) => z.string().max(max)
const cell = z.union([z.string().max(5000), z.number(), z.null()])
const column = z.object({
  label: z.string().min(1).max(200),
  numeric: z.boolean().optional().describe('Right-align (numbers)'),
  width: z.number().positive().max(10).optional().describe('Relative width in Word and PDF (default 1)'),
})

// A plain union (anyOf in the tool schema), which both Claude and OpenAI tool schemas take
const contentBlock = z.union([
  z.object({ type: z.literal('heading'), level: z.number().int().min(1).max(3), text: text(300) }),
  z.object({ type: z.literal('paragraph'), text: text(20000), muted: z.boolean().optional().describe('Gray, for captions and side notes') }),
  z.object({ type: z.literal('list'), items: z.array(text(5000)).min(1).max(200), numbered: z.boolean().optional() }),
  z.object({
    type: z.literal('fields'),
    fields: z.array(z.object({ label: text(200), value: text(5000) })).min(1).max(100),
  }).describe('Label/value pairs, e.g. Prepared for / Date / Batch size'),
  z.object({
    type: z.literal('table'),
    title: text(300).optional(),
    columns: z.array(column).min(1).max(MAX_COLUMNS),
    rows: z.array(z.array(cell).max(MAX_COLUMNS)).max(MAX_ROWS).describe('One array of cells per row, in column order; numbers as numbers'),
  }),
  z.object({
    type: z.literal('formulation'),
    formulationId: z.string().describe('An iteration id from get_formulation or get_project'),
    parts: z.array(z.enum(FORMULATION_PARTS)).min(1).optional()
      .describe('Which sections to include, in this order; default all. summary: status, sizes, yield, notes. ingredients: grams and % of batch. process: steps, parameters, losses. nutrition: per 100 g, per serving, % DV. targets: nutrition targets'),
    includeCosts: z.boolean().optional().describe('Add cost per kg and line cost to the ingredients and batch cost to the summary. Leave off for documents going outside the team unless asked'),
    heading: z.boolean().optional().describe('Start with the iteration’s name as a heading (default true)'),
  }).describe('A formulation iteration’s live data, filled in by Benchtop: use this rather than retyping its numbers'),
  z.object({
    type: z.literal('conversation'),
    conversationId: z.string().optional().describe('An id from list_past_conversations; leave out for this conversation'),
  }).describe('The full transcript of a Sous Chef conversation'),
  z.object({ type: z.literal('sheet'), name: text(100) })
    .describe('Starts a new worksheet in Excel (its name); in Word and PDF it becomes a top-level heading'),
  z.object({ type: z.literal('page_break') }).describe('Word and PDF only'),
])

export type ContentBlock = z.infer<typeof contentBlock>

export const createDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200).describe('The document title; also its file name'),
  subtitle: z.string().max(500).optional().describe('A line under the title, e.g. "Prepared for Acme Foods · December 8, 2026"'),
  format: z.enum(DOCUMENT_FORMATS).describe('What the person asked for: pdf, docx (Word) or xlsx (Excel). PDF when they didn’t say'),
  client: z.string().trim().max(200).optional().describe('Name of the client the document is for or about (as on their projects); their logo goes top left of the header. Leave out to use the client of the formulations’ project'),
  content: z.array(contentBlock).min(1).max(MAX_BLOCKS),
})

export type CreateDocumentInput = z.infer<typeof createDocumentSchema>

// ── The stored document ──────────────────────────────────────────────────────

export type DocCell = string | number | null
export type DocTable = { t: 'table'; title?: string; columns: Column[]; rows: DocCell[][]; emptyText?: string }
/** A report block, with typed table cells (numbers stay numbers in Excel) and a sheet break */
export type DocBlock = Exclude<Block, { t: 'table' }> | DocTable | { t: 'sheet'; name: string }

/** As saved in sous_chef_documents.spec: data blocks already filled in */
export type StoredDocument = {
  title: string
  subtitle?: string
  /** The client it's for (their logo goes top left of the header) */
  clientId?: string | null
  /** Older documents only: every document now carries the letterhead */
  letterhead?: boolean
  blocks: DocBlock[]
}

/** A document as the chat card shows it */
export type DocumentView = {
  id: string
  title: string
  format: DocumentFormat
  createdAt: string
  /** e.g. "3 tables · 2 sheets" */
  summary: string
}

/** Markdown emphasis and code marks a model may slip into plain text */
export const plainText = (s: string) =>
  s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/`([^`\n]+)`/g, '$1')

/** A block Sous Chef wrote itself as stored blocks (data blocks are filled in by the server) */
export function writtenBlocks(b: Exclude<ContentBlock, { type: 'formulation' | 'conversation' }>): DocBlock[] {
  switch (b.type) {
    case 'heading': return [{ t: (['h1', 'h2', 'h3'] as const)[b.level - 1], text: plainText(b.text) }]
    case 'paragraph': return [{ t: 'p', text: plainText(b.text), ...(b.muted && { muted: true }) }]
    case 'list': return [{ t: 'bullets', items: b.items.map(plainText), ...(b.numbered && { numbered: true }) }]
    case 'fields': return [{ t: 'fields', fields: b.fields.map(f => [plainText(f.label), plainText(f.value)]) }]
    case 'table': {
      const width = b.columns.length
      return [{
        t: 'table',
        ...(b.title && { title: plainText(b.title) }),
        columns: b.columns.map(c => ({ label: plainText(c.label), ...(c.numeric != null && { numeric: c.numeric }), ...(c.width != null && { width: c.width }) })),
        // Every row as wide as the header: short rows padded, extra cells dropped
        rows: b.rows.map(r => Array.from({ length: width }, (_, i) => {
          const v = r[i]
          return typeof v === 'string' ? plainText(v) : v ?? null
        })),
      }]
    }
    case 'sheet': return [{ t: 'sheet', name: b.name.trim() || 'Sheet' }]
    case 'page_break': return [{ t: 'pagebreak' }]
  }
}

/** "3 tables · 2 sheets", for the card */
export function documentSummary(doc: StoredDocument): string {
  const count = (t: DocBlock['t']) => doc.blocks.filter(b => b.t === t).length
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
  const parts = [
    count('sheet') > 1 ? plural(count('sheet'), 'sheet') : null,
    count('h1') + count('h2') > 0 ? plural(count('h1') + count('h2'), 'section') : null,
    count('table') > 0 ? plural(count('table'), 'table') : null,
  ].filter(Boolean)
  return parts.join(' · ') || 'Text'
}

// ── Rendering models ─────────────────────────────────────────────────────────

/** A number as text for Word and PDF: grouped thousands, at most 4 decimals */
export function cellText(v: DocCell): string {
  if (v == null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : ''
  return v
}

/** A column flagged numeric, or holding only numbers */
const isNumeric = (t: DocTable, i: number) =>
  t.columns[i].numeric ?? (t.rows.some(r => r[i] != null) && t.rows.every(r => r[i] == null || typeof r[i] === 'number'))

const withAlignment = (t: DocTable): Column[] => t.columns.map((c, i) => ({ ...c, numeric: isNumeric(t, i) }))

/** For Word and PDF */
export function toReport(doc: StoredDocument, path: string): Report {
  const blocks = doc.blocks.flatMap((b): Block[] => {
    if (b.t === 'sheet') return [{ t: 'h1', text: b.name }]
    if (b.t !== 'table') return [b]
    return [
      ...(b.title ? [{ t: 'h3' as const, text: b.title }] : []),
      { t: 'table', columns: withAlignment(b), rows: b.rows.map(r => r.map(cellText)), ...(b.emptyText && { emptyText: b.emptyText }) },
    ]
  })
  return { path, title: doc.title, ...(doc.subtitle && { subtitle: doc.subtitle }), blocks }
}

// Excel's sheet-name rules (see render-xlsx.ts), applied here so names can be made unique
const sheetNameOf = (s: string) => s.replace(/[[\]:*?/\\]/g, '-').trim().slice(0, 31) || 'Sheet'

function uniqueSheetNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map(raw => {
    const base = sheetNameOf(raw)
    let name = base
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - ` (${n})`.length)} (${n})`
    used.add(name.toLowerCase())
    return name
  })
}

/**
 * For Excel. Each sheet block starts a worksheet; blocks before the first go on one named after the
 * document. A worksheet that is just one table (and headings) becomes a plain filterable table;
 * anything else is laid out down the sheet like a page.
 */
export function toWorkbook(doc: StoredDocument, path: string): Workbook {
  const groups: { name: string; blocks: DocBlock[] }[] = []
  for (const b of doc.blocks) {
    if (b.t === 'sheet') groups.push({ name: b.name, blocks: [] })
    else {
      if (!groups.length) groups.push({ name: doc.title, blocks: [] })
      groups[groups.length - 1].blocks.push(b)
    }
  }
  const kept = groups.filter((g, i) => g.blocks.length > 0 || (i === 0 && groups.length === 1))
  if (!kept.length) kept.push({ name: doc.title, blocks: [] })
  const names = uniqueSheetNames(kept.map(g => g.name))

  const sheets = kept.map((g, gi): Sheet | SectionSheet => {
    const tables = g.blocks.filter((b): b is DocTable => b.t === 'table')
    const onlyTable = tables.length === 1 && g.blocks.every(b => b.t === 'table' || b.t === 'h1' || b.t === 'h2' || b.t === 'h3' || b.t === 'pagebreak')
    if (onlyTable && !(gi === 0 && kept.length === 1 && doc.subtitle)) {
      return { name: names[gi], columns: tables[0].columns, rows: tables[0].rows as Cell[][] }
    }
    const sections: Section[] = []
    if (gi === 0) {
      sections.push({ t: 'title', text: doc.title })
      if (doc.subtitle) sections.push({ t: 'text', text: doc.subtitle, muted: true })
    }
    for (let i = 0; i < g.blocks.length; i++) {
      const b = g.blocks[i]
      const next = g.blocks[i + 1]
      switch (b.t) {
        case 'h1': case 'h2': case 'h3':
          // A heading right above an untitled table becomes its title
          if (next?.t === 'table' && !next.title) { sections.push(tableSection(next, b.text)); i++ }
          else sections.push({ t: 'title', text: b.text })
          break
        case 'table': sections.push(tableSection(b, b.title ?? '')); break
        case 'p': sections.push({ t: 'text', text: b.text, ...(b.muted && { muted: true }) }); break
        case 'bullets': b.items.forEach((item, n) => sections.push({ t: 'text', text: `${b.numbered ? `${n + 1}.` : '•'} ${item}` })); break
        case 'fields': sections.push({ t: 'fields', fields: b.fields }); break
        case 'pagebreak': case 'sheet': break
      }
    }
    return { name: names[gi], sections }
  })
  return { path, sheets }
}

const tableSection = (t: DocTable, title: string): Section =>
  ({ t: 'table', title, columns: t.columns, rows: t.rows as Cell[][], ...(t.emptyText && { emptyText: t.emptyText }) })

// ── File names ───────────────────────────────────────────────────────────────

const EXTENSION: Record<DocumentFormat, string> = { pdf: 'pdf', docx: 'docx', xlsx: 'xlsx' }
export const CONTENT_TYPE: Record<DocumentFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

/** "Oat Bar comparison_2026-12-08.pdf": the title made safe for a file name, and the day it was made */
export function documentFileName(title: string, format: DocumentFormat, date: string): string {
  // eslint-disable-next-line no-control-regex
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).replace(/[. ]+$/g, '') || 'Sous Chef document'
  return `${base}_${date}.${EXTENSION[format]}`
}

/** A Content-Disposition header with an ASCII fallback and the full UTF-8 name */
export function contentDisposition(fileName: string): string {
  const ascii = fileName.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '') || 'document'
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
}
