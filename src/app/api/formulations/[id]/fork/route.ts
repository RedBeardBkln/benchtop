import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { loadFormulationForEdit } from '@/lib/tenancy'
import { duplicateFormulation } from '@/lib/duplicate-formulation'
import { z } from 'zod'
import { logFormulationChange } from '@/lib/formulation-log-server'

type Ctx = { params: Promise<{ id: string }> }

const bodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255),
})

// "New Formulation": copies this formulation into a separate formulation (own family) at v1.
// For a new iteration of the same formulation, see ../iterate.
export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, { status: 400 })
  }

  const { id } = await params
  const loaded = await loadFormulationForEdit(ctx, id)
  if (!loaded.ok) return loaded.res
  const source = loaded.formulation

  const { name } = parsed.data
  if (name.toLowerCase() === source.name.trim().toLowerCase()) {
    return NextResponse.json({ error: 'Give the new formulation a different name' }, { status: 400 })
  }

  const created = await duplicateFormulation(source, { kind: 'formulation', name })
  await Promise.all([
    logFormulationChange(ctx, created.id, { action: 'created', summary: 'Created the formulation', details: [`Copied from “${source.name}” v${source.version}`] }),
    logFormulationChange(ctx, source.id, { action: 'fork', summary: 'Copied this into a new formulation', details: [`New formulation: “${name}”`] }),
  ])
  return NextResponse.json(created, { status: 201 })
}
