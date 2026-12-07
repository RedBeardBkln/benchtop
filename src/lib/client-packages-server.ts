import { createHash, randomBytes } from 'node:crypto'
import { after } from 'next/server'
import { and, asc, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm'
import { db } from '@/lib/db'
import { accounts, clientPackageEvents, clientPackages } from '@/lib/db/schema'
import { getAuthEmails, getSupabaseAdmin } from '@/lib/supabase/admin'
import { decryptApiKey, encryptApiKey } from '@/lib/ai/key-crypto'
import { escapeHtml, sendEmail } from '@/lib/email'
import type { PackageContents } from '@/lib/export/client-scope'

// Client data packages (see db/schema/client-packages.ts): a zip handed to a client through a private
// link. The zip lives in a private bucket only the server reads; the link page and the download are
// public but need the link's token plus a one-time code emailed to the addresses the link was sent to
// (lib/package-access-server.ts), and every view, code and download is logged for the firm.

export const PACKAGE_BUCKET = 'client-packages'

/** How long a link can be set to last, in days; the first is the default */
export const PACKAGE_EXPIRY_DAYS = [30, 7, 14, 90] as const

export type PackageRow = typeof clientPackages.$inferSelect

export const hashPackageToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** A new link token, and what's stored for it */
export function newPackageToken() {
  const token = randomBytes(24).toString('base64url')
  return { token, tokenHash: hashPackageToken(token), tokenCiphertext: encryptApiKey(token) }
}

export const packageLink = (origin: string, token: string) => `${origin}/package/${token}`

/** The link again, for admins to copy; null if it can't be read (the encryption secret changed) */
export function packageToken(row: Pick<PackageRow, 'tokenCiphertext'>): string | null {
  try {
    return decryptApiKey(row.tokenCiphertext)
  } catch {
    return null
  }
}

export async function ensurePackageBucket() {
  const admin = getSupabaseAdmin()
  const { data } = await admin.storage.getBucket(PACKAGE_BUCKET)
  if (data) return
  const { error } = await admin.storage.createBucket(PACKAGE_BUCKET, { public: false })
  if (error && !/exist|duplicate/i.test(error.message)) throw new Error(`Could not set up package storage: ${error.message}`)
}

export type PackageState = 'ready' | 'building' | 'expired' | 'revoked'

export function packageState(p: Pick<PackageRow, 'status' | 'revokedAt' | 'expiresAt'>, now = new Date()): PackageState {
  if (p.revokedAt) return 'revoked'
  if (p.expiresAt <= now) return 'expired'
  return p.status === 'ready' ? 'ready' : 'building'
}

/** The package behind a link, with the firm's name and logo for the download page; null for an unknown link */
export async function lookupPackage(token: string) {
  if (!token || token.length > 100) return null
  const [row] = await db
    .select({ pkg: clientPackages, firmName: accounts.name, logoPath: accounts.logoPath })
    .from(clientPackages)
    .innerJoin(accounts, eq(clientPackages.accountId, accounts.id))
    .where(eq(clientPackages.tokenHash, hashPackageToken(token)))
    .limit(1)
  return row ? { ...row, state: packageState(row.pkg) } : null
}

/** Who opened the link, as far as the request says */
export function requestFingerprint(headers: Headers) {
  const ip = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || null
  return { ip: ip?.slice(0, 64) ?? null, userAgent: headers.get('user-agent')?.slice(0, 500) ?? null }
}

/** Log a view or download; the first download also emails whoever made the package. Runs after the response. */
export function recordPackageEvent(pkg: PackageRow, firmName: string, kind: 'viewed' | 'downloaded', headers: Headers) {
  const who = requestFingerprint(headers)
  after(async () => {
    try {
      const earlier = kind === 'downloaded'
        ? await db.select({ id: clientPackageEvents.id }).from(clientPackageEvents)
            .where(and(eq(clientPackageEvents.packageId, pkg.id), eq(clientPackageEvents.kind, 'downloaded'))).limit(1)
        : []
      await db.insert(clientPackageEvents).values({ packageId: pkg.id, kind, ip: who.ip, userAgent: who.userAgent })
      if (kind === 'downloaded' && earlier.length === 0) await notifyFirstDownload(pkg, firmName)
    } catch (e) {
      console.error('[client-package] could not log the', kind, e)
    }
  })
}

async function notifyFirstDownload(pkg: PackageRow, firmName: string) {
  const to = (await getAuthEmails([pkg.createdBy]).catch(() => new Map<string, string>())).get(pkg.createdBy)
  if (!to) return
  const origin = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '') ?? ''
  const page = `${origin}/clients/${pkg.clientId}`
  const subject = `${pkg.clientName} downloaded their data package`
  const text = [
    `${pkg.clientName} downloaded the data package ${firmName} prepared for them on ${pkg.createdAt.toUTCString()}.`,
    '',
    `Every view and download is listed on the client's page: ${page}`,
  ].join('\n')
  await sendEmail({
    to: [to],
    subject,
    text,
    html: `<p>${escapeHtml(pkg.clientName)} downloaded the data package ${escapeHtml(firmName)} prepared for them on ${escapeHtml(pkg.createdAt.toUTCString())}.</p>`
      + `<p>Every view and download is listed on <a href="${escapeHtml(page)}">the client's page</a>.</p>`,
  })
}

/** Email the link to the client's people; true if it went */
export async function emailPackageLink(opts: {
  pkg: PackageRow; firmName: string; link: string; to: string[]; replyTo?: string | null
}): Promise<boolean> {
  const { pkg, firmName, link, to, replyTo } = opts
  const expires = pkg.expiresAt.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })
  const subject = `Your data package from ${firmName}`
  const text = [
    `${firmName} has prepared a package of your data for ${pkg.clientName}: your projects and formulations, with their process steps and nutrition, the ingredients and suppliers they use, and related documents.`,
    ...(pkg.message ? ['', pkg.message] : []),
    '',
    `Download it here: ${link}`,
    '',
    `To keep it private, the page asks for a code, which we'll email to this address when you open it. The link works until ${expires}.`,
  ].join('\n')
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;max-width:560px">`
    + `<p>${escapeHtml(firmName)} has prepared a package of your data for ${escapeHtml(pkg.clientName)}: your projects and formulations, with their process steps and nutrition, the ingredients and suppliers they use, and related documents.</p>`
    + (pkg.message ? `<p style="white-space:pre-wrap;border-left:3px solid #d1d5db;padding-left:12px;color:#374151">${escapeHtml(pkg.message)}</p>` : '')
    + `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">View and download your data</a></p>`
    + `<p style="color:#6b7280;font-size:13px">To keep it private, the page asks for a code, which we'll email to this address when you open it. The link works until ${escapeHtml(expires)}. If the button doesn't work, paste this into your browser: ${escapeHtml(link)}</p></div>`
  const sent = await sendEmail({ to, subject, text, html, replyTo: replyTo ?? undefined })
  if (sent) {
    await db.insert(clientPackageEvents).values({ packageId: pkg.id, kind: 'emailed', detail: to.join(', ') })
    // Only these addresses can be sent the code that opens the package
    const recipients = [...new Set([...pkg.recipients, ...to.map(e => e.trim().toLowerCase())])]
    await db.update(clientPackages).set({ recipients }).where(eq(clientPackages.id, pkg.id))
  }
  return sent
}

/** Remove a package's stored zip (kept records and log stay) */
export async function removePackageFile(pkg: Pick<PackageRow, 'id' | 'storagePath'>) {
  const { error } = await getSupabaseAdmin().storage.from(PACKAGE_BUCKET).remove([pkg.storagePath])
  if (error && !/not found/i.test(error.message)) throw error
  await db.update(clientPackages).set({ fileRemovedAt: new Date() }).where(eq(clientPackages.id, pkg.id))
}

/**
 * Remove the zips of an account's packages that can't be downloaded any more: expired, or never finished
 * after a day. Their records and access logs stay.
 */
export async function sweepPackages(accountId: string) {
  const now = new Date()
  const stale = await db
    .select({ id: clientPackages.id, storagePath: clientPackages.storagePath })
    .from(clientPackages)
    .where(and(
      eq(clientPackages.accountId, accountId),
      isNull(clientPackages.fileRemovedAt),
      or(
        lt(clientPackages.expiresAt, now),
        and(eq(clientPackages.status, 'building'), lt(clientPackages.createdAt, new Date(now.getTime() - 24 * 3600 * 1000))),
      ),
    ))
  for (const p of stale) await removePackageFile(p).catch(e => console.warn('[client-package] sweep', e))
}

/** Remove every stored zip of these packages (deleting a client or the account) */
export async function removePackageFiles(rows: Array<Pick<PackageRow, 'storagePath'>>) {
  if (!rows.length) return
  const { error } = await getSupabaseAdmin().storage.from(PACKAGE_BUCKET).remove(rows.map(r => r.storagePath))
  if (error && !/not found/i.test(error.message)) throw error
}

export type PackageEvent = { kind: string; at: Date; ip: string | null; userAgent: string | null; detail: string | null }

/** A client's packages, newest first, each with its access log (oldest first) */
export async function listClientPackages(accountId: string, clientId: string) {
  const rows = await db
    .select()
    .from(clientPackages)
    .where(and(eq(clientPackages.accountId, accountId), eq(clientPackages.clientId, clientId)))
    .orderBy(desc(clientPackages.createdAt))
  const events = rows.length
    ? await db.select().from(clientPackageEvents)
        .where(inArray(clientPackageEvents.packageId, rows.map(r => r.id)))
        .orderBy(asc(clientPackageEvents.at))
    : []
  const creators = await getAuthEmails([...new Set(rows.map(r => r.createdBy))]).catch(() => new Map<string, string>())
  return rows.map(r => ({
    row: r,
    createdByEmail: creators.get(r.createdBy) ?? null,
    events: events.filter(e => e.packageId === r.id).map(({ kind, at, ip, userAgent, detail }): PackageEvent => ({ kind, at, ip, userAgent, detail })),
  }))
}

export type { PackageContents }

/** Remove every stored package zip of an account (account deletion), page by page */
export async function clearPackageFiles(accountId: string) {
  const storage = getSupabaseAdmin().storage.from(PACKAGE_BUCKET)
  for (;;) {
    const { data: files, error } = await storage.list(accountId, { limit: 1000 })
    if (error) {
      // No bucket yet means nothing was ever packaged
      if (/not found/i.test(error.message)) return
      throw error
    }
    if (!files?.length) return
    const { error: removeError } = await storage.remove(files.map(f => `${accountId}/${f.name}`))
    if (removeError) throw removeError
    if (files.length < 1000) return
  }
}
