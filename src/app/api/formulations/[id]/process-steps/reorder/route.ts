import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { processSteps } from '@/lib/db/schema'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { loadFormulationForEdit } from '@/lib/tenancy'
import { describeStepReorder } from '@/lib/formulation-log'
import { logFormulationChange } from '@/lib/formulation-log-server'

type Ctx = { params: Promise<{ id: string }> }

const bodySchema = z.object({
  order: z.array(z.string().uuid()).min(1),
})

export async function PUT(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const loaded = await loadFormulationForEdit(ctx, id)
  if (!loaded.ok) return loaded.res

  const { order } = parsed.data
  const before = await db
    .select({ id: processSteps.id, stepNo: processSteps.stepNo, instruction: processSteps.instruction })
    .from(processSteps)
    .where(eq(processSteps.formulationId, id))

  await db.transaction(async (tx) => {
    // Two passes avoid transient step_no collisions if the DB enforces uniqueness later
    for (let i = 0; i < order.length; i++) {
      await tx
        .update(processSteps)
        .set({ stepNo: -(i + 1) })
        .where(and(eq(processSteps.id, order[i]), eq(processSteps.formulationId, id)))
    }
    for (let i = 0; i < order.length; i++) {
      await tx
        .update(processSteps)
        .set({ stepNo: i + 1 })
        .where(and(eq(processSteps.id, order[i]), eq(processSteps.formulationId, id)))
    }
  })

  const steps = await db
    .select()
    .from(processSteps)
    .where(eq(processSteps.formulationId, id))
    .orderBy(processSteps.stepNo)

  const moved = describeStepReorder(before, order)
  if (moved.length > 0) {
    await logFormulationChange(ctx, id, { action: 'step', summary: 'Reordered the process steps', details: moved })
  }
  return NextResponse.json(steps)
}
