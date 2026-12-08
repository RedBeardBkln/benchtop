import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { clients, projects, sousChefConversations, sousChefDocuments, sousChefMessages } from '@/lib/db/schema'
import { describeStepLoss } from '@/lib/process-loss'
import { stageIndex } from '@/lib/staged-additions'
import { basisLabel, makeClock, markdownBlocks, paramsText, targetText, type Clock } from '@/lib/export/build'
import { renderDocx } from '@/lib/export/render-docx'
import { renderPdf } from '@/lib/export/render-pdf'
import { renderWorkbook } from '@/lib/export/render-xlsx'
import type { DocBranding } from '@/lib/export/branding'
import type { TenantScope } from '@/lib/tenancy'
import type { ProjectTarget } from '@/lib/types'
import { loadFormulationDetail, type FormulationDetail } from '@/lib/sous-chef-formulation'
import {
  documentSummary, toReport, toWorkbook, writtenBlocks,
  type CreateDocumentInput, type DocBlock, type DocCell, type DocumentFormat, type DocumentView, type FormulationPart,
  FORMULATION_PARTS, type StoredDocument,
} from '@/lib/sous-chef-documents'

// Documents Sous Chef makes (see lib/sous-chef-documents.ts): the create_document tool fills in the
// formulation and conversation blocks from the live records and stores the result; the download route
// (app/api/sous-chef/documents/[id]) draws it in whichever format is asked for.

type Scope = TenantScope & { user: { id: string } }
type DocumentRow = typeof sousChefDocuments.$inferSelect

/** A stored document's content can't grow past this (a long transcript, or a huge table) */
const MAX_SPEC_CHARS = 3_000_000

const n4 = (v: number) => Number(v.toPrecision(4))
const r2 = (v: number) => Math.round(v * 100) / 100
const num = (v: string | number | null | undefined) => (v == null || v === '' ? null : Number(v))
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A formulation iteration as document blocks, from its live data */
export function formulationBlocks(d: FormulationDetail, opts: { parts?: FormulationPart[]; includeCosts?: boolean; heading?: boolean }): DocBlock[] {
  const { f, calc, lines, steps, costs } = d
  const parts = opts.parts?.length ? [...new Set(opts.parts)] : [...FORMULATION_PARTS]
  const costOf = (ingredientId: string, grams: number) => {
    const perKg = costs[ingredientId]?.cost?.perKg
    return perKg == null ? null : (grams / 1000) * perKg
  }
  const priced = lines.filter(l => costs[l.ingredientId]?.cost?.perKg != null)
  const batchCost = priced.length ? priced.reduce((s, l) => s + costOf(l.ingredientId, Number(l.weightG))!, 0) : null
  const y = calc.processYield

  const blocks: DocBlock[] = []
  if (opts.heading !== false) blocks.push({ t: 'h1', text: `${f.name} v${f.version}` })

  for (const part of parts) {
    switch (part) {
      case 'summary': {
        const fields: Array<[string, string]> = [
          ['Project', d.project?.name ?? ''],
          ['Client', d.project?.client ?? ''],
          ['Status', capitalize(f.status)],
          ['Serving size', d.servingSizeG ? `${r2(d.servingSizeG)} g` : ''],
          ['Batch size', num(f.batchSizeG) ? `${r2(num(f.batchSizeG)!)} g` : ''],
          ['Input weight', `${r2(calc.totalWeightG)} g`],
          ['Finished weight', `${r2(y.finishedWeightG)} g (yield ${Math.round(y.yieldPct * 10) / 10}%)`],
          ...(opts.includeCosts && batchCost != null
            ? [['Batch cost', `$${batchCost.toFixed(2)}${priced.length < lines.length ? ` (${lines.length - priced.length} ingredient${lines.length - priced.length === 1 ? '' : 's'} without a cost)` : ''}`] as [string, string]]
            : []),
          ['What changed in this iteration', f.iterationNote ?? ''],
          ['Notes', f.notes ?? ''],
        ]
        blocks.push({ t: 'fields', fields: fields.filter(([, v]) => v) })
        break
      }
      case 'ingredients': {
        const rows: DocCell[][] = lines.map((l, i) => {
          const grams = Number(l.weightG)
          const stage = stageIndex(l.addedAfterStepId, steps)
          return [
            i + 1, l.name + (stage >= 0 ? ` (added after step ${stage + 1})` : ''), r2(grams), Math.round(Number(l.pct) * 1000) / 1000,
            ...(opts.includeCosts ? [costs[l.ingredientId]?.cost?.perKg ?? null, (() => { const c = costOf(l.ingredientId, grams); return c == null ? null : r2(c) })()] : []),
          ]
        })
        if (lines.length) {
          rows.push([null, 'Total', r2(calc.totalWeightG), Math.round(lines.reduce((s, l) => s + Number(l.pct), 0) * 1000) / 1000,
            ...(opts.includeCosts ? [null, batchCost == null ? null : r2(batchCost)] : [])])
        }
        blocks.push({
          t: 'table', title: 'Ingredients',
          columns: [
            { label: '#', width: 0.4, numeric: true }, { label: 'Ingredient', width: 4 }, { label: 'Grams', width: 1.2, numeric: true },
            { label: '% of batch', width: 1.2, numeric: true },
            ...(opts.includeCosts ? [{ label: 'Cost / kg ($)', width: 1.1, numeric: true }, { label: 'Cost ($)', width: 1.1, numeric: true }] : []),
          ],
          rows, emptyText: 'No ingredients yet.',
        })
        break
      }
      case 'process':
        blocks.push({
          t: 'table', title: 'Process',
          columns: [{ label: 'Step', width: 0.5, numeric: true }, { label: 'Instruction', width: 4 }, { label: 'Parameters', width: 2 }, { label: 'Loss', width: 1.6 }],
          rows: steps.map(s => [s.stepNo, s.instruction, paramsText(s.params), describeStepLoss(s) ?? '']),
          emptyText: 'No process steps yet.',
        })
        break
      case 'nutrition': {
        const results = calc.results.filter(r => r.perFinished100g !== 0 || (r.perServing ?? 0) !== 0)
        blocks.push({
          t: 'table', title: 'Nutrition (calculated, after process losses)',
          columns: [
            { label: 'Nutrient', width: 3 }, { label: 'Unit', width: 0.8 }, { label: 'Per 100 g', width: 1.4, numeric: true },
            ...(d.servingSizeG ? [{ label: `Per serving (${r2(d.servingSizeG)} g)`, width: 1.6, numeric: true }, { label: '% DV', width: 0.9, numeric: true }] : []),
          ],
          rows: results.map(r => [
            r.name, r.unit, n4(r.perFinished100g),
            ...(d.servingSizeG
              ? [r.perServing == null ? null : n4(r.perServing), r.perServing != null && r.dailyValueAmount ? Math.round((r.perServing / r.dailyValueAmount) * 100) : null]
              : []),
          ]),
          emptyText: 'No nutrient data: add ingredients with nutrient values.',
        })
        break
      }
      case 'targets': {
        const targets = [
          ...d.targets.map(t => [t.nutrient ?? t.label ?? '', targetText(t), basisLabel(t.basis)]),
          ...(Array.isArray(d.project?.targets) ? (d.project!.targets as Partial<ProjectTarget>[])
            .map(t => [`${t.label || t.nutrient || ''} (project)`, targetText(t), `${basisLabel(t.basis)}${t.dryBasis ? ', dry basis' : ''}`]) : []),
        ]
        blocks.push({
          t: 'table', title: 'Targets',
          columns: [{ label: 'Target', width: 3 }, { label: 'Requirement', width: 2 }, { label: 'Basis', width: 1.5 }],
          rows: targets, emptyText: 'No nutrition targets set.',
        })
        break
      }
    }
  }
  return blocks
}

/** One of the caller's own conversations as a transcript, or null if it isn't theirs */
async function conversationBlocks(scope: Scope, conversationId: string, clock: Clock): Promise<DocBlock[] | null> {
  const [conv] = await db.select({ id: sousChefConversations.id, title: sousChefConversations.title, createdAt: sousChefConversations.createdAt })
    .from(sousChefConversations)
    .where(and(eq(sousChefConversations.id, conversationId), eq(sousChefConversations.accountId, scope.account.id), eq(sousChefConversations.userId, scope.user.id)))
    .limit(1)
  if (!conv) return null
  const messages = await db.select({ role: sousChefMessages.role, content: sousChefMessages.content, createdAt: sousChefMessages.createdAt })
    .from(sousChefMessages).where(eq(sousChefMessages.conversationId, conv.id)).orderBy(asc(sousChefMessages.createdAt))
  const blocks: DocBlock[] = [{ t: 'h1', text: conv.title }, { t: 'p', muted: true, text: `Sous Chef conversation started ${clock.dateTime(conv.createdAt)}` }]
  for (const m of messages) {
    blocks.push({ t: 'h3', text: `${m.role === 'user' ? 'You' : 'Sous Chef'} · ${clock.dateTime(m.createdAt)}` })
    blocks.push(...(m.role === 'assistant' ? markdownBlocks(m.content) : [{ t: 'p' as const, text: m.content }]))
  }
  return blocks
}

const toView = (row: Pick<DocumentRow, 'id' | 'title' | 'format' | 'createdAt' | 'spec'>): DocumentView => ({
  id: row.id,
  title: row.title,
  format: row.format as DocumentFormat,
  createdAt: row.createdAt.toISOString(),
  summary: documentSummary(row.spec as StoredDocument),
})

/** The client of the project a conversation is about, if it's about one */
async function conversationClient(conversationId: string): Promise<string | null> {
  const [row] = await db.select({ clientId: projects.clientId }).from(sousChefConversations)
    .innerJoin(projects, eq(projects.id, sousChefConversations.projectId))
    .where(eq(sousChefConversations.id, conversationId)).limit(1)
  return row?.clientId ?? null
}

/** Fills in the data blocks and stores the document; errors are worded for Sous Chef */
export async function createDocument(scope: Scope, conversationId: string, input: CreateDocumentInput, timeZone?: string | null):
  Promise<{ ok: true; view: DocumentView } | { ok: false; error: string }> {
  const clock = makeClock(timeZone ?? undefined)
  // The client named, else the one client of the formulations' projects; their logo heads the document
  let clientId: string | null = null
  if (input.client?.trim()) {
    const [hit] = await db.select({ id: clients.id }).from(clients)
      .where(and(eq(clients.accountId, scope.account.id), sql`lower(${clients.name}) = lower(${input.client.trim()})`)).limit(1)
    if (!hit) return { ok: false, error: `No client named "${input.client.trim()}"; use the client name shown on the project, or leave client out` }
    clientId = hit.id
  }
  const projectClients = new Set<string>()
  const blocks: DocBlock[] = []
  for (const b of input.content) {
    if (b.type === 'formulation') {
      const d = await loadFormulationDetail(scope, b.formulationId)
      if (!d) return { ok: false, error: `No formulation with id ${b.formulationId}; use an id from get_formulation or get_project` }
      if (d.project?.clientId) projectClients.add(d.project.clientId)
      blocks.push(...formulationBlocks(d, { parts: b.parts, includeCosts: b.includeCosts, heading: b.heading }))
    } else if (b.type === 'conversation') {
      const out = await conversationBlocks(scope, b.conversationId ?? conversationId, clock)
      if (!out) return { ok: false, error: `No conversation with id ${b.conversationId}; use an id from list_past_conversations` }
      blocks.push(...out)
    } else {
      blocks.push(...writtenBlocks(b))
    }
  }
  const spec: StoredDocument = {
    title: input.title.trim(),
    ...(input.subtitle?.trim() && { subtitle: input.subtitle.trim() }),
    clientId: clientId ?? (projectClients.size === 1 ? [...projectClients][0] : projectClients.size ? null : await conversationClient(conversationId)),
    blocks,
  }
  if (JSON.stringify(spec).length > MAX_SPEC_CHARS) return { ok: false, error: 'The document is too large; split it into smaller documents or leave out long transcripts' }

  const [row] = await db.insert(sousChefDocuments).values({
    accountId: scope.account.id, userId: scope.user.id, conversationId, title: spec.title, format: input.format, spec,
  }).returning()
  return { ok: true, view: toView(row) }
}

/** A conversation's documents (or just these ids), oldest first, with the reply each sits under */
export async function loadDocumentViews(conversationId: string, ids?: string[]) {
  const rows = await db.select().from(sousChefDocuments)
    .where(and(eq(sousChefDocuments.conversationId, conversationId), ids ? inArray(sousChefDocuments.id, ids) : undefined))
    .orderBy(asc(sousChefDocuments.createdAt))
  return rows.map(r => ({ messageId: r.messageId, view: toView(r) }))
}

/** Ties the documents made in a turn to its saved reply */
export async function attachDocumentsToMessage(ids: string[], messageId: string) {
  if (!ids.length) return
  await db.update(sousChefDocuments).set({ messageId })
    .where(and(inArray(sousChefDocuments.id, ids), isNull(sousChefDocuments.messageId)))
}

/** The caller's own document (documents are as private as the conversation they were made in) */
export async function loadOwnDocument(scope: Scope, id: string): Promise<DocumentRow | null> {
  const [row] = await db.select().from(sousChefDocuments)
    .where(and(eq(sousChefDocuments.id, id), eq(sousChefDocuments.accountId, scope.account.id), eq(sousChefDocuments.userId, scope.user.id)))
    .limit(1)
  return row ?? null
}

/** The client a document is for, with their logo, for its letterhead */
export async function loadDocumentClient(accountId: string, clientId: string | null | undefined) {
  if (!clientId) return null
  const [row] = await db.select({ name: clients.name, logoPath: clients.logoPath }).from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.accountId, accountId))).limit(1)
  return row ?? null
}

/** The document drawn as a file */
export async function renderDocument(doc: StoredDocument, format: DocumentFormat, branding?: DocBranding): Promise<Buffer> {
  if (format === 'xlsx') return renderWorkbook(toWorkbook(doc, doc.title), branding)
  const report = toReport(doc, doc.title)
  return format === 'docx' ? renderDocx(report, branding) : renderPdf(report, branding)
}
