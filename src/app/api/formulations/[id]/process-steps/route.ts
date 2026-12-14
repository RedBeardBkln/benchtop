import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { processSteps } from '@/lib/db/schema'
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { lossFields, lossFieldsError } from '@/lib/process-loss-fields'
import { paramPatchError } from '@/lib/step-measurements'
import { assertEquipmentOwned, getOwnedFormulation, notFoundResponse, loadFormulationForEdit } from '@/lib/tenancy'
import { lossText } from '@/lib/formulation-log'
import { logFormulationChange } from '@/lib/formulation-log-server'

type Ctx = { params: Promise<{ id: string }> }

const postSchema = z.object({
  instruction: z.string().min(1).max(2000),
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

export async function GET(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  if (!(await getOwnedFormulation(ctx, id))) return notFoundResponse()

  const steps = await db
    .select()
    .from(processSteps)
    .where(eq(processSteps.formulationId, id))
    .orderBy(processSteps.stepNo)

  return NextResponse.json(steps)
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  const parsed = postSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const loaded = await loadFormulationForEdit(ctx, id)
  if (!loaded.ok) return loaded.res
  // equipmentId comes from the request body: it must belong to the caller's account
  if (parsed.data.equipmentId && !(await assertEquipmentOwned(ctx, [parsed.data.equipmentId]))) {
    return notFoundResponse('Equipment not found')
  }

  const lossError = lossFieldsError(parsed.data)
  if (lossError) return NextResponse.json({ error: lossError }, { status: 400 })
  const paramError = paramPatchError(parsed.data.params ?? {})
  if (paramError) return NextResponse.json({ error: paramError }, { status: 400 })

  const [{ maxStepNo }] = await db
    .select({ maxStepNo: sql<number>`coalesce(max(${processSteps.stepNo}), 0)` })
    .from(processSteps)
    .where(eq(processSteps.formulationId, id))

  const [row] = await db
    .insert(processSteps)
    .values({
      formulationId: id,
      stepNo: maxStepNo + 1,
      instruction: parsed.data.instruction,
      params: Object.fromEntries(Object.entries(parsed.data.params ?? {}).filter(([, v]) => v)),
      equipmentId: parsed.data.equipmentId ?? null,
      ...lossFields(parsed.data),
    })
    .returning()

  const loss = lossText(row)
  await logFormulationChange(ctx, id, {
    action: 'step',
    summary: `Added step ${row.stepNo}`,
    details: [`Instruction: “${row.instruction}”`, ...(loss !== 'none' ? [`Loss: ${loss}`] : [])],
  })
  return NextResponse.json(row, { status: 201 })
}
