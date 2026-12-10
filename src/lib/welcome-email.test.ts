import { describe, expect, it } from 'vitest'
import { welcomeEmail, welcomeTips } from './welcome-email'

describe('welcome email', () => {
  const origin = 'https://benchtop.solutions'
  it('greets by first name, gives the trial end date and links into the app', () => {
    const e = welcomeEmail({ name: 'Dana Smith', trialEndsAt: new Date('2027-01-09T15:00:00Z'), origin })
    expect(e.subject).toBe('Welcome to Benchtop')
    expect(e.text).toContain('Hi Dana,')
    expect(e.text).toContain('January 9, 2027')
    expect(e.html).toContain(`${origin}/projects`)
    expect(e.html).toContain(`${origin}/email/benchtop-wordmark-ink.png`)
  })
  it('has six tips, each with a link into the app, and only Sous Chef needs a key', () => {
    const tips = welcomeTips(origin)
    expect(tips).toHaveLength(6)
    for (const t of tips) expect(t.href.startsWith(origin)).toBe(true)
    expect(tips.filter(t => /own Claude or OpenAI key/.test(t.text)).map(t => t.title)).toEqual(['Ask Sous Chef'])
  })
  it('escapes the name in the HTML', () => {
    expect(welcomeEmail({ name: '<b>Eve</b>', trialEndsAt: null, origin }).html).not.toContain('<b>Eve</b>')
  })
})
