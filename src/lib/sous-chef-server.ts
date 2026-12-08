import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { and, desc, eq, ilike, isNull, ne, or, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  formulations, ingredientAllergens, ingredientCerts, ingredientNutrients,
  ingredients, nutrients, projects, sousChefConversations, sousChefMessages, sousChefNotes, subIngredients,
} from '@/lib/db/schema'
import { stageIndex } from '@/lib/staged-additions'
import { describeStepLoss } from '@/lib/process-loss'
import { categoryPath } from '@/lib/ingredient-categories'
import { getIngredientCosts } from '@/lib/costing-server'
import { getOwnedFormulation, getOwnedProject, visibleProjectIds, visibleProjects, type TenantScope } from '@/lib/tenancy'
import {
  linkScope, NOTE_KIND_KEYS, NOTE_MAX_CHARS, NOTES_IN_PROMPT,
  type ConversationLink, type LinkInput, type PromptNote, type SousChefNoteKind,
} from '@/lib/sous-chef'
import { proposalChangesSchema, type ProposalView } from '@/lib/sous-chef-proposals'
import { createProposal } from '@/lib/sous-chef-proposals-server'
import { loadFormulationDetail } from '@/lib/sous-chef-formulation'
import { createDocumentSchema, DOCUMENT_FORMAT_LABEL, type DocumentView } from '@/lib/sous-chef-documents'
import { createDocument } from '@/lib/sous-chef-documents-server'

export type SousChefScope = TenantScope & { user: { id: string } }

// ── Lab notebook ──────────────────────────────────────────────────────────────

export type NoteRow = PromptNote & {
  projectId: string | null
  formulationId: string | null
  conversationId: string | null
  createdBy: string
  retiredAt: Date | null
}

/** The account's notes the caller may see (a note on a project they can't see is hidden), newest first. */
export async function loadNotes(scope: TenantScope, opts: { includeRetired?: boolean; limit?: number } = {}): Promise<NoteRow[]> {
  const rows = await db
    .select({
      id: sousChefNotes.id,
      kind: sousChefNotes.kind,
      content: sousChefNotes.content,
      projectId: sousChefNotes.projectId,
      formulationId: sousChefNotes.formulationId,
      conversationId: sousChefNotes.conversationId,
      createdBy: sousChefNotes.createdBy,
      retiredAt: sousChefNotes.retiredAt,
      createdAt: sousChefNotes.createdAt,
      projectName: projects.name,
      formulationName: formulations.name,
      formulationVersion: formulations.version,
    })
    .from(sousChefNotes)
    .leftJoin(projects, eq(sousChefNotes.projectId, projects.id))
    .leftJoin(formulations, eq(sousChefNotes.formulationId, formulations.id))
    .where(and(
      eq(sousChefNotes.accountId, scope.account.id),
      opts.includeRetired ? undefined : isNull(sousChefNotes.retiredAt),
    ))
    .orderBy(desc(sousChefNotes.createdAt))
    .limit(opts.limit ?? 1000)
  const visible = await visibleProjectIds(scope)
  return rows
    .filter(r => !visible || !r.projectId || visible.has(r.projectId))
    .map(({ formulationVersion, ...r }) => ({
      ...r,
      kind: r.kind as SousChefNoteKind,
      formulationName: r.formulationName ? `${r.formulationName} v${formulationVersion}` : null,
    }))
}

export const loadPromptNotes = (scope: TenantScope) => loadNotes(scope, { limit: NOTES_IN_PROMPT })

/**
 * Checks a note's project/formulation belong to the caller and fills the project from the formulation.
 * Returns null when either can't be seen.
 */
export async function resolveNoteLinks(scope: TenantScope, links: { projectId?: string | null; formulationId?: string | null }) {
  let projectId = links.projectId ?? null
  const formulationId = links.formulationId ?? null
  if (formulationId) {
    const f = await getOwnedFormulation(scope, formulationId)
    if (!f) return null
    projectId = f.projectId
  } else if (projectId && !(await getOwnedProject(scope, projectId))) {
    return null
  }
  return { projectId, formulationId }
}

// ── Conversation links ────────────────────────────────────────────────────────

type LinkIds = { projectId: string | null; formulationFamilyId: string | null; formulationId: string | null }

/**
 * The ids a conversation stores for a link (none for null). Returns null when the linked item doesn't
 * exist or the caller can't see it.
 */
export async function resolveConversationLink(scope: TenantScope, link: LinkInput | null | undefined): Promise<LinkIds | null> {
  if (!link) return { projectId: null, formulationFamilyId: null, formulationId: null }
  if (link.scope === 'project') {
    const p = await getOwnedProject(scope, link.id)
    return p ? { projectId: p.id, formulationFamilyId: null, formulationId: null } : null
  }
  let id = link.id
  if (link.scope === 'formulation') {
    // Any iteration of the family stands for it
    const [any] = await db.select({ id: formulations.id }).from(formulations)
      .where(and(eq(formulations.familyId, link.id), eq(formulations.accountId, scope.account.id))).limit(1)
    if (!any) return null
    id = any.id
  }
  const f = await getOwnedFormulation(scope, id)
  if (!f) return null
  return { projectId: f.projectId, formulationFamilyId: f.familyId, formulationId: link.scope === 'iteration' ? f.id : null }
}

// The newest live iteration of a family: what a whole-formulation link is named after and opens
const latestIteration = (column: 'id' | 'name' | 'version') => sql.raw(
  `(select f.${column} from formulations f where f.family_id = sous_chef_conversations.formulation_family_id
     order by (f.archived_at is null and f.iteration_archived_at is null) desc, f.version desc limit 1)`,
)

/**
 * Your conversations in this account, most recent first, each with what it's linked to. A link to a
 * project you can no longer see is left off.
 */
export async function loadConversations(scope: SousChefScope, opts: { id?: string } = {}) {
  const [rows, visible] = await Promise.all([
    db
      .select({
        id: sousChefConversations.id,
        title: sousChefConversations.title,
        projectId: sousChefConversations.projectId,
        formulationFamilyId: sousChefConversations.formulationFamilyId,
        formulationId: sousChefConversations.formulationId,
        createdAt: sousChefConversations.createdAt,
        updatedAt: sousChefConversations.updatedAt,
        projectName: projects.name,
        iterationName: formulations.name,
        iterationVersion: formulations.version,
        familyIterationId: sql<string | null>`${latestIteration('id')}`,
        familyName: sql<string | null>`${latestIteration('name')}`,
      })
      .from(sousChefConversations)
      .leftJoin(projects, eq(sousChefConversations.projectId, projects.id))
      .leftJoin(formulations, eq(sousChefConversations.formulationId, formulations.id))
      .where(and(
        eq(sousChefConversations.accountId, scope.account.id),
        eq(sousChefConversations.userId, scope.user.id),
        opts.id ? eq(sousChefConversations.id, opts.id) : undefined,
      ))
      .orderBy(desc(sousChefConversations.updatedAt))
      .limit(200),
    visibleProjectIds(scope),
  ])
  return rows.map(({ projectName, iterationName, iterationVersion, familyIterationId, familyName, ...c }) => {
    const scopeOf = linkScope(c)
    const seen = !c.projectId || !visible || visible.has(c.projectId)
    let link: ConversationLink | null = null
    if (!seen) {
      // Linked to a project you can no longer see
    } else if (scopeOf === 'iteration' && iterationName)
      link = { scope: scopeOf, id: c.formulationId!, name: `${iterationName} v${iterationVersion}`, href: `/formulations/${c.formulationId}` }
    else if (scopeOf === 'formulation' && familyName && familyIterationId)
      link = { scope: scopeOf, id: c.formulationFamilyId!, name: familyName, href: `/formulations/${familyIterationId}` }
    else if (scopeOf === 'project' && projectName)
      link = { scope: scopeOf, id: c.projectId!, name: projectName, href: `/projects/${c.projectId}` }
    return { ...c, link }
  })
}

/** What the conversation is about, for the system prompt; null when it isn't linked (or the item is gone or hidden) */
export async function describeLinkForPrompt(scope: TenantScope, c: LinkIds): Promise<string | null> {
  const level = linkScope(c)
  if (!level) return null
  const project = c.projectId ? await getOwnedProject(scope, c.projectId) : null
  if (!project) return null
  const inProject = ` in the project “${project.name}” (id ${project.id})`
  if (level === 'project') return `the project “${project.name}” (id ${project.id})`
  const iterations = await db
    .select({ id: formulations.id, name: formulations.name, version: formulations.version })
    .from(formulations)
    .where(and(
      eq(formulations.familyId, c.formulationFamilyId!),
      eq(formulations.accountId, scope.account.id),
      isNull(formulations.archivedAt),
    ))
    .orderBy(formulations.version)
  if (iterations.length === 0) return null
  const list = iterations.map(f => `v${f.version} (id ${f.id})`).join(', ')
  const name = iterations[iterations.length - 1].name
  if (level === 'iteration') {
    const it = iterations.find(f => f.id === c.formulationId)
    if (it) return `iteration v${it.version} of the formulation “${it.name}” (id ${it.id})${inProject}. Its iterations are ${list}`
  }
  return `the formulation “${name}” as a whole, across its iterations ${list}${inProject}`
}

// ── Tools ─────────────────────────────────────────────────────────────────────

type ToolEnv = {
  scope: SousChefScope
  conversationId: string
  /** Called when a tool records a note, so the chat can show it */
  onNote: (note: { id: string; kind: SousChefNoteKind; content: string }) => void
  /** Called when a tool proposes a formulation change, so the chat can show it for approval */
  onProposal: (proposal: ProposalView) => void
  /** Called when a tool makes a document, so the chat can offer it for download */
  onDocument: (document: DocumentView) => void
  /** The person's time zone, for dates in documents */
  timeZone?: string | null
}

type ToolDef<S extends z.ZodType> = {
  name: string
  description: string
  input: S
  /** Short label shown in the chat while the tool runs */
  label: (input: z.infer<S>) => string
  run: (input: z.infer<S>, env: ToolEnv) => Promise<unknown>
}

const tool = <S extends z.ZodType>(def: ToolDef<S>) => def

const num = (v: string | number | null | undefined) => (v == null ? null : Number(v))
// Enough precision for the model without a wall of digits
const round = (v: number) => Number(v.toPrecision(4))

const uuid = z.string().describe('An id returned by another tool')

const TOOLS = [
  tool({
    name: 'list_projects',
    description: 'List the team’s projects (product ideas): id, name, client, status, objective and how many formulations each has.',
    input: z.object({ includeArchived: z.boolean().optional().describe('Include archived projects (default false)') }),
    label: () => 'Looked through your projects',
    run: async ({ includeArchived }, { scope }) => {
      const rows = await db
        .select({
          id: projects.id, name: projects.name, client: projects.client, status: projects.status,
          objective: projects.objectiveText,
          formulationCount: sql<number>`(select count(distinct ${formulations.familyId})::int from ${formulations} where ${formulations.projectId} = ${projects.id} and ${formulations.archivedAt} is null)`,
        })
        .from(projects)
        .where(and(eq(projects.accountId, scope.account.id), includeArchived ? undefined : eq(projects.status, 'active')))
        .orderBy(desc(projects.updatedAt))
        .limit(200)
      return visibleProjects(scope, rows)
    },
  }),
  tool({
    name: 'get_project',
    description: 'One project in detail: objective, nutrition targets, required certifications, excluded allergens, and its formulations (every iteration, with ids).',
    input: z.object({ projectId: uuid }),
    label: () => 'Read a project',
    run: async ({ projectId }, { scope }) => {
      const p = await getOwnedProject(scope, projectId)
      if (!p) return { error: 'No project with that id' }
      const forms = await db
        .select({
          id: formulations.id, name: formulations.name, version: formulations.version, status: formulations.status,
          iterationNote: formulations.iterationNote, updatedAt: formulations.updatedAt,
        })
        .from(formulations)
        .where(and(eq(formulations.projectId, p.id), isNull(formulations.archivedAt), isNull(formulations.iterationArchivedAt)))
        .orderBy(formulations.name, desc(formulations.version))
      return {
        id: p.id, name: p.name, client: p.client, status: p.status, objective: p.objectiveText,
        targets: p.targets, requiredCerts: p.requiredCerts, excludedAllergens: p.excludedAllergens,
        formulations: forms,
      }
    },
  }),
  tool({
    name: 'get_formulation',
    description: 'One formulation iteration in detail: its other iterations (ids and what changed), each ingredient line (grams, % of batch, cost), process steps with losses, nutrition targets, and the calculated nutrient profile per 100 g finished product and per serving.',
    input: z.object({ formulationId: uuid }),
    label: () => 'Read a formulation',
    run: async ({ formulationId }, { scope }) => {
      const d = await loadFormulationDetail(scope, formulationId)
      if (!d) return { error: 'No formulation with that id' }
      const { f, project, iterations, lines, steps, targets, costs, calc } = d
      const servingSizeG = d.servingSizeG ?? undefined
      return {
        id: f.id, name: f.name, version: f.version, status: f.status, projectId: f.projectId, project: project?.name,
        otherIterations: iterations,
        servingSizeG: servingSizeG ?? null, batchSizeG: num(f.batchSizeG), notes: f.notes, iterationNote: f.iterationNote,
        lines: lines.map(l => ({
          ingredientId: l.ingredientId, ingredient: l.name, onHand: l.onHand,
          grams: round(Number(l.weightG)), pct: round(Number(l.pct)),
          // Added after a process step instead of in the starting blend; stagePct = locked % of the batch leaving it
          ...(() => {
            const i = stageIndex(l.addedAfterStepId, steps)
            return i < 0 ? {} : { addedAfterStep: i + 1, stagePct: num(l.stagePct) }
          })(),
          solverBounds: l.minPct != null || l.maxPct != null ? { minPct: num(l.minPct), maxPct: num(l.maxPct) } : undefined,
          costPerKg: costs[l.ingredientId]?.cost?.perKg ?? null,
        })),
        processSteps: steps.map(s => ({ step: s.stepNo, instruction: s.instruction, params: s.params, loss: describeStepLoss(s) })),
        yieldPct: round(calc.processYield.yieldPct),
        formulationTargets: targets,
        projectTargets: project?.targets ?? [],
        nutrientsPer100gFinished: Object.fromEntries(calc.results.filter(r => r.perFinished100g !== 0)
          .map(r => [r.name, `${round(r.perFinished100g)} ${r.unit}`])),
        nutrientsPerServing: servingSizeG
          ? Object.fromEntries(calc.results.filter(r => r.perServing).map(r => [r.name, `${round(r.perServing!)} ${r.unit}`]))
          : null,
      }
    },
  }),
  tool({
    name: 'search_ingredients',
    description: 'Search the team’s ingredient library by name, label name, brand or category. Returns id, name, category, whether it’s on hand in the lab, brand and supplier.',
    input: z.object({
      query: z.string().describe('Words to match, e.g. "pea protein" or "hydrocolloid"; empty lists everything'),
      onHandOnly: z.boolean().optional().describe('Only ingredients physically in the lab'),
    }),
    label: ({ query }) => (query ? `Searched your ingredient library for “${query}”` : 'Looked through your ingredient library'),
    run: async ({ query, onHandOnly }, { scope }) => {
      const words = query.trim().split(/\s+/).filter(Boolean).slice(0, 6)
      const rows = await db
        .select({
          id: ingredients.id, name: ingredients.name, category: ingredients.category, subcategory: ingredients.subcategory,
          microCategory: ingredients.microCategory, onHand: ingredients.onHand, brand: ingredients.brandName, supplier: ingredients.supplierName,
        })
        .from(ingredients)
        .where(and(
          eq(ingredients.accountId, scope.account.id),
          isNull(ingredients.archivedAt),
          onHandOnly ? eq(ingredients.onHand, true) : undefined,
          ...words.map(w => {
            const like = `%${w.replace(/[%_\\]/g, m => `\\${m}`)}%`
            return or(ilike(ingredients.name, like), ilike(ingredients.labelName, like), ilike(ingredients.brandName, like),
              ilike(ingredients.category, like), ilike(ingredients.subcategory, like), ilike(ingredients.microCategory, like))
          }),
        ))
        .orderBy(desc(ingredients.onHand), ingredients.name)
        .limit(40)
      return rows.map(({ category, subcategory, microCategory, ...r }) => ({ ...r, category: categoryPath({ category, subcategory, microCategory }) || null }))
    },
  }),
  tool({
    name: 'get_ingredient',
    description: 'One library ingredient in detail: nutrients per 100 g, allergens, certifications, sub-ingredients, moisture, density, cost per kg and notes.',
    input: z.object({ ingredientId: uuid }),
    label: () => 'Read an ingredient',
    run: async ({ ingredientId }, { scope }) => {
      const [i] = await db.select().from(ingredients)
        .where(and(eq(ingredients.id, ingredientId), eq(ingredients.accountId, scope.account.id))).limit(1)
      if (!i) return { error: 'No ingredient with that id' }
      const [nuts, allergens, certs, subs, costs] = await Promise.all([
        db.select({ name: nutrients.name, unit: nutrients.unit, amount: ingredientNutrients.amountPer100g })
          .from(ingredientNutrients).innerJoin(nutrients, eq(ingredientNutrients.nutrientId, nutrients.id))
          .where(eq(ingredientNutrients.ingredientId, i.id)).orderBy(nutrients.displayOrder),
        db.select({ a: ingredientAllergens.allergen }).from(ingredientAllergens).where(eq(ingredientAllergens.ingredientId, i.id)),
        db.select({ c: ingredientCerts.cert }).from(ingredientCerts).where(eq(ingredientCerts.ingredientId, i.id)),
        db.select({ name: subIngredients.name }).from(subIngredients).where(eq(subIngredients.ingredientId, i.id)).orderBy(subIngredients.position),
        getIngredientCosts(scope.account.id, [i.id]),
      ])
      return {
        id: i.id, name: i.name, labelName: i.labelName, brand: i.brandName, supplier: i.supplierName,
        category: categoryPath(i) || null, onHand: i.onHand, verification: i.verification,
        moisturePct: num(i.moisturePct), densityGPerMl: num(i.densityGPerMl), costPerKg: costs[i.id]?.cost?.perKg ?? null,
        notes: i.notes, allergens: allergens.map(a => a.a), certifications: certs.map(c => c.c), subIngredients: subs.map(s => s.name),
        nutrientsPer100g: Object.fromEntries(nuts.map(n => [n.name, `${round(Number(n.amount))} ${n.unit}`])),
      }
    },
  }),
  tool({
    name: 'search_past_conversations',
    description: 'Search this person’s earlier Sous Chef conversations for a word or phrase, to recall what was discussed before.',
    input: z.object({ query: z.string().min(2) }),
    label: ({ query }) => `Searched earlier conversations for “${query}”`,
    run: async ({ query }, { scope, conversationId }) => {
      const like = `%${query.trim().replace(/[%_\\]/g, m => `\\${m}`)}%`
      const rows = await db
        .select({
          conversationId: sousChefConversations.id,
          conversation: sousChefConversations.title, role: sousChefMessages.role,
          content: sousChefMessages.content, at: sousChefMessages.createdAt,
        })
        .from(sousChefMessages)
        .innerJoin(sousChefConversations, eq(sousChefMessages.conversationId, sousChefConversations.id))
        .where(and(
          eq(sousChefConversations.accountId, scope.account.id),
          eq(sousChefConversations.userId, scope.user.id),
          ne(sousChefConversations.id, conversationId),
          ilike(sousChefMessages.content, like),
        ))
        .orderBy(desc(sousChefMessages.createdAt))
        .limit(15)
      return rows.map(r => {
        const at = r.content.toLowerCase().indexOf(query.trim().toLowerCase())
        const start = Math.max(0, at - 300)
        return { conversationId: r.conversationId, conversation: r.conversation, role: r.role, date: r.at.toISOString().slice(0, 10), excerpt: r.content.slice(start, start + 800) }
      })
    },
  }),
  tool({
    name: 'list_past_conversations',
    description: 'List this person’s other Sous Chef conversations, most recent first: id, title, what each is linked to, and when it started and was last active.',
    input: z.object({
      linkedTo: uuid.optional().describe('Only conversations linked to this project, formulation (family id) or iteration'),
    }),
    label: () => 'Looked through your earlier conversations',
    run: async ({ linkedTo }, { scope, conversationId }) => {
      const rows = await loadConversations(scope)
      return rows
        .filter(c => c.id !== conversationId)
        .filter(c => !linkedTo || [c.projectId, c.formulationFamilyId, c.formulationId].includes(linkedTo))
        .slice(0, 100)
        .map(c => ({
          id: c.id, title: c.title, linkedTo: c.link ? `${c.link.scope}: ${c.link.name}` : null,
          started: c.createdAt.toISOString().slice(0, 10), lastActive: c.updatedAt.toISOString().slice(0, 10),
        }))
    },
  }),
  tool({
    name: 'read_past_conversation',
    description: 'Read one of this person’s earlier Sous Chef conversations in full, to summarize it or build on it. Very long conversations are cut to their most recent messages.',
    input: z.object({ conversationId: uuid.describe('An id from list_past_conversations or search_past_conversations') }),
    label: () => 'Read an earlier conversation',
    run: async ({ conversationId: id }, { scope }) => {
      const [conv] = await loadConversations(scope, { id })
      if (!conv) return { error: 'No conversation with that id' }
      const messages = await db
        .select({ role: sousChefMessages.role, content: sousChefMessages.content, at: sousChefMessages.createdAt })
        .from(sousChefMessages)
        .where(eq(sousChefMessages.conversationId, conv.id))
        .orderBy(desc(sousChefMessages.createdAt))
      // Newest first, up to about 60,000 characters, then back in order
      const kept: typeof messages = []
      let chars = 0
      for (const m of messages) {
        if (chars + m.content.length > 60000 && kept.length) break
        kept.push(m)
        chars += m.content.length
      }
      return {
        id: conv.id, title: conv.title, linkedTo: conv.link ? `${conv.link.scope}: ${conv.link.name}` : null,
        ...(kept.length < messages.length && { note: `Only the last ${kept.length} of ${messages.length} messages` }),
        messages: kept.reverse().map(m => ({ role: m.role, date: m.at.toISOString().slice(0, 16).replace('T', ' '), content: m.content })),
      }
    },
  }),
  tool({
    name: 'create_document',
    description: 'Make a document the person can download: a report, summary, spec sheet, comparison, batch sheet, data table or a conversation write-up, as PDF, Word (docx) or Excel (xlsx). Write it from headings, paragraphs, lists, label/value fields and tables. For a formulation’s data (summary, ingredients, process steps, nutrition, targets) use a formulation block, which Benchtop fills in from the live record, rather than retyping the numbers; use a conversation block for a full transcript. Write plain text, not Markdown. The person can also download it in the other two formats. Returns what was made, or why it couldn’t be.',
    input: createDocumentSchema,
    label: ({ format, title }) => `Made a ${DOCUMENT_FORMAT_LABEL[format]} document: “${title}”`,
    run: async (input, { scope, conversationId, onDocument, timeZone }) => {
      const r = await createDocument(scope, conversationId, input, timeZone)
      if (!r.ok) return { error: r.error }
      onDocument(r.view)
      return {
        documentId: r.view.id,
        status: `Shown to the person as a download card (${DOCUMENT_FORMAT_LABEL[r.view.format]}; they can also get it in the other formats). Don’t paste its contents into the reply.`,
        contents: r.view.summary,
      }
    },
  }),
  tool({
    name: 'record_note',
    description: 'Record a note in the team’s lab notebook. It is applied in every later conversation, across all projects.',
    input: z.object({
      kind: z.enum(NOTE_KIND_KEYS),
      content: z.string().min(1).max(NOTE_MAX_CHARS).describe('The fact and the reason, in one or two sentences'),
      projectId: uuid.optional().describe('The project it came from, if any'),
      formulationId: uuid.optional().describe('The formulation it came from, if any'),
    }),
    label: () => 'Recorded a note in the lab notebook',
    run: async ({ kind, content, projectId, formulationId }, { scope, conversationId, onNote }) => {
      const links = await resolveNoteLinks(scope, { projectId, formulationId })
      if (!links) return { error: 'That project or formulation was not found; record the note without it or use a valid id' }
      const [row] = await db.insert(sousChefNotes).values({
        accountId: scope.account.id, createdBy: scope.user.id, kind, content: content.trim(), conversationId, ...links,
      }).returning({ id: sousChefNotes.id })
      onNote({ id: row.id, kind, content: content.trim() })
      return { recorded: row.id }
    },
  }),
  tool({
    name: 'propose_formulation_change',
    description: 'Propose a change to one of the team’s formulations: change, add or remove ingredient amounts, add, edit or remove process steps, change the serving size, batch size, notes or name, either in the iteration itself or as a new iteration. Nothing changes yet: the user sees exactly what would change and approves or declines it in the chat. Read the formulation with get_formulation first. Returns the preview the user sees, or why the change can’t be made.',
    input: proposalChangesSchema,
    label: ({ createNewIteration }) => (createNewIteration ? 'Proposed a new iteration' : 'Proposed a change to a formulation'),
    run: async (changes, { scope, conversationId, onProposal }) => {
      const r = await createProposal(scope, conversationId, changes)
      if (!r.ok) return { error: r.error }
      onProposal(r.view)
      const p = r.view.preview
      return {
        proposalId: r.view.id,
        status: 'Shown to the user for approval. Nothing has changed yet.',
        lines: p.lines, totalsG: p.totals, steps: p.steps, details: p.details, warnings: p.warnings,
      }
    },
  }),
  tool({
    name: 'retire_note',
    description: 'Retire a lab-notebook note that has been superseded or turned out wrong, so it is no longer applied. It stays in the record.',
    input: z.object({ noteId: uuid.describe('The id in square brackets in the lab notebook') }),
    label: () => 'Retired a note in the lab notebook',
    run: async ({ noteId }, { scope }) => {
      const visible = (await loadNotes(scope)).some(n => n.id === noteId)
      if (!visible) return { error: 'No live note with that id' }
      await db.update(sousChefNotes).set({ retiredAt: new Date(), updatedAt: new Date() })
        .where(and(eq(sousChefNotes.id, noteId), eq(sousChefNotes.accountId, scope.account.id)))
      return { retired: noteId }
    },
  }),
]

const TOOLS_BY_NAME = new Map<string, ToolDef<z.ZodType>>(TOOLS.map(t => [t.name, t as unknown as ToolDef<z.ZodType>]))

export const WEB_SEARCH_TOOL = { type: 'web_search_20260209', name: 'web_search', max_uses: 5 } as const

/** Tool definitions in a fixed order (keeps the prompt cache stable) */
export const SOUS_CHEF_TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  ...TOOLS.map(t => {
    // The API wants a plain object schema, without the $schema dialect marker zod adds
    const { $schema: _dialect, ...schema } = z.toJSONSchema(t.input, { io: 'input' }) as Record<string, unknown>
    return { name: t.name, description: t.description, input_schema: schema as Anthropic.Beta.BetaTool.InputSchema }
  }),
  WEB_SEARCH_TOOL,
]

/** Runs one tool call. Errors come back as an is_error result so the model can recover. */
export async function runSousChefTool(
  block: { id: string; name: string; input: unknown },
  env: ToolEnv,
): Promise<{ result: Anthropic.Beta.BetaToolResultBlockParam; label: string | null }> {
  const def = TOOLS_BY_NAME.get(block.name)
  const fail = (message: string) => ({ result: { type: 'tool_result' as const, tool_use_id: block.id, is_error: true, content: message }, label: null })
  if (!def) return fail(`Unknown tool ${block.name}`)
  const parsed = def.input.safeParse(block.input)
  if (!parsed.success) return fail(`Invalid input: ${parsed.error.message}`)
  try {
    const out = await def.run(parsed.data, env)
    return { result: { type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(out) }, label: def.label(parsed.data) }
  } catch (err) {
    console.error(`[sous-chef] tool ${block.name}`, err)
    return fail('The tool failed; try again or carry on without it')
  }
}

