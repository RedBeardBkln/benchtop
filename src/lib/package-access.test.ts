import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ db: {} }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(), escapeHtml: (s: string) => s }))
vi.mock('@/lib/client-packages-server', () => ({ requestFingerprint: () => ({ ip: null, userAgent: null }) }))

const { accessCookieValue, hasAccess, maskEmail, ACCESS_TTL_SECONDS } = await import('./package-access-server')

beforeAll(() => { process.env.AI_KEY_SECRET = 'test-secret-long-enough-1234567890' })

describe('package access', () => {
  it('masks addresses so they can be recognized but not read', () => {
    expect(maskEmail('pat@acme.test')).toBe('pa•••@acme.test')
    expect(maskEmail('p@acme.test')).toBe('p•••@acme.test')
    expect(maskEmail('nope')).toBe('•••')
  })

  it('accepts its own cookie for the same package only, until it runs out', () => {
    const now = Date.UTC(2026, 11, 7, 12)
    const value = accessCookieValue('pkg-1', now)
    expect(hasAccess('pkg-1', value, now)).toBe(true)
    expect(hasAccess('pkg-2', value, now)).toBe(false)
    expect(hasAccess('pkg-1', value, now + (ACCESS_TTL_SECONDS + 1) * 1000)).toBe(false)
    expect(hasAccess('pkg-1', undefined, now)).toBe(false)
  })

  it('rejects a forged or edited cookie', () => {
    const now = Date.UTC(2026, 11, 7, 12)
    const [exp, sig] = accessCookieValue('pkg-1', now).split('.')
    // A later expiry with the old signature
    expect(hasAccess('pkg-1', `${Number(exp) + 86400}.${sig}`, now)).toBe(false)
    expect(hasAccess('pkg-1', `${exp}.${'0'.repeat(sig.length)}`, now)).toBe(false)
    expect(hasAccess('pkg-1', 'garbage', now)).toBe(false)
  })
})
