import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { clientPackageCodes, clientPackageEvents } from '@/lib/db/schema'
import { escapeHtml, sendEmail } from '@/lib/email'
import { requestFingerprint, type PackageRow } from '@/lib/client-packages-server'

// The access code step of a client data package (see lib/client-packages-server.ts). Having the link
// isn't enough to open a package: the page asks for a one-time code, emailed only to the addresses the
// link was sent to. A correct code sets a signed cookie for that package's pages, good for 12 hours.

export const CODE_TTL_MS = 15 * 60 * 1000
export const MAX_ATTEMPTS = 5
/** Between codes to the same package, so a refresh doesn't fire off another email */
export const RESEND_GAP_MS = 60 * 1000
/** Codes a package can send in a day, which caps guessing at MAX_ATTEMPTS each */
export const MAX_CODES_PER_DAY = 10
export const ACCESS_TTL_SECONDS = 12 * 3600

function secret(): Buffer {
  const s = process.env.AI_KEY_SECRET?.trim()
  if (!s || s.length < 16) throw new Error('AI_KEY_SECRET is not set')
  return createHash('sha256').update(`client-package-access:${s}`).digest()
}

const hmac = (text: string) => createHmac('sha256', secret()).update(text).digest('hex')
const codeHash = (packageId: string, code: string) => hmac(`code:${packageId}:${code}`)

/** "p•••@acme.com": enough for the client to recognize their address, not enough to harvest it */
export function maskEmail(email: string): string {
  const [user, domain] = email.split('@')
  if (!domain) return '•••'
  return `${user.slice(0, Math.min(2, Math.max(1, user.length - 1)))}•••@${domain}`
}

async function logEvent(packageId: string, kind: 'code_sent' | 'code_failed' | 'unlocked', headers: Headers, detail?: string) {
  const who = requestFingerprint(headers)
  await db.insert(clientPackageEvents).values({ packageId, kind, ip: who.ip, userAgent: who.userAgent, detail: detail ?? null })
    .catch(e => console.error('[client-package] could not log', kind, e))
}

export type SendResult = 'sent' | 'no_recipient' | 'too_soon' | 'too_many' | 'failed'

/** Email a new code to one of the package's recipients (by its place in the list) */
export async function sendAccessCode(pkg: PackageRow, firmName: string, recipientIndex: number, headers: Headers): Promise<SendResult> {
  const email = pkg.recipients[recipientIndex]
  if (!email) return 'no_recipient'

  const now = Date.now()
  const [{ recent, today }] = await db
    .select({
      // A raw Date can't be sent in a sql template with postgres-js (it throws); pass it as text
      recent: sql<number>`count(*) filter (where ${clientPackageCodes.createdAt} > ${new Date(now - RESEND_GAP_MS).toISOString()}::timestamptz)::int`,
      today: sql<number>`count(*)::int`,
    })
    .from(clientPackageCodes)
    .where(and(eq(clientPackageCodes.packageId, pkg.id), gt(clientPackageCodes.createdAt, new Date(now - 24 * 3600 * 1000))))
  if (recent > 0) return 'too_soon'
  if (today >= MAX_CODES_PER_DAY) return 'too_many'

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  // Earlier codes stop working: only the newest one is ever live
  await db.update(clientPackageCodes).set({ usedAt: new Date() })
    .where(and(eq(clientPackageCodes.packageId, pkg.id), isNull(clientPackageCodes.usedAt)))
  await db.insert(clientPackageCodes).values({
    packageId: pkg.id, email, codeHash: codeHash(pkg.id, code), expiresAt: new Date(now + CODE_TTL_MS),
  })

  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`
  const sent = await sendEmail({
    to: [email],
    subject: `${spaced} is your code for your data package from ${firmName}`,
    text: [
      `Your code to open the data package ${firmName} prepared for ${pkg.clientName} is:`,
      '',
      `    ${spaced}`,
      '',
      'It works for 15 minutes. If you didn’t ask for it, you can ignore this email.',
    ].join('\n'),
    html: `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;max-width:560px">`
      + `<p>Your code to open the data package ${escapeHtml(firmName)} prepared for ${escapeHtml(pkg.clientName)} is:</p>`
      + `<p style="font-size:28px;font-weight:700;letter-spacing:4px;font-family:ui-monospace,Menlo,Consolas,monospace">${spaced}</p>`
      + `<p style="color:#6b7280;font-size:13px">It works for 15 minutes. If you didn’t ask for it, you can ignore this email.</p></div>`,
  })
  if (!sent) return 'failed'
  await logEvent(pkg.id, 'code_sent', headers, email)
  return 'sent'
}

export type CheckResult = 'ok' | 'wrong' | 'expired'

/** Check a typed code against the package's live code; a right one is used up */
export async function checkAccessCode(pkg: PackageRow, typed: string, headers: Headers): Promise<CheckResult> {
  const code = typed.replace(/\D/g, '')
  const [live] = await db.select().from(clientPackageCodes)
    .where(and(
      eq(clientPackageCodes.packageId, pkg.id),
      isNull(clientPackageCodes.usedAt),
      gt(clientPackageCodes.expiresAt, new Date()),
      lt(clientPackageCodes.attempts, MAX_ATTEMPTS),
    ))
    .orderBy(desc(clientPackageCodes.createdAt))
    .limit(1)
  if (!live) return 'expired'

  const want = Buffer.from(live.codeHash, 'hex')
  const got = Buffer.from(codeHash(pkg.id, code), 'hex')
  if (code.length === 6 && want.length === got.length && timingSafeEqual(want, got)) {
    await db.update(clientPackageCodes).set({ usedAt: new Date() }).where(eq(clientPackageCodes.id, live.id))
    await logEvent(pkg.id, 'unlocked', headers, live.email)
    return 'ok'
  }
  await db.update(clientPackageCodes).set({ attempts: sql`${clientPackageCodes.attempts} + 1` }).where(eq(clientPackageCodes.id, live.id))
  await logEvent(pkg.id, 'code_failed', headers)
  return live.attempts + 1 >= MAX_ATTEMPTS ? 'expired' : 'wrong'
}

// ---------- The access cookie ----------

/** One cookie per package, sent only to that package's pages */
export const accessCookieName = (packageId: string) => `pkg_${packageId.replace(/-/g, '')}`
export const accessCookiePath = (token: string) => `/package/${token}`

export function accessCookieValue(packageId: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + ACCESS_TTL_SECONDS
  return `${exp}.${hmac(`access:${packageId}:${exp}`)}`
}

/** Whether the cookie proves a code was entered for this package, and hasn't run out */
export function hasAccess(packageId: string, value: string | undefined, now = Date.now()): boolean {
  if (!value) return false
  const [exp, sig] = value.split('.')
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) * 1000 < now) return false
  try {
    const want = Buffer.from(hmac(`access:${packageId}:${exp}`), 'hex')
    const got = Buffer.from(sig, 'hex')
    return want.length === got.length && timingSafeEqual(want, got)
  } catch {
    return false
  }
}
