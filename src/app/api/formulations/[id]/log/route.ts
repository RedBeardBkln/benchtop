import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { getOwnedFormulation, notFoundResponse } from '@/lib/tenancy'
import { loadFormulationLog } from '@/lib/formulation-log-server'

type Ctx = { params: Promise<{ id: string }> }

// The change log of a formulation, across every iteration, newest first (lib/formulation-log.ts).
// Anyone who can see the formulation can read it.
export async function GET(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  const formulation = await getOwnedFormulation(ctx, id)
  if (!formulation) return notFoundResponse()

  const entries = await loadFormulationLog(ctx.account.id, formulation.familyId)
  return NextResponse.json({ entries })
}
