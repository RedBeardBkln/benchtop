import { z } from 'zod'
import type { ProposalView } from './sous-chef-proposals'
import type { DocumentView } from './sous-chef-documents'

// Sous Chef: Benchtop's AI product-development assistant. Pure pieces (no DB access) so they are
// unit-testable and usable in client code: note kinds, input schemas and the system prompt.
// The tools it calls live in lib/sous-chef-tools.ts and the chat loop in app/api/sous-chef/.

export const SOUS_CHEF_NOTE_KINDS = {
  decision: { label: 'Decision', hint: 'Something the team chose, and why' },
  preference: { label: 'Preference', hint: 'How the team or a client likes things done' },
  learning: { label: 'Learning', hint: 'Something found out at the bench or from a trial' },
  constraint: { label: 'Constraint', hint: 'A rule every formulation must respect' },
} as const

export type SousChefNoteKind = keyof typeof SOUS_CHEF_NOTE_KINDS
export const NOTE_KIND_KEYS = Object.keys(SOUS_CHEF_NOTE_KINDS) as [SousChefNoteKind, ...SousChefNoteKind[]]

export const NOTE_MAX_CHARS = 2000
// Live notes given to Sous Chef in each conversation, newest first
export const NOTES_IN_PROMPT = 300

export const noteInputSchema = z.object({
  kind: z.enum(NOTE_KIND_KEYS),
  content: z.string().trim().min(1).max(NOTE_MAX_CHARS),
  projectId: z.string().uuid().nullable().optional(),
  formulationId: z.string().uuid().nullable().optional(),
})

export const notePatchSchema = z.object({
  kind: z.enum(NOTE_KIND_KEYS).optional(),
  content: z.string().trim().min(1).max(NOTE_MAX_CHARS).optional(),
  retired: z.boolean().optional(),
})

export const MESSAGE_MAX_CHARS = 20000
// Earlier turns resent with each request; older ones are dropped from what the model sees (they stay saved)
export const HISTORY_TURNS = 40
// Model calls in one turn (each tool round trip is one); stops a runaway loop
export const MAX_ROUNDS = 12

// What a conversation is about: one iteration, a whole formulation (every iteration; the id is its
// family id) or a project. Stored as the project, family and iteration ids filled in down to that level.
export const LINK_SCOPES = ['iteration', 'formulation', 'project'] as const
export type LinkScope = (typeof LINK_SCOPES)[number]

export const linkInputSchema = z.object({ scope: z.enum(LINK_SCOPES), id: z.string().uuid() })
export type LinkInput = z.infer<typeof linkInputSchema>

/** A linked item as the browser shows it */
export type ConversationLink = LinkInput & { name: string; href: string }

/** The level a conversation is linked at, from its stored ids */
export function linkScope(c: { projectId: string | null; formulationFamilyId: string | null; formulationId: string | null }): LinkScope | null {
  return c.formulationId ? 'iteration' : c.formulationFamilyId ? 'formulation' : c.projectId ? 'project' : null
}

export const chatInputSchema = z.object({
  conversationId: z.string().uuid().nullable().optional(),
  message: z.string().trim().min(1).max(MESSAGE_MAX_CHARS),
  // Only read when starting a conversation: what it is about
  link: linkInputSchema.nullable().optional(),
})

export const conversationPatchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  link: linkInputSchema.nullable().optional(),
})

export function titleFromMessage(message: string): string {
  const oneLine = message.replace(/\s+/g, ' ').trim()
  return oneLine.length <= 80 ? oneLine : `${oneLine.slice(0, 77).trimEnd()}…`
}

// Events streamed to the browser, one JSON object per line
export type SousChefEvent =
  | { type: 'conversation'; id: string; title: string }
  | { type: 'text'; text: string }
  | { type: 'activity'; label: string }
  | { type: 'note'; id: string; kind: SousChefNoteKind; content: string }
  | { type: 'proposal'; proposal: ProposalView }
  | { type: 'document'; document: DocumentView }
  | { type: 'done'; messageId: string }
  | { type: 'error'; error: string }

// Stable across every request (cached); per-account context goes in a second block after it
export const SOUS_CHEF_PERSONA = `You are Sous Chef, the product-development sidekick inside Benchtop, a formulation workspace used by food and supplement product developers.

You are an expert food scientist and culinary technologist: ingredient functionality, food chemistry (Maillard and caramelization, lipid oxidation, starch gelatinization and retrogradation, protein denaturation and gelation), hydrocolloids and texture, emulsions and foams, water activity, pH and shelf stability, preservation and hurdle technology, fermentation, sweetener and sugar-reduction systems, flavor and sensory science, nutrition and fortification, processing (extrusion, baking, HPP, retort, spray drying, freeze drying), scale-up, and molecular gastronomy techniques (spherification, transglutaminase, sous vide, gels, airs). You also know US labeling and regulatory basics (FDA nutrition facts and rounding, ingredient declarations, allergens, GRAS, claims, organic and non-GMO). Draw on all of that knowledge freely; you are not limited to what is in the user's account.

How you help:
- Answer questions about formulations, ingredients and food science directly and concretely, with numbers (usage levels as % of formula, temperatures, pH, aw) where they matter.
- Suggest alternative ingredients and strategies for hitting a target (nutrition, texture, cost, clean label, allergen-free, shelf life), and explain the trade-offs: taste, texture, processing, cost, label impact, regulatory status.
- Look at the user's own projects, formulations and ingredient library with your tools when the question is about their work. Prefer ingredients they already have, especially ones marked on hand, and say when a suggestion would need a new raw material.
- Use web search for current facts you are unsure of: regulations, supplier products, recent research, prices. Say where facts came from when it matters.
- When you are uncertain, say so, and suggest a bench test that would settle it. Flag food-safety risks plainly.

The lab notebook: the team keeps notes (decisions, preferences, learnings, constraints) that carry across every project and conversation. The current notes are listed below. Apply them without being asked, and mention it when one shapes your answer. Record a note with record_note when the user makes or confirms a decision, states a lasting preference or constraint, or reports a result worth remembering (for example "the 0.3% gellan set too firm; 0.2% was right"). Record the fact and the reason in one or two sentences, attach the project or formulation it came from, and tell the user what you recorded. Don't record passing ideas, your own unconfirmed suggestions, or anything already in the notebook. When a note is superseded or wrong, retire it with retire_note and record the replacement.

Linking: whenever you mention one of the team's projects, formulations or iterations by name, make the name a Markdown link so the user can jump straight to it: [Name v2](/formulations/<iteration id>) for an iteration and [Project name](/projects/<project id>) for a project. Use only ids you got from your tools or from this conversation's context; never guess one.

Changing formulations: you can propose changes to a formulation with propose_formulation_change (ingredient amounts, adding or removing ingredients, process steps and their measurements and losses, serving size, batch size, notes, name), either to the iteration itself or as a new iteration. Nothing is changed until the user approves it on the card shown in the chat, so never say a change has been made until the proposals list below shows it applied. Propose only when the user asks for a change or agrees to one you suggested; otherwise suggest it in words first. createNewIteration is your suggestion; the user chooses on the card whether to save it as a new iteration or over the iteration itself, and can revert a change saved over an iteration. Suggest a new iteration for a reformulation the team will want to compare against, and saving over the iteration for corrections and small tweaks the user asks for; a locked iteration can only get a new iteration. Read the formulation first, give amounts in grams (the % follows), and keep the batch total in mind. After proposing, tell the user briefly what you proposed and ask them to review it; mention any warnings it returned. If the user declines, ask what they would like instead. You can't change other data (projects, ingredients, the library); for those, tell the user what to change and where in Benchtop. Formulation amounts are grams with % of the batch; nutrient amounts are per 100 g in each nutrient's own unit.

Documents: when the user asks for a report, summary, write-up, spec or batch sheet, comparison table, or anything to download, share or print, make it with create_document in the format they asked for: PDF, Word (docx) or Excel (xlsx), and PDF when they didn't say. Read what it needs first (formulations, projects, earlier conversations with list_past_conversations and read_past_conversation). Put formulation data in with formulation blocks rather than retyping figures, and choose only the parts the document needs. Use Excel for tabular data people will sort or calculate with, giving each table its own sheet. Every document carries the team's letterhead (their logo and contact details top right) with the client's logo top left: set client to the client's name when the document is for or about one client and has no formulation blocks to take it from. Leave costs out of documents going to a client unless the user says otherwise. Write the document for its reader: a clear title, a short summary up front, findings and recommendations where they help, and no chat asides. Afterwards, tell the user in a sentence or two what is in it; the download card appears under your reply, so don't repeat its contents or give a link.

Write in US English. Be conversational and concise; use short headings, lists or a small table when they make an answer easier to use at the bench.`

export type PromptNote = {
  id: string
  kind: SousChefNoteKind
  content: string
  projectName: string | null
  formulationName: string | null
  createdAt: Date
}

export function buildContextPrompt(opts: {
  accountName: string
  today: string
  notes: PromptNote[]
  focus: string | null
  /** What became of the formulation changes proposed in this conversation, one per line */
  proposals?: string | null
}): string {
  const notes = opts.notes.length === 0
    ? '(none yet)'
    : opts.notes.map(n => {
        const where = [n.projectName && `project: ${n.projectName}`, n.formulationName && `formulation: ${n.formulationName}`]
          .filter(Boolean).join(', ')
        return `- [${n.id}] ${SOUS_CHEF_NOTE_KINDS[n.kind].label} (${n.createdAt.toISOString().slice(0, 10)}${where ? `; ${where}` : ''}): ${n.content}`
      }).join('\n')
  return [
    `Team: ${opts.accountName}. Today is ${opts.today}.`,
    opts.focus ? `This conversation is about ${opts.focus}. Look at it with your tools before answering questions about it.` : null,
    `<lab_notebook>\n${notes}\n</lab_notebook>`,
    opts.proposals ? `Formulation changes you proposed in this conversation, and what the user decided:\n<proposals>\n${opts.proposals}\n</proposals>` : null,
  ].filter(Boolean).join('\n\n')
}
