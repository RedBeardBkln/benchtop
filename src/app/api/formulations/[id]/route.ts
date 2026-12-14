import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import {
  formulations, formulationLines, ingredients,
  ingredientNutrients, nutrients, projects, processSteps, equipment,
} from '@/lib/db/schema'
import { and, desc, eq, getTableColumns, inArray, isNull, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getOwnedFormulation, loadFormulationForEdit, notFoundResponse, projectLevel } from '@/lib/tenancy'
import { canEditLibrary as canEditLibraryAccess } from '@/lib/team-access'
import { WEIGHT_UNITS } from '@/lib/weight-units'
import { describeHeaderChanges, headerSummary } from '@/lib/formulation-log'
import { logFormulationChange } from '@/lib/formulation-log-server'

type Ctx = { params: Promise<{ id: string }> }

const patchSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  servingSizeG: z.number().positive().nullable().optional(),
  // Package size for COGS per unit
  unitSizeG: z.number().positive().max(1e8).nullable().optional(),
  batchSizeG: z.number().positive().nullable().optional(),
  batchLocked: z.boolean().optional(),
  notes: z.string().max(5000).nullable().optional(),
  iterationNote: z.string().max(2000).nullable().optional(),
  status: z.enum(['draft', 'locked']).optional(),
  archived: z.boolean().optional(),
  // Archive or restore just this iteration
  iterationArchived: z.boolean().optional(),
  // Grid column view; null resets to the default columns
  gridNutrientIds: z.array(z.string().uuid()).max(200).nullable().optional(),
  // Unit the grid's amount column is shown in
  weightUnit: z.enum(WEIGHT_UNITS).optional(),
})

export async function GET(_req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params

  const formulation = await getOwnedFormulation(ctx, id)
  if (!formulation) return notFoundResponse()

  const [project] = await db
    .select({ id: projects.id, name: projects.name, client: projects.client, targets: projects.targets })
    .from(projects)
    .where(and(eq(projects.id, formulation.projectId), eq(projects.accountId, ctx.account.id)))
    .limit(1)

  const lines = await db
    .select({
      id: formulationLines.id,
      ingredientId: formulationLines.ingredientId,
      ingredientName: ingredients.name,
      ingredientVerification: ingredients.verification,
      ingredientDensityGPerMl: ingredients.densityGPerMl,
      ingredientMoisturePct: ingredients.moisturePct,
      position: formulationLines.position,
      weightG: formulationLines.weightG,
      pct: formulationLines.pct,
      locked: formulationLines.locked,
      pctLocked: formulationLines.pctLocked,
      weightUnit: formulationLines.weightUnit,
      amountDecimals: formulationLines.amountDecimals,
      pctDecimals: formulationLines.pctDecimals,
      addedAfterStepId: formulationLines.addedAfterStepId,
      stagePct: formulationLines.stagePct,
      minPct: formulationLines.minPct,
      maxPct: formulationLines.maxPct,
    })
    .from(formulationLines)
    .innerJoin(ingredients, eq(formulationLines.ingredientId, ingredients.id))
    .where(eq(formulationLines.formulationId, id))
    .orderBy(formulationLines.position)

  const ingredientIds = [...new Set(lines.map(l => l.ingredientId))]
  const nutrientRows = ingredientIds.length > 0
    ? await db
        .select({
          ingredientId: ingredientNutrients.ingredientId,
          nutrientId: ingredientNutrients.nutrientId,
          amountPer100g: ingredientNutrients.amountPer100g,
          name: nutrients.name,
          unit: nutrients.unit,
          category: nutrients.category,
        })
        .from(ingredientNutrients)
        .innerJoin(nutrients, eq(ingredientNutrients.nutrientId, nutrients.id))
        .where(inArray(ingredientNutrients.ingredientId, ingredientIds))
    : []

  const byIngredient = new Map<string, typeof nutrientRows>()
  for (const row of nutrientRows) {
    const list = byIngredient.get(row.ingredientId) ?? []
    list.push(row)
    byIngredient.set(row.ingredientId, list)
  }

  const linesWithNutrients = lines.map(l => ({
    ...l,
    nutrients: (byIngredient.get(l.ingredientId) ?? []).map(n => ({
      nutrientId: n.nutrientId,
      amountPer100g: n.amountPer100g,
      name: n.name,
      unit: n.unit,
      category: n.category,
    })),
  }))

  const steps = await db
    .select({ ...getTableColumns(processSteps), equipmentName: equipment.name })
    .from(processSteps)
    .leftJoin(
      equipment,
      and(eq(processSteps.equipmentId, equipment.id), eq(equipment.accountId, ctx.account.id)),
    )
    .where(eq(processSteps.formulationId, id))
    .orderBy(processSteps.stepNo)

  const iterations = await db
    .select({
      id: formulations.id,
      version: formulations.version,
      status: formulations.status,
      iterationNote: formulations.iterationNote,
      iterationArchivedAt: formulations.iterationArchivedAt,
      updatedAt: formulations.updatedAt,
    })
    .from(formulations)
    .where(and(eq(formulations.familyId, formulation.familyId), eq(formulations.accountId, ctx.account.id)))
    .orderBy(desc(formulations.version))

  // The UI shows view-only members a read-only formulation
  const canEdit = project ? projectLevel(ctx, project) === 'edit' : false
  // Library edits (nutrients, allergens, verification in the ingredient side panel) are a separate grant
  const canEditLibrary = canEditLibraryAccess(ctx.access)
  return NextResponse.json({
    ...formulation, lines: linesWithNutrients, processSteps: steps, project, iterations, canEdit, canEditLibrary,
  })
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const { id } = await params
  const loaded = await loadFormulationForEdit(ctx, id)
  if (!loaded.ok) return loaded.res
  const parsed = patchSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const d = parsed.data
  // Changing only the grid's column view or the COGS package size, or archiving an iteration, isn't
  // an edit to the formula, so it leaves updatedAt alone
  const viewOnly = Object.keys(d).length > 0 &&
    Object.keys(d).every(k => k === 'gridNutrientIds' || k === 'unitSizeG' || k === 'weightUnit' || k === 'iterationArchived')
  const updates: Record<string, unknown> = viewOnly ? {} : { updatedAt: new Date() }
  if (d.gridNutrientIds !== undefined) updates.gridNutrientIds = d.gridNutrientIds ? [...new Set(d.gridNutrientIds)] : null
  if (d.weightUnit !== undefined) updates.weightUnit = d.weightUnit
  if (d.name !== undefined) updates.name = d.name
  if (d.servingSizeG !== undefined) updates.servingSizeG = d.servingSizeG?.toString() ?? null
  if (d.unitSizeG !== undefined) updates.unitSizeG = d.unitSizeG?.toString() ?? null
  if (d.batchSizeG !== undefined) updates.batchSizeG = d.batchSizeG?.toString() ?? null
  if (d.batchLocked !== undefined) updates.batchLocked = d.batchLocked
  if (d.notes !== undefined) updates.notes = d.notes
  if (d.iterationNote !== undefined) updates.iterationNote = d.iterationNote?.trim() || null
  if (d.status !== undefined) {
    updates.status = d.status
    if (d.status === 'locked') updates.lockedAt = new Date()
  }
  if (d.archived !== undefined) {
    updates.archivedAt = d.archived ? new Date() : null
    // Archiving or restoring by hand ends any link to a client archive
    updates.archivedWithClientId = null
  }
  if (d.iterationArchived !== undefined) {
    updates.iterationArchivedAt = d.iterationArchived ? new Date() : null
    if (d.iterationArchived) {
      // Keep at least one live iteration; archiving the last one is archiving the formulation
      const [{ live }] = await db
        .select({ live: sql<number>`count(*)::int` })
        .from(formulations)
        .where(and(
          eq(formulations.familyId, loaded.formulation.familyId),
          eq(formulations.accountId, ctx.account.id),
          ne(formulations.id, id),
          isNull(formulations.iterationArchivedAt),
        ))
      if (live === 0) {
        return NextResponse.json(
          { error: 'This is the only live iteration. Archive the whole formulation instead.' },
          { status: 409 },
        )
      }
    }
  }

  const [row] = await db
    .update(formulations)
    .set(updates)
    .where(and(eq(formulations.id, id), eq(formulations.accountId, ctx.account.id)))
    .returning()

  if (!row) return notFoundResponse()

  // Name and archived state belong to the formulation as a whole, so keep every iteration in sync
  const familyUpdates: Record<string, unknown> = {}
  if (d.name !== undefined) familyUpdates.name = d.name
  if (d.archived !== undefined) {
    familyUpdates.archivedAt = updates.archivedAt
    familyUpdates.archivedWithClientId = null
  }
  if (Object.keys(familyUpdates).length > 0) {
    await db
      .update(formulations)
      .set(familyUpdates)
      .where(and(eq(formulations.familyId, row.familyId), eq(formulations.accountId, ctx.account.id)))
  }

  const before = loaded.formulation
  const changes = describeHeaderChanges(
    before,
    { ...d, iterationNote: d.iterationNote === undefined ? undefined : d.iterationNote?.trim() || null },
    before.status === 'locked',
    before.archivedAt != null,
    before.iterationArchivedAt != null,
  )
  if (changes.length > 0) {
    await logFormulationChange(ctx, id, { action: 'details', summary: headerSummary(changes), details: changes })
  }

  return NextResponse.json(row)
}
