// Whether someone who already has a Benchtop login can join another team. A login belongs to
// exactly one account (account_members.user_id is unique), so joining means leaving the current
// one. That is only allowed when the person owns a workspace of their own that nobody else uses
// and that isn't paid for: the workspace is then closed (permanently deleted) as they join.
// Pure, so it is unit-testable; lib/team-join-server.ts gathers the facts.

export type JoinBlock = 'other_team' | 'has_members' | 'subscribed' | 'protected'

export type CurrentMembership = {
  role: string
  memberCount: number
  billingExempt: boolean
  // True when the workspace has a Stripe subscription still running (lib/billing/entitlement)
  paidSubscription: boolean
}

/** Why this person can't join a team yet, or null when they can (closing their workspace) */
export function joinBlock(m: CurrentMembership): JoinBlock | null {
  if (m.role !== 'owner') return 'other_team'
  if (m.billingExempt) return 'protected'
  if (m.memberCount > 1) return 'has_members'
  if (m.paidSubscription) return 'subscribed'
  return null
}

/** Told to the person accepting the invitation */
export const JOIN_BLOCK_MESSAGES: Record<JoinBlock, string> = {
  other_team: 'Your login belongs to another team. If that team removes you, your login is deleted, and this invitation will then let you create a new one.',
  has_members: 'Other people use your workspace. Remove them in Settings › Team before joining another team.',
  subscribed: 'Your workspace has a paid subscription, so it can’t be closed from here. Email hello@benchtop.solutions and we’ll help you move to the team.',
  protected: 'This login can’t join another team.',
}

/** Told to the team admin sending the invitation */
export const JOIN_BLOCK_INVITER_MESSAGES: Record<JoinBlock, string> = {
  other_team: 'This person already belongs to another Benchtop team, so they can’t join yours.',
  has_members: 'This person runs a Benchtop workspace that other people use, so they can’t join your team.',
  subscribed: 'This person has a paid Benchtop subscription of their own, so they can’t join your team from an invitation. They can email hello@benchtop.solutions for help.',
  protected: 'This person can’t join another team.',
}
