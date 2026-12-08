import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { clientContacts, clientPackages, clients, projects, timeEntries } from '@/lib/db/schema'
import { removePackageFiles } from '@/lib/client-packages-server'
import { and, asc, desc, eq } from 'drizzle-orm'
import { clientPatchSchema, normalizeClientFields } from '@/lib/client-schemas'
import {
  clientNameTakenResponse, getOwnedClient, isDuplicateNameError, loadClientForChange, propagateClientRename,
} from '@/lib/clients-server'
import { canEditClient, canManageClients, isTeamAdmin } from '@/lib/team-access'
import { notFoundResponse, visibleProjects } from '@/lib/tenancy'
import { clientLogoUrl, isAccountLogoPath } from '@/lib/logo'
import { removeLogo } from '@/lib/logo-server'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  const client = await getOwnedClient(ctx.account.id, id)
  if (!client) return notFoundResponse()

  const [contacts, linked] = await Promise.all([
    db.select().from(clientContacts).where(eq(clientContacts.clientId, id))
      .orderBy(asc(clientContacts.position), asc(clientContacts.createdAt)),
    db.select({ id: projects.id, name: projects.name, client: projects.client, status: projects.status, updatedAt: projects.updatedAt })
      .from(projects)
      .where(and(eq(projects.accountId, ctx.account.id), eq(projects.clientId, id)))
      .orderBy(desc(projects.updatedAt)),
  ])

  const { logoPath, ...fields } = client
  return NextResponse.json({
    ...fields,
    // Shown top left on documents made for the client
    logoUrl: isAccountLogoPath(ctx.account.id, logoPath) ? clientLogoUrl(id, logoPath) : null,
    contacts,
    // Members see only the projects they have access to
    projects: visibleProjects(ctx, linked).map(({ client: _client, ...p }) => p),
    // Whether any project is linked, seen or not: a client with projects can't be deleted
    hasProjects: linked.length > 0,
    canEdit: canEditClient(ctx.access, client, ctx.user.id),
    canManage: canManageClients(ctx.access),
    // Account admins can hand the client their data (client data packages)
    canPackage: isTeamAdmin(ctx.role),
  })
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  const loaded = await loadClientForChange(ctx, id, 'edit')
  if (!loaded.ok) return loaded.res
  const existing = loaded.client

  const parsed = clientPatchSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid client' }, { status: 400 })
  }
  const updates = normalizeClientFields(parsed.data)

  try {
    const row = await db.transaction(async tx => {
      const [updated] = await tx
        .update(clients)
        .set({ ...updates, updatedAt: new Date() })
        .where(and(eq(clients.id, id), eq(clients.accountId, ctx.account.id)))
        .returning()
      if (updates.name !== undefined) {
        await propagateClientRename(tx, ctx.account.id, id, existing.name, updated.name)
      }
      return updated
    })
    return NextResponse.json(row)
  } catch (err) {
    if (isDuplicateNameError(err)) {
      return clientNameTakenResponse(ctx.account.id, updates.name)
    }
    throw err
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  const loaded = await loadClientForChange(ctx, id, 'manage')
  if (!loaded.ok) return loaded.res

  // Unlinking would silently change which team members can see those projects, so it's refused
  const [linked] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.accountId, ctx.account.id), eq(projects.clientId, id)))
    .limit(1)
  if (linked) {
    return NextResponse.json(
      { error: 'This client still has projects. Move them to another client first.' },
      { status: 409 },
    )
  }

  // Logged time is billing history, so it's never deleted along with the client
  const [logged] = await db
    .select({ id: timeEntries.id })
    .from(timeEntries)
    .where(and(eq(timeEntries.accountId, ctx.account.id), eq(timeEntries.clientId, id)))
    .limit(1)
  if (logged) {
    return NextResponse.json(
      { error: 'This client has logged time, so it can’t be deleted. Archive it instead.' },
      { status: 409 },
    )
  }

  // Its data packages go with it: their records cascade, and the stored zips are removed here
  const packages = await db.select({ storagePath: clientPackages.storagePath }).from(clientPackages)
    .where(and(eq(clientPackages.accountId, ctx.account.id), eq(clientPackages.clientId, id)))
  await db.delete(clients).where(and(eq(clients.id, id), eq(clients.accountId, ctx.account.id)))
  await removePackageFiles(packages).catch(e => console.error('[client-package] could not remove files of a deleted client', e))
  if (isAccountLogoPath(ctx.account.id, loaded.client.logoPath)) {
    await removeLogo(loaded.client.logoPath).catch(e => console.error('[logo] could not remove a deleted client’s logo', e))
  }
  return new NextResponse(null, { status: 204 })
}
