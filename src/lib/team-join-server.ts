import { and, count, eq, gt, isNull } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  accountMembers, accounts, formulations, ingredients, invitations, profiles, projects, subscriptions,
} from '@/lib/db/schema'
import { hashToken, INVITE_FAILURE_MESSAGES } from '@/lib/invitations'
import { lookupInvite } from '@/lib/invitations-server'
import { needsStripeCancel } from '@/lib/billing/entitlement'
import { capReached, userCap } from '@/lib/billing/plans'
import { billableSeats } from '@/lib/billing/seats'
import { syncSeats } from '@/lib/billing/seat-sync'
import { deleteAccount } from '@/lib/account-deletion'
import { accessForRole, memberAccessSchema } from '@/lib/team-access'
import { PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal'
import { JOIN_BLOCK_MESSAGES, joinBlock, type JoinBlock } from '@/lib/team-join'

// An existing login accepting a team invitation (see lib/team-join.ts for the rules). The invite
// page shows what will happen; POST /api/invitations/accept does it.

export type Workspace = {
  accountId: string
  name: string
  block: JoinBlock | null
  counts: { projects: number; formulations: number; ingredients: number }
}

/** The workspace this login belongs to now, or null when it belongs to none */
export async function currentWorkspace(userId: string): Promise<Workspace | null> {
  const [row] = await db
    .select({ role: accountMembers.role, account: accounts })
    .from(accountMembers)
    .innerJoin(accounts, eq(accountMembers.accountId, accounts.id))
    .where(eq(accountMembers.userId, userId))
    .limit(1)
  // A membership of a deleted account gives no access; it is cleared when they join
  if (!row || row.account.deletedAt) return null

  const id = row.account.id
  const [[members], [sub], [p], [f], [i]] = await Promise.all([
    db.select({ n: count() }).from(accountMembers).where(eq(accountMembers.accountId, id)),
    db.select().from(subscriptions).where(eq(subscriptions.accountId, id)).limit(1),
    db.select({ n: count() }).from(projects).where(eq(projects.accountId, id)),
    db.select({ n: count() }).from(formulations).where(eq(formulations.accountId, id)),
    db.select({ n: count() }).from(ingredients).where(eq(ingredients.accountId, id)),
  ])
  return {
    accountId: id,
    name: row.account.name,
    block: joinBlock({
      role: row.role,
      memberCount: members.n,
      billingExempt: row.account.billingExempt,
      paidSubscription: needsStripeCancel(sub),
    }),
    counts: { projects: p.n, formulations: f.n, ingredients: i.n },
  }
}

export type AcceptResult = { ok: true } | { ok: false; status: number; error: string; code: string }

const fail = (status: number, code: string, error: string): AcceptResult => ({ ok: false, status, code, error })

/**
 * Joins the signed-in person to the team that invited them. When they own a workspace it is
 * permanently deleted first (they confirm by typing their email). Order: checks -> claim the
 * token (race-safe) -> close the old workspace -> add the membership. A failure after the claim
 * un-claims the token so they can try again.
 */
export async function acceptTeamInvite(p: {
  token: string
  user: { id: string; email: string | undefined }
  confirmEmail?: string
}): Promise<AcceptResult> {
  const lookup = await lookupInvite(p.token)
  if (!lookup.ok) return fail(410, lookup.reason, INVITE_FAILURE_MESSAGES[lookup.reason])
  const invite = lookup.invite
  if (!invite.accountId) return fail(400, 'not_team', 'This invitation creates a new account. Sign out to use it.')
  const email = (p.user.email ?? '').toLowerCase()
  if (!email || invite.email.toLowerCase() !== email) {
    return fail(403, 'wrong_login', `This invitation is for ${invite.email}. Sign in with that email to accept it.`)
  }

  const [team] = await db
    .select({ id: accounts.id, deletedAt: accounts.deletedAt, plan: accounts.plan, maxUsers: accounts.maxUsers })
    .from(accounts)
    .where(eq(accounts.id, invite.accountId))
    .limit(1)
  if (!team || team.deletedAt) return fail(410, 'invalid', INVITE_FAILURE_MESSAGES.invalid)

  const own = await currentWorkspace(p.user.id)
  if (own?.accountId === team.id) return fail(409, 'already_member', 'You’re already on this team.')
  if (own?.block) return fail(409, own.block, JOIN_BLOCK_MESSAGES[own.block])
  if (own && (p.confirmEmail ?? '').trim().toLowerCase() !== email) {
    return fail(400, 'confirm_mismatch', 'Type your email exactly as shown to confirm.')
  }

  const cap = userCap(team)
  if (cap != null && capReached(cap, billableSeats(await db
    .select({ role: accountMembers.role })
    .from(accountMembers)
    .where(eq(accountMembers.accountId, team.id))))) {
    return fail(409, 'user_cap', 'This team has reached its user limit. Please contact the person who invited you.')
  }

  const tokenHash = hashToken(p.token)
  const [claimed] = await db
    .update(invitations)
    .set({ acceptedAt: new Date() })
    .where(and(
      eq(invitations.tokenHash, tokenHash),
      isNull(invitations.acceptedAt),
      isNull(invitations.revokedAt),
      gt(invitations.expiresAt, new Date()),
    ))
    .returning()
  if (!claimed) return fail(410, 'used', INVITE_FAILURE_MESSAGES.used)
  const unclaim = () => db.update(invitations).set({ acceptedAt: null, acceptedBy: null }).where(eq(invitations.id, claimed.id))

  try {
    if (own) {
      const closed = await deleteAccount(own.accountId, undefined, { keepUserId: p.user.id })
      if (!closed.ok) {
        await unclaim()
        return fail(closed.status, closed.code ?? 'close_failed', `Your workspace couldn’t be closed, so you haven’t joined yet. ${closed.error}`)
      }
    }

    const now = new Date()
    const role = claimed.role === 'admin' ? 'admin' : 'member'
    const stored = memberAccessSchema.safeParse(claimed.access)
    await db.transaction(async tx => {
      // Clears a leftover membership of a deleted account (the user id is unique)
      await tx.delete(accountMembers).where(eq(accountMembers.userId, p.user.id))
      await tx.insert(accountMembers).values({
        accountId: team.id,
        userId: p.user.id,
        role,
        access: accessForRole(role, stored.success ? stored.data : undefined),
      })
      // Kept from their old workspace; a login that never had one gets a profile now
      await tx.insert(profiles).values({
        userId: p.user.id,
        termsVersion: TERMS_VERSION,
        termsAcceptedAt: now,
        privacyVersion: PRIVACY_VERSION,
        privacyAcceptedAt: now,
      }).onConflictDoNothing()
      // Their own logo was stored under the closed workspace, so it's gone
      await tx.update(profiles).set({ logoPath: null }).where(eq(profiles.userId, p.user.id))
      await tx.update(invitations).set({ acceptedBy: p.user.id }).where(eq(invitations.id, claimed.id))
    })
  } catch (err) {
    console.error('[invite accept] failed after claiming invite:', err)
    await unclaim().catch(e => console.error('[invite accept] unclaim failed:', e))
    return fail(500, 'failed', 'We couldn’t add you to the team. Please try again, or contact the person who invited you.')
  }

  const seats = await syncSeats(team.id).catch(err => ({ ok: false as const, error: String(err) }))
  if (!seats.ok) console.error('[invite accept] seat sync failed:', seats.error)
  return { ok: true }
}
