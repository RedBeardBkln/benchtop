import { NextRequest, NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { clientPackages } from '@/lib/db/schema'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { notFoundResponse } from '@/lib/tenancy'
import { PACKAGE_BUCKET, packageState, removePackageFile } from '@/lib/client-packages-server'

// One client data package, account admins only:
//   PATCH  { finish: true }  the browser has uploaded the zip with its Nutrition Facts panels: it's ready
//   DELETE                   turn the link off now and remove the stored zip (the access log stays)

type Ctx = { params: Promise<{ id: string; packageId: string }> }

async function loadPackage(accountId: string, clientId: string, packageId: string) {
  if (!z.string().uuid().safeParse(packageId).success) return null
  const [row] = await db.select().from(clientPackages)
    .where(and(eq(clientPackages.id, packageId), eq(clientPackages.accountId, accountId), eq(clientPackages.clientId, clientId)))
    .limit(1)
  return row ?? null
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi({ teamAdmin: true, allowUnentitled: true })
  if (!auth.ok) return auth.res
  const { id, packageId } = await params
  const body = z.object({ finish: z.literal(true) }).safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })

  const row = await loadPackage(auth.ctx.account.id, id, packageId)
  if (!row) return notFoundResponse()
  if (packageState(row) !== 'building') return NextResponse.json({ error: 'This package is already finished.' }, { status: 409 })

  // The size as stored, not as the browser says
  const folder = row.storagePath.slice(0, row.storagePath.lastIndexOf('/'))
  const name = row.storagePath.slice(row.storagePath.lastIndexOf('/') + 1)
  const { data: files } = await getSupabaseAdmin().storage.from(PACKAGE_BUCKET).list(folder, { search: name, limit: 1 })
  const size = (files?.find(f => f.name === name)?.metadata as { size?: number } | undefined)?.size

  await db.update(clientPackages)
    .set({ status: 'ready', readyAt: new Date(), ...(size ? { bytes: size } : {}) })
    .where(eq(clientPackages.id, row.id))
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi({ teamAdmin: true, allowUnentitled: true })
  if (!auth.ok) return auth.res
  const { id, packageId } = await params
  const row = await loadPackage(auth.ctx.account.id, id, packageId)
  if (!row) return notFoundResponse()

  if (!row.revokedAt) await db.update(clientPackages).set({ revokedAt: new Date() }).where(eq(clientPackages.id, row.id))
  if (!row.fileRemovedAt) {
    await removePackageFile(row).catch(e => console.error('[client-package] could not remove a revoked package’s file', e))
  }
  return new NextResponse(null, { status: 204 })
}
