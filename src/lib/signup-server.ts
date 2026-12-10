import { after } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { accountMembers, accounts, profiles } from '@/lib/db/schema'
import { freeUntilFor } from '@/lib/billing/plans'
import { emailList, escapeHtml, sendEmail } from '@/lib/email'
import { DEFAULT_INVITE_REQUEST_NOTIFY } from '@/lib/invite-request-notify'
import { accountDetailsFromMetadata, newAccountName } from '@/lib/signup'
import { WELCOME_REPLY_TO, welcomeEmail } from '@/lib/welcome-email'

// Server side of self-serve sign-up: the Turnstile check and creating a person's own account once
// their login is confirmed (by the email link or by Google).

type AuthUser = { id: string; email?: string; user_metadata?: Record<string, unknown> | null }

/**
 * Gives a confirmed login its own account (owner, paid plan with the free trial) unless it already
 * belongs to one. Safe to call more than once: account_members.user_id is unique, so a second call
 * racing the first rolls back. Returns true when an account was created.
 */
export async function ensureOwnAccount(user: AuthUser, origin?: string): Promise<boolean> {
  const [member] = await db.select({ accountId: accountMembers.accountId }).from(accountMembers)
    .where(eq(accountMembers.userId, user.id)).limit(1)
  if (member) return false

  const details = accountDetailsFromMetadata(user.user_metadata, user.email)
  const now = new Date()
  const freeUntil = freeUntilFor('paid', null, now)
  try {
    await db.transaction(async tx => {
      const [account] = await tx.insert(accounts).values({
        name: newAccountName(details),
        plan: 'paid',
        freeUntil,
      }).returning({ id: accounts.id })
      await tx.insert(accountMembers).values({ accountId: account.id, userId: user.id, role: 'owner' })
      // Someone removed from a team keeps their profile; only fill in what's missing
      const legal = details.accepted
        ? {
            termsVersion: details.accepted.termsVersion,
            termsAcceptedAt: details.accepted.at,
            privacyVersion: details.accepted.privacyVersion,
            privacyAcceptedAt: details.accepted.at,
          }
        : {}
      await tx.insert(profiles).values({ userId: user.id, fullName: details.fullName, company: details.company ?? null, ...legal })
        .onConflictDoNothing({ target: profiles.userId })
    })
  } catch (e) {
    // Another request created it first
    const [again] = await db.select({ accountId: accountMembers.accountId }).from(accountMembers)
      .where(eq(accountMembers.userId, user.id)).limit(1)
    if (again) return false
    throw e
  }

  notifyNewSignup({ name: details.fullName, company: details.company, email: user.email }, origin)
  if (user.email) sendWelcome(user.email, details.fullName, freeUntil, origin)
  return true
}

// ---- Cloudflare Turnstile ---------------------------------------------------------------------

export const isCaptchaRequired = () => Boolean(process.env.TURNSTILE_SECRET_KEY?.trim())

/** True when the token passes, or when Turnstile isn't configured (local development) */
export async function verifyCaptcha(token: string | undefined, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
  if (!secret) return true
  if (!token) return false
  try {
    const body = new URLSearchParams({ secret, response: token })
    if (ip) body.set('remoteip', ip)
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(10_000),
    })
    const data = await res.json() as { success?: boolean }
    return data.success === true
  } catch (e) {
    console.error('[signup] Turnstile check failed', e)
    return false
  }
}

// ---- Telling Benchtop about new accounts ------------------------------------------------------

/** Same recipients as invite requests: SIGNUP_NOTIFY_EMAILS, else INVITE_REQUEST_NOTIFY_EMAILS, else hello@ */
export function signupRecipients(): string[] {
  const own = emailList(process.env.SIGNUP_NOTIFY_EMAILS)
  if (own.length) return own
  const invites = emailList(process.env.INVITE_REQUEST_NOTIFY_EMAILS)
  return invites.length ? invites : [DEFAULT_INVITE_REQUEST_NOTIFY]
}

/** Public origin for links in emails: the configured app URL, else the request's, else the live site */
function emailOrigin(origin?: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim()
  return (configured || origin || 'https://benchtop.solutions').replace(/\/+$/, '')
}

/** Runs after the response when inside a request, otherwise straight away */
function later(task: () => Promise<unknown>) {
  try {
    after(task)
  } catch {
    void task()
  }
}

function sendWelcome(to: string, name: string, trialEndsAt: Date | null, origin?: string) {
  const { subject, text, html } = welcomeEmail({ name, trialEndsAt, origin: emailOrigin(origin) })
  later(async () => {
    const sent = await sendEmail({ to: [to], subject, text, html, replyTo: WELCOME_REPLY_TO }).catch(() => false)
    if (!sent) console.error('[signup] welcome email not sent')
  })
}

function notifyNewSignup(p: { name: string; company?: string; email?: string }, origin?: string) {
  const who = p.company ? `${p.name} (${p.company})` : p.name
  const admin = `${emailOrigin(origin)}/admin/accounts`
  const send = () => sendEmail({
    to: signupRecipients(),
    subject: `[Benchtop] New sign-up: ${who}`.slice(0, 200),
    text: [`${who} created a Benchtop account.`, p.email ? `Email: ${p.email}` : '', `Admin: ${admin}`].filter(Boolean).join('\n'),
    html: `<p><strong>${escapeHtml(who)}</strong> created a Benchtop account.</p>`
      + (p.email ? `<p>Email: ${escapeHtml(p.email)}</p>` : '')
      + `<p><a href="${escapeHtml(admin)}">Open the admin pages</a></p>`,
    replyTo: p.email,
  }).then(sent => { if (!sent) console.error('[signup] new sign-up notice not sent') }, () => {})
  later(send)
}
