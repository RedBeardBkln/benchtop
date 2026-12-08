import { NextRequest, NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { clients } from '@/lib/db/schema'
import { getOwnedClient, loadClientForChange } from '@/lib/clients-server'
import { AdminNotConfiguredError } from '@/lib/supabase/admin'
import { isAccountLogoPath, LOGO_MAX_BYTES, logoContentType, newClientLogoPath, sniffLogoType } from '@/lib/logo'
import { readLogo, removeLogo, storeLogo } from '@/lib/logo-server'

// A client's logo (see lib/logo), shown top left on documents made for the client: Sous Chef's
// documents and client data packages.
//   GET     the image (anyone in the account who can open the client)
//   POST    upload or replace it, as multipart form data under "file" (people who can edit the client)
//   DELETE  remove it

type Ctx = { params: Promise<{ id: string }> }

const storageError = () => NextResponse.json({ error: 'File storage is not configured' }, { status: 503 })

export async function GET(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi({ allowUnentitled: true })
  if (!auth.ok) return auth.res
  const { ctx } = auth
  const client = await getOwnedClient(ctx.account.id, (await params).id)
  const path = client?.logoPath
  const type = path ? logoContentType(path) : null
  if (!client || !isAccountLogoPath(ctx.account.id, path) || !type) return NextResponse.json({ error: 'No logo' }, { status: 404 })

  let bytes: Buffer | null
  try {
    bytes = await readLogo(path)
  } catch (err) {
    if (err instanceof AdminNotConfiguredError) return storageError()
    throw err
  }
  if (!bytes) return NextResponse.json({ error: 'No logo' }, { status: 404 })
  return new NextResponse(new Uint8Array(bytes), {
    headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  })
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth
  const id = (await params).id
  const loaded = await loadClientForChange(ctx, id, 'edit')
  if (!loaded.ok) return loaded.res

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file provided' }, { status: 400 })
  if (file.size > LOGO_MAX_BYTES) return NextResponse.json({ error: 'The logo must be 2 MB or smaller' }, { status: 413 })
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = sniffLogoType(bytes)
  if (!type) return NextResponse.json({ error: 'Use a PNG, JPEG or WEBP image' }, { status: 422 })

  const path = newClientLogoPath(ctx.account.id, id, type)
  try {
    const error = await storeLogo(path, bytes, type)
    if (error) {
      console.error('[logo] client upload failed:', error.message)
      return NextResponse.json({ error: 'Could not save the logo' }, { status: 502 })
    }
  } catch (err) {
    if (err instanceof AdminNotConfiguredError) return storageError()
    throw err
  }

  await db.update(clients).set({ logoPath: path, updatedAt: new Date() })
    .where(and(eq(clients.id, id), eq(clients.accountId, ctx.account.id)))
  const previous = loaded.client.logoPath
  if (isAccountLogoPath(ctx.account.id, previous) && previous !== path) await removeLogo(previous)
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth
  const id = (await params).id
  const loaded = await loadClientForChange(ctx, id, 'edit')
  if (!loaded.ok) return loaded.res
  const previous = loaded.client.logoPath
  if (!previous) return NextResponse.json({ ok: true })

  await db.update(clients).set({ logoPath: null, updatedAt: new Date() })
    .where(and(eq(clients.id, id), eq(clients.accountId, ctx.account.id)))
  try {
    if (isAccountLogoPath(ctx.account.id, previous)) await removeLogo(previous)
  } catch (err) {
    if (!(err instanceof AdminNotConfiguredError)) throw err
  }
  return NextResponse.json({ ok: true })
}
