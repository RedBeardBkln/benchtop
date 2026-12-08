import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { clientPackages } from '@/lib/db/schema'
import { DOCS_BUCKET, getSupabaseAdmin } from '@/lib/supabase/admin'
import { getOwnedClient } from '@/lib/clients-server'
import { notFoundResponse } from '@/lib/tenancy'
import { getAppOrigin } from '@/lib/app-url'
import { loadExportData } from '@/lib/export/data'
import { makeClock } from '@/lib/export/build'
import { buildExportArchive } from '@/lib/export/archive'
import { buildDocBranding } from '@/lib/export/branding-server'
import { packageContents, scopeToClient } from '@/lib/export/client-scope'
import { EXPORT_CATEGORIES, PACKAGE_CATEGORY_KEYS, packageExportChoices, type PackageChoices } from '@/lib/export/model'
import {
  PACKAGE_BUCKET, PACKAGE_EXPIRY_DAYS, ensurePackageBucket, listClientPackages, newPackageToken, packageLink,
  packageState, packageToken, sweepPackages,
} from '@/lib/client-packages-server'

// Client data packages (lib/client-packages-server.ts), account admins only:
//   GET   this client's packages, with their links and access logs
//   POST  build a new one. The zip is stored privately; when it should have Nutrition Facts panels, the
//         browser draws them, adds them and uploads the finished zip (see [packageId] PATCH), as the
//         account export does. Works without an active subscription: the data is the client's.

export const runtime = 'nodejs'
export const maxDuration = 300

type Ctx = { params: Promise<{ id: string }> }

const URL_SECONDS = 600

const choicesSchema = z.object(Object.fromEntries(
  PACKAGE_CATEGORY_KEYS.map(k => [k, z.enum(EXPORT_CATEGORIES[k].options as unknown as [string, ...string[]])]),
)) as unknown as z.ZodType<PackageChoices>

const createSchema = z.object({
  choices: choicesSchema,
  includeCosts: z.boolean().default(false),
  expiresInDays: z.number().int().refine(n => (PACKAGE_EXPIRY_DAYS as readonly number[]).includes(n), 'Choose how long the link works.'),
  message: z.string().trim().max(2000).optional(),
  timeZone: z.string().max(64).optional(),
})

export async function GET(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi({ teamAdmin: true, allowUnentitled: true })
  if (!auth.ok) return auth.res
  const { ctx } = auth
  const { id } = await params
  if (!(await getOwnedClient(ctx.account.id, id))) return notFoundResponse()

  await sweepPackages(ctx.account.id).catch(e => console.warn('[client-package] sweep failed', e))
  const origin = getAppOrigin(req.nextUrl.origin)
  const list = await listClientPackages(ctx.account.id, id)
  return NextResponse.json(list.map(({ row, createdByEmail, events }) => {
    const state = packageState(row)
    const token = state === 'ready' ? packageToken(row) : null
    return {
      id: row.id,
      state,
      createdAt: row.createdAt,
      createdByEmail,
      expiresAt: row.expiresAt,
      revokedAt: row.revokedAt,
      bytes: row.bytes,
      fileName: row.fileName,
      message: row.message,
      // The addresses that can be sent the code that opens it
      recipients: row.recipients,
      options: row.options,
      contents: row.contents,
      link: token ? packageLink(origin, token) : null,
      events,
    }
  }))
}

/** Shown to the admin: the problem in plain words, never a raw database or storage message */
class PackageError extends Error {}

export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi({ teamAdmin: true, allowUnentitled: true })
  if (!auth.ok) return auth.res
  const { ctx } = auth
  const { id } = await params

  const parsed = createSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the package options.' }, { status: 400 })
  const { choices, includeCosts, expiresInDays, message, timeZone } = parsed.data
  if (PACKAGE_CATEGORY_KEYS.every(k => choices[k] === 'skip')) {
    return NextResponse.json({ error: 'Every part is skipped: choose at least one to include.' }, { status: 400 })
  }

  const owned = await getOwnedClient(ctx.account.id, id)
  if (!owned) return notFoundResponse()

  try {
    const admin = getSupabaseAdmin()
    await ensurePackageBucket()
    await sweepPackages(ctx.account.id).catch(e => console.warn('[client-package] sweep failed', e))

    const all = await loadExportData(ctx)
    const client = all.clients.find(c => c.id === id)
    if (!client) return notFoundResponse()
    const data = scopeToClient(all, client, { firmName: ctx.account.name, includeCosts })
    if (data.projects.length === 0) {
      return NextResponse.json({ error: `${client.name} has no projects, so there’s nothing to package yet.` }, { status: 400 })
    }

    const clock = makeClock(timeZone ?? ctx.profile?.timezone ?? undefined)
    // Every file carries the letterhead (the client's logo, the firm's logo and details) and Benchtop's footer
    const branding = await buildDocBranding({
      accountId: ctx.account.id,
      accountName: ctx.account.name,
      teamLogoPath: ctx.account.logoPath,
      profile: ctx.profile,
      email: ctx.user.email,
      client: { name: owned.name, logoPath: owned.logoPath },
    })
    const archive = await buildExportArchive({
      data,
      branding,
      choices: packageExportChoices(choices),
      clock,
      dateStamp: clock.wall(data.generatedAt)!.toISOString().slice(0, 10),
      // Only this client's ingredients' documents reach here (scopeToClient keeps only those ingredients)
      fetchDoc: async path => {
        const { data: blob, error } = await admin.storage.from(DOCS_BUCKET).download(path)
        return error || !blob ? null : new Uint8Array(await blob.arrayBuffer())
      },
    })

    const packageId = crypto.randomUUID()
    const storagePath = `${ctx.account.id}/${packageId}.zip`
    const storage = admin.storage.from(PACKAGE_BUCKET)
    const { error: uploadError } = await storage.upload(storagePath, archive.bytes, { contentType: 'application/zip', upsert: false })
    if (uploadError) throw new PackageError(`Could not store the package (${uploadError.message})`)

    const needsPanels = archive.panels.length > 0
    const { token, tokenHash, tokenCiphertext } = newPackageToken()
    const now = new Date()
    await db.insert(clientPackages).values({
      id: packageId,
      accountId: ctx.account.id,
      clientId: id,
      createdBy: ctx.user.id,
      tokenHash,
      tokenCiphertext,
      status: needsPanels ? 'building' : 'ready',
      clientName: client.name,
      message: message || null,
      options: { choices, includeCosts },
      contents: { ...packageContents(data), panels: archive.panels.length, summary: archive.summary },
      storagePath,
      fileName: archive.fileName,
      bytes: archive.bytes.length,
      expiresAt: new Date(now.getTime() + expiresInDays * 24 * 3600 * 1000),
      readyAt: needsPanels ? null : now,
    })

    const link = packageLink(getAppOrigin(req.nextUrl.origin), token)
    if (!needsPanels) return NextResponse.json({ id: packageId, link, panels: null })

    // The browser draws the panels into the zip and uploads it back over the stored one
    const [{ data: download, error: downloadError }, { data: upload, error: signUploadError }] = await Promise.all([
      storage.createSignedUrl(storagePath, URL_SECONDS),
      storage.createSignedUploadUrl(storagePath, { upsert: true }),
    ])
    if (downloadError || !download || signUploadError || !upload) {
      throw new PackageError(`Could not prepare the Nutrition Facts panels (${(downloadError ?? signUploadError)?.message ?? 'no URL'})`)
    }
    return NextResponse.json({
      id: packageId,
      link,
      panels: {
        format: choices.nfp,
        jobs: archive.panels,
        root: archive.root,
        downloadUrl: download.signedUrl,
        upload: { path: storagePath, token: upload.token },
      },
    })
  } catch (e) {
    console.error('[client-package]', e)
    const msg = e instanceof PackageError ? e.message.replace(/ \(.*\)$/, '.') : 'The package couldn’t be made. Try again, or contact support if it keeps happening.'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
