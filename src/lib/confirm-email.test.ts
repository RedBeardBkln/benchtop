import { describe, expect, it } from 'vitest'
import { confirmationEmail } from './confirm-email'

describe('confirmation email', () => {
  const origin = 'https://benchtop.solutions'
  const url = `${origin}/auth/confirm?token_hash=abc&type=signup&next=%2Fprojects`
  it('is branded and carries the confirm link as a button and as plain text', () => {
    const e = confirmationEmail({ name: 'Dana Smith', url, origin })
    expect(e.subject).toBe('Confirm your email to start using Benchtop')
    expect(e.text).toContain('Hi Dana,')
    expect(e.text).toContain(url)
    expect(e.html).toContain(`${origin}/email/benchtop-wordmark-ink.png`)
    expect(e.html).toContain('Confirm my email')
    // the button, plus the fallback link's href and its visible text
    expect(e.html.split(url.replace(/&/g, '&amp;')).length - 1).toBe(3)
  })
  it('escapes the name in the HTML', () => {
    expect(confirmationEmail({ name: '<b>Eve</b>', url, origin }).html).not.toContain('<b>Eve</b>')
  })
})
