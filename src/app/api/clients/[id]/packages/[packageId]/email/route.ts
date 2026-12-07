import { NextRequest, NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { clientPackages } from '@/lib/db/schema'
import { notFoundResponse } from '@/lib/tenancy'
import { getAppOrigin } from '@/lib/app-url'
import { emailPackageLink, packageLink, packageState, packageToken } from '@/lib/client-packages-server'

// Email a ready package's link to the client's people, account admins only. Replies go to the admin.

type Ctx = { params: Promise<{ id: string; packageId: string }> }

const bodySchema = z.object({
  to: z.array(z.string().trim().toLowerCase().email('One of the addresses isn’t a valid email.')).min(1, 'Choose who to email.').max(10, 'Up to 10 people at a time.'),
})

export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi({ teamAdmin: true, allowUnentitled: true })
  if (!auth.ok) return auth.res
  const { ctx } = auth
  const { id, packageId } = await params

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Choose who to email.' }, { status: 400 })
  if (!z.string().uuid().safeParse(packageId).success) return notFoundResponse()

  const [row] = await db.select().from(clientPackages)
    .where(and(eq(clientPackages.id, packageId), eq(clientPackages.accountId, ctx.account.id), eq(clientPackages.clientId, id)))
    .limit(1)
  if (!row) return notFoundResponse()
  if (packageState(row) !== 'ready') return NextResponse.json({ error: 'This link no longer works, so it can’t be sent.' }, { status: 409 })
  const token = packageToken(row)
  if (!token) return NextResponse.json({ error: 'This link can’t be read any more. Make a new package.' }, { status: 409 })

  const sent = await emailPackageLink({
    pkg: row,
    firmName: ctx.account.name,
    link: packageLink(getAppOrigin(req.nextUrl.origin), token),
    to: [...new Set(parsed.data.to)],
    replyTo: ctx.user.email,
  })
  if (!sent) return NextResponse.json({ error: 'The email couldn’t be sent. Copy the link and send it yourself.' }, { status: 502 })
  return NextResponse.json({ ok: true })
}
