import { describe, expect, it } from 'vitest'
import { fromAnthropicUsage, usageCostMicros } from './pricing'
import { aiAvailability, monthStart, nextMonthStart, PLATFORM_READING_FEATURES } from './access'
import { decryptApiKey, encryptApiKey, keyHint } from './key-crypto'

describe('pricing', () => {
  it('prices Opus 5.5 tokens and web searches', () => {
    const u = fromAnthropicUsage({
      input_tokens: 1_000_000, output_tokens: 100_000, cache_read_input_tokens: 500_000,
      cache_creation_input_tokens: 0, server_tool_use: { web_search_requests: 3 },
    })
    // $4 + $2 + $0.10 + 3 x $0.01
    expect(usageCostMicros('claude-opus-5-5', u)).toBe(6_130_000)
  })
  it('prices unknown models at the highest known rate', () => {
    expect(usageCostMicros('mystery', { ...fromAnthropicUsage(null), outputTokens: 1_000_000 })).toBe(25_000_000)
  })
})

describe('availability', () => {
  it('runs everything on either key, and only reading on the platform key without one', () => {
    expect(aiAvailability({ keyProvider: 'anthropic', billingExempt: false, platformKey: false })).toBe('all')
    expect(aiAvailability({ keyProvider: 'openai', billingExempt: false, platformKey: false })).toBe('all')
    expect(aiAvailability({ keyProvider: null, billingExempt: false, platformKey: true })).toBe('reading')
    expect(aiAvailability({ keyProvider: null, billingExempt: false, platformKey: false })).toBe('none')
    expect(aiAvailability({ keyProvider: null, billingExempt: true, platformKey: true })).toBe('all')
    expect(aiAvailability({ keyProvider: null, billingExempt: true, platformKey: false })).toBe('none')
  })
  it('lets the platform key read labels, photos and spec sheets only', () => {
    expect([...PLATFORM_READING_FEATURES].sort()).toEqual(['doc_nutrients', 'ingredient_photos', 'intake_label', 'label_parse'])
  })
  it('finds month bounds in UTC', () => {
    expect(monthStart(new Date('2026-12-31T23:59:00Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(nextMonthStart(new Date('2026-12-31T23:59:00Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z')
  })
})

describe('key crypto', () => {
  const secret = 'a-long-random-test-secret-value'
  it('round-trips and uses a fresh IV each time', () => {
    const a = encryptApiKey('sk-ant-123', secret)
    expect(a).not.toBe(encryptApiKey('sk-ant-123', secret))
    expect(decryptApiKey(a, secret)).toBe('sk-ant-123')
  })
  it('fails with the wrong secret', () => {
    expect(() => decryptApiKey(encryptApiKey('sk-1', secret), 'another-long-secret-value')).toThrow()
  })
  it('hints the last four characters', () => expect(keyHint(' sk-abcd1234 ')).toBe('1234'))
})

describe('extractJson', () => {
  it('pulls the JSON out of fences and prose', async () => {
    const { extractJson } = await import('@/lib/ai-json')
    expect(extractJson('```json\n{"a":1}\n```')).toBe('{"a":1}')
    expect(extractJson('Here you go: {"a":{"b":2}} thanks')).toBe('{"a":{"b":2}}')
    expect(extractJson('Result: [{"x":1}]', 'array')).toBe('[{"x":1}]')
  })
})
