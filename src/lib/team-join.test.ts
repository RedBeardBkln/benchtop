import { describe, expect, it } from 'vitest'
import { JOIN_BLOCK_INVITER_MESSAGES, JOIN_BLOCK_MESSAGES, joinBlock } from './team-join'

describe('joining a team with an existing login', () => {
  const solo = { role: 'owner', memberCount: 1, billingExempt: false, paidSubscription: false }
  it('lets the sole owner of an unpaid workspace join (closing it)', () => {
    expect(joinBlock(solo)).toBeNull()
  })
  it('refuses a member or admin of another team', () => {
    expect(joinBlock({ ...solo, role: 'member' })).toBe('other_team')
    expect(joinBlock({ ...solo, role: 'admin' })).toBe('other_team')
  })
  it('refuses a workspace other people use', () => {
    expect(joinBlock({ ...solo, memberCount: 2 })).toBe('has_members')
  })
  it('refuses a workspace with a running subscription', () => {
    expect(joinBlock({ ...solo, paidSubscription: true })).toBe('subscribed')
  })
  it('never closes the billing-exempt staff account', () => {
    expect(joinBlock({ ...solo, billingExempt: true, memberCount: 3 })).toBe('protected')
  })
  it('has a message for each reason, for both sides', () => {
    for (const reason of ['other_team', 'has_members', 'subscribed', 'protected'] as const) {
      expect(JOIN_BLOCK_MESSAGES[reason]).toBeTruthy()
      expect(JOIN_BLOCK_INVITER_MESSAGES[reason]).toBeTruthy()
    }
  })
})
