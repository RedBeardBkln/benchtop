import type Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import type { AiClient } from '@/lib/ai/access'
import { fromOpenAiUsage } from '@/lib/ai/openai-usage'

// One AI call for the reading and research features, on whichever provider the team's key is for
// (lib/ai/access.ts): Claude, or OpenAI's Responses API on the model the team chose. Callers
// describe the request once, in provider-neutral parts, and get text or parsed JSON back.

export const AI_MODEL = 'claude-opus-5-5'
/** The quicker Claude model the reading features have always used */
export const AI_READ_MODEL = 'claude-sonnet-4-6'

export class AiRefusalError extends Error {}
export class AiTruncatedError extends Error {}

export type AiPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mediaType: string; base64: string }
  | { type: 'pdf'; base64: string; filename?: string }

export type AiContent = string | AiPart[]

type Effort = 'low' | 'medium' | 'high'

function toClaude(content: AiContent): string | Anthropic.Beta.BetaContentBlockParam[] {
  if (typeof content === 'string') return content
  return content.map((p): Anthropic.Beta.BetaContentBlockParam => {
    if (p.type === 'text') return { type: 'text', text: p.text }
    if (p.type === 'pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.base64 } }
    return {
      type: 'image',
      source: { type: 'base64', media_type: p.mediaType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', data: p.base64 },
    }
  })
}

function toOpenAi(content: AiContent): OpenAI.Responses.ResponseInputMessageContentList {
  if (typeof content === 'string') return [{ type: 'input_text', text: content }]
  return content.map((p): OpenAI.Responses.ResponseInputContent => {
    if (p.type === 'text') return { type: 'input_text', text: p.text }
    if (p.type === 'pdf') return { type: 'input_file', filename: p.filename ?? 'document.pdf', file_data: `data:application/pdf;base64,${p.base64}` }
    return { type: 'input_image', image_url: `data:${p.mediaType};base64,${p.base64}`, detail: 'high' }
  })
}

// OpenAI's models reason before answering, and those tokens count toward the output limit
const openAiOutputBudget = (maxTokens: number) => Math.max(maxTokens * 4, 16_000)

async function openAiCall(ai: Extract<AiClient, { provider: 'openai' }>, opts: {
  content: AiContent
  system?: string
  maxTokens: number
  effort: Effort
  schema?: Record<string, unknown>
}): Promise<string> {
  const client = new OpenAI({ apiKey: ai.apiKey, maxRetries: 1, timeout: 240_000 })
  const response = await client.responses.create({
    model: ai.model,
    ...(opts.system ? { instructions: opts.system } : {}),
    input: [{ role: 'user', content: toOpenAi(opts.content) }],
    max_output_tokens: openAiOutputBudget(opts.maxTokens),
    reasoning: { effort: opts.effort },
    store: false,
    ...(opts.schema ? { text: { format: { type: 'json_schema' as const, name: 'result', schema: opts.schema, strict: false } } } : {}),
  })
  await ai.record(response.model, fromOpenAiUsage(response))
  const refused = response.output.some(o => o.type === 'message' && o.content.some(c => c.type === 'refusal'))
  if (refused) throw new AiRefusalError('The AI declined this request')
  if (response.status === 'incomplete') throw new AiTruncatedError('The AI response was cut off; try fewer items at once')
  return response.output_text
}

/**
 * One call whose reply is constrained to `schema` (structured outputs), parsed and returned.
 * On Claude a safety decline is retried once on the fallback model server-side; a final decline
 * throws AiRefusalError either way. The call's usage is recorded.
 */
export async function aiJson<T>(opts: {
  ai: AiClient
  content: AiContent
  schema: Record<string, unknown>
  maxTokens?: number
  effort?: Effort
}): Promise<T> {
  const maxTokens = opts.maxTokens ?? 32000
  const effort = opts.effort ?? 'medium'
  if (opts.ai.provider === 'openai') {
    return JSON.parse(await openAiCall(opts.ai, { content: opts.content, maxTokens, effort, schema: opts.schema })) as T
  }
  const message = await opts.ai.client.beta.messages.stream({
    model: AI_MODEL,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-06-01'],
    fallbacks: [{ model: 'claude-opus-5' }],
    output_config: { effort, format: { type: 'json_schema', schema: opts.schema } },
    messages: [{ role: 'user', content: toClaude(opts.content) }],
  }).finalMessage()
  await opts.ai.record(message.model, message.usage)

  if (message.stop_reason === 'refusal') throw new AiRefusalError('Claude declined this request')
  if (message.stop_reason === 'max_tokens') throw new AiTruncatedError('Claude response was cut off; try fewer items at once')
  const text = message.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
  return JSON.parse(text) as T
}

/** @deprecated name kept for older call sites; same as aiJson */
export const claudeJson = aiJson

/**
 * One call that answers in text (the prompt asks for JSON, which the caller pulls out). Claude
 * runs `claudeModel` (the quicker reading model unless given). Throws AiTruncatedError when the
 * answer hit `maxTokens`. The call's usage is recorded.
 */
export async function aiText(opts: {
  ai: AiClient
  content: AiContent
  system?: string
  maxTokens: number
  effort?: Effort
  claudeModel?: string
}): Promise<string> {
  if (opts.ai.provider === 'openai') {
    return openAiCall(opts.ai, { content: opts.content, system: opts.system, maxTokens: opts.maxTokens, effort: opts.effort ?? 'low' })
  }
  const message = await opts.ai.client.messages.create({
    model: opts.claudeModel ?? AI_READ_MODEL,
    max_tokens: opts.maxTokens,
    ...(opts.system ? { system: opts.system } : {}),
    messages: [{ role: 'user', content: toClaude(opts.content) as string | Anthropic.ContentBlockParam[] }],
  })
  await opts.ai.record(message.model, message.usage)
  if (message.stop_reason === 'max_tokens') throw new AiTruncatedError('The AI response was cut off')
  return message.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
}

/** The JSON in a text answer: strips markdown fences, then takes the outermost {...} or [...] */
export function extractJson(raw: string, kind: 'object' | 'array' = 'object'): string {
  const text = raw.replace(/^```[a-z]*\n?/m, '').replace(/\n?```\s*$/m, '').trim()
  const [open, close] = kind === 'object' ? ['{', '}'] : ['[', ']']
  const start = text.indexOf(open)
  const end = text.lastIndexOf(close)
  return start !== -1 && end > start ? text.slice(start, end + 1) : text
}
