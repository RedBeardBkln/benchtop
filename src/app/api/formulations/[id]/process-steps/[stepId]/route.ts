import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { equipment, formulationLines, processSteps } from '@/lib/db/schema'
import { and, eq, gt, sql } from 'drizzle-orm'
import { z } from 'zod'
import { lossFields, lossFieldsError } from '@/lib/process-loss-fields'
import { paramPatchError } from '@/lib/step-measurements'
import { assertEquipmentOwned, notFoundResponse, loadFormulationForEdit } from '@/lib/tenancy'
import { describeStepChanges, type StepSnapshot } from '@/lib/formulation-log'
import { logFormulationChange } from '@/lib/formulation-log-server'

type StepRow = typeof processSteps.$inferSelect

// A step as the change log describes it, with its equipment's name
async function snapshot(row: StepRow): Promise<StepSnapshot> {
  let equipmentName: string | null = null
  if (row.equipmentId) {
    const [eq_] = await db.select({ name: equipment.name }).from(equipment).where(eq(equipment.id, row.equipmentId)).limit(1)
    equipmentName = eq_?.name ?? null
  }
  return { ...row, params: (row.params ?? null) as Record<string, string> | null, equipmentName }
}

type Ctx = { params: Promise<{ id: string; stepId: string }> }

const patchSchema = z.object({
  instruction: z.string().min(1).max(2000).optional(),
  // Keys are merged into the step's existing params; null/'' clears a key
  params: z.record(z.string().regex(/^[a-z_]{1,40}$/), z.string().max(2000).nullable()).optional(),
  equipmentId: z.string().uuid().nullable().optional(),
  // Losses are sent as a unit: type + amount + unit together, or lossType null to clear them. The second
  // loss (loss2*) applies after the first; leaving it out with lossType clears it.
  lossType: z.enum(['production', 'moisture']).nullable().optional(),
  lossAmount: z.number().positive().nullable().optional(),
  lossUnit: z.enum(['g', 'pct']).optional(),
  loss2Type: z.enum(['production', 'moisture']).nullable().optional(),
  loss2Amount: z.number().positive().nullable().optional(),
  loss2Unit: z.enum(['g', 'pct']).optional(),
})

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id, stepId } = await params
  const parsed = patchSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const loaded = await loadFormulationForEdit(ctx, id)
  if (!loaded.ok) return loaded.res
  // equipmentId comes from the request body: it must belong to the caller's account
  if (parsed.data.equipmentId && !(await assertEquipmentOwned(ctx, [parsed.data.equipmentId]))) {
    return notFoundResponse('Equipment not found')
  }

  const updates: Record<string, unknown> = {}
  const d = parsed.data
  if (d.instruction !== undefined) updates.instruction = d.instruction
  if (d.params !== undefined) {
    const paramError = paramPatchError(d.params)
    if (paramError) return NextResponse.json({ error: paramError }, { status: 400 })
    // Merge in SQL so two quick edits to different fields can't overwrite each other
    let merged = sql`coalesce(${processSteps.params}, '{}'::jsonb) || ${JSON.stringify(
      Object.fromEntries(Object.entries(d.params).filter(([, v]) => v)),
    )}::jsonb`
    // Parenthesized: in Postgres `-` binds tighter than `||`, so without them the key was only
    // removed from the patch and the stored value survived (a cleared field came back on reload)
    for (const [key, value] of Object.entries(d.params)) {
      if (!value) merged = sql`(${merged}) - ${key}::text`
    }
    updates.params = merged
  }
  if (d.equipmentId !== undefined) updates.equipmentId = d.equipmentId
  if (d.lossType !== undefined) {
    const lossError = lossFieldsError(d)
    if (lossError) return NextResponse.json({ error: lossError }, { status: 400 })
    Object.assign(updates, lossFields(d))
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
  }

  const [beforeRow] = await db
    .select()
    .from(processSteps)
    .where(and(eq(processSteps.id, stepId), eq(processSteps.formulationId, id)))
    .limit(1)
  if (!beforeRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const [row] = await db
    .update(processSteps)
    .set(updates)
    .where(and(eq(processSteps.id, stepId), eq(processSteps.formulationId, id)))
    .returning()

  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const details = describeStepChanges(await snapshot(beforeRow), await snapshot(row))
  if (details.length > 0) {
    await logFormulationChange(ctx, id, { action: 'step', summary: `Edited step ${row.stepNo}`, details })
  }
  return NextResponse.json(row)
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id, stepId } = await params
  const loaded = await loadFormulationForEdit(ctx, id)
  if (!loaded.ok) return loaded.res

  let removed: StepRow | null = null
  await db.transaction(async (tx) => {
    // Lines added after this step go back to the starting blend at their grams (the FK clears the step);
    // their stage % no longer has a step to be measured against. `pct` already holds their share of the batch.
    await tx
      .update(formulationLines)
      .set({ stagePct: null })
      .where(and(eq(formulationLines.formulationId, id), eq(formulationLines.addedAfterStepId, stepId)))

    const [deleted] = await tx
      .delete(processSteps)
      .where(and(eq(processSteps.id, stepId), eq(processSteps.formulationId, id)))
      .returning()

    if (!deleted) return
    removed = deleted

    // Close the gap so remaining steps stay contiguous
    await tx
      .update(processSteps)
      .set({ stepNo: sql`${processSteps.stepNo} - 1` })
      .where(and(eq(processSteps.formulationId, id), gt(processSteps.stepNo, deleted.stepNo)))
  })

  const gone = removed as StepRow | null
  if (gone) {
    await logFormulationChange(ctx, id, { action: 'step', summary: `Deleted step ${gone.stepNo}`, details: [`Instruction: “${gone.instruction}”`] })
  }
  return NextResponse.json({ ok: true })
}
