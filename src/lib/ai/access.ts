import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { and, eq, gte, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { aiKeys, aiUsage } from '@/lib/db/schema'
import { decryptApiKey } from './key-crypto'
import { OPENAI_DEFAULT_MODEL } from './openai'
import { fromAnthropicUsage, usageCostMicros, type TokenUsage } from './pricing'

// Every AI call goes through getAi(). AI runs on the team's own Claude or OpenAI key: an owner or
// admin adds it in Settings › AI and the team pays the provider directly, which keeps the
// subscription price low. Either key runs every feature (lib/ai-json.ts speaks both).
// Without a key, reading labels, photos and spec sheets still works on the platform's Claude key,
// up to a monthly fair-use amount per team; the other features need a key. Internal
// billing-exempt accounts use the platform's key for everything, with no limit.
// Each call's usage is recorded with `record` (cost is only counted on the platform's key).

export type AiFeature =
  | 'sous_chef'
  | 'ingredient_photos'
  | 'ingredient_url'
  | 'intake_classify'
  | 'intake_label'
  | 'label_parse'
  | 'formulation_research'
  | 'doc_nutrients'
  | 'formulation_import'

export type AiProvider = 'anthropic' | 'openai'

/** The parts of AuthContext getAi needs */
export type AiCaller = {
  account: { id: string; billingExempt: boolean }
  user: { id: string }
}

export type AnthropicAi = {
  provider: 'anthropic'
  client: Anthropic
  ownKey: boolean
  /** Record one Claude response's usage (pass message.model and message.usage) */
  record: (model: string, usage: Parameters<typeof fromAnthropicUsage>[0]) => Promise<void>
}

export type OpenAiAi = {
  provider: 'openai'
  apiKey: string
  model: string
  ownKey: true
  record: (model: string, usage: TokenUsage) => Promise<void>
}

export type AiClient = AnthropicAi | OpenAiAi

export type AiGrant = { ok: true; ai: AiClient } | { ok: false; res: NextResponse }

/** Features that run on the platform's key for a team without one: reading labels, photos and spec sheets */
export const PLATFORM_READING_FEATURES: ReadonlySet<AiFeature> = new Set<AiFeature>([
  'ingredient_photos', 'label_parse', 'intake_label', 'doc_nutrients',
])

/** Fair use of the platform's key per team per calendar month (UTC), in US dollars at list price */
export const PLATFORM_READING_MONTHLY_USD = 5

/** The error code when a feature needs a key the team hasn't added (the UI links to Settings › AI) */
export const AI_KEY_REQUIRED_CODE = 'ai_key_required'

/**
 * Which AI features a team can use. 'all' with its own key (either provider), or the platform's key
 * for internal billing-exempt accounts; 'reading' (labels, photos and spec sheets on the platform's
 * key) without one; 'none' when there is no platform key either. Pure.
 */
export type AiAvailability = 'all' | 'reading' | 'none'

export function aiAvailability(a: { keyProvider: AiProvider | null; billingExempt: boolean; platformKey: boolean }): AiAvailability {
  if (a.keyProvider) return 'all'
  if (!a.platformKey) return 'none'
  return a.billingExempt ? 'all' : 'reading'
}

export const monthStart = (now: Date = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
export const nextMonthStart = (now: Date = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))

/** The platform's key the team has used this month, in micro-dollars */
async function platformSpendMicros(accountId: string, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ micros: sql<string>`coalesce(sum(${aiUsage.costMicros}), 0)` })
    .from(aiUsage)
    .where(and(eq(aiUsage.accountId, accountId), eq(aiUsage.ownKey, false), gte(aiUsage.createdAt, monthStart(now))))
  return Number(row?.micros ?? 0)
}

export const hasPlatformKey = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim())

export async function loadAiKey(accountId: string) {
  const [row] = await db.select().from(aiKeys).where(eq(aiKeys.accountId, accountId)).limit(1)
  return row ?? null
}

/** For pages: what the team can use right now */
export async function teamAiAvailability(caller: AiCaller): Promise<AiAvailability> {
  const key = await loadAiKey(caller.account.id)
  return aiAvailability({ keyProvider: (key?.provider as AiProvider | undefined) ?? null, billingExempt: caller.account.billingExempt, platformKey: hasPlatformKey() })
}

function recorder(caller: AiCaller, feature: AiFeature, provider: AiProvider, ownKey: boolean) {
  return async (model: string, u: TokenUsage) => {
    try {
      await db.insert(aiUsage).values({
        accountId: caller.account.id,
        userId: caller.user.id,
        feature,
        provider,
        model,
        ownKey,
        ...u,
        costMicros: ownKey ? 0 : usageCostMicros(model, u),
      })
    } catch (e) {
      // Never fail the user's request over metering
      console.error('[ai] could not record usage', feature, e)
    }
  }
}

function keyRequired(error = 'This AI feature runs on your team’s own Claude or OpenAI key. An owner or admin can add one in Settings › AI.') {
  return NextResponse.json({ error, code: AI_KEY_REQUIRED_CODE }, { status: 402 })
}

function platformAi(caller: AiCaller, feature: AiFeature): AiGrant {
  const record = recorder(caller, feature, 'anthropic', false)
  return {
    ok: true,
    ai: { provider: 'anthropic', client: new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }), ownKey: false, record: (m, u) => record(m, fromAnthropicUsage(u)) },
  }
}

/** The AI to use for one feature: the team's own key, else the platform's where allowed */
export async function getAi(caller: AiCaller, feature: AiFeature): Promise<AiGrant> {
  const key = await loadAiKey(caller.account.id)
  if (key) {
    let apiKey: string
    try {
      apiKey = decryptApiKey(key.keyCiphertext)
    } catch (e) {
      console.error('[ai] could not decrypt the team key', e)
      return { ok: false, res: NextResponse.json({ error: 'Your team’s AI key couldn’t be read. An owner or admin can add it again in Settings › AI.' }, { status: 500 }) }
    }
    if (key.provider === 'openai') {
      return { ok: true, ai: { provider: 'openai', apiKey, model: key.model ?? OPENAI_DEFAULT_MODEL, ownKey: true, record: recorder(caller, feature, 'openai', true) } }
    }
    const record = recorder(caller, feature, 'anthropic', true)
    return { ok: true, ai: { provider: 'anthropic', client: new Anthropic({ apiKey }), ownKey: true, record: (m, u) => record(m, fromAnthropicUsage(u)) } }
  }

  if (!hasPlatformKey()) return { ok: false, res: keyRequired() }
  if (caller.account.billingExempt) return platformAi(caller, feature)
  if (!PLATFORM_READING_FEATURES.has(feature)) return { ok: false, res: keyRequired() }
  if (await platformSpendMicros(caller.account.id) >= PLATFORM_READING_MONTHLY_USD * 1_000_000) {
    const resets = nextMonthStart().toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
    return {
      ok: false,
      res: keyRequired(`Your team has used this month’s label and photo reading on Benchtop’s AI. It resets on ${resets}. To keep going now, an owner or admin can add your team’s own Claude or OpenAI key in Settings › AI.`),
    }
  }
  return platformAi(caller, feature)
}
