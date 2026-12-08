import { and, eq, inArray, isNull, ne } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  formulationLines, formulations, formulationTargets, ingredientNutrients, ingredients, nutrients, processSteps, projects,
} from '@/lib/db/schema'
import { calcNutrientProfile } from '@/lib/formulation-calc'
import { getIngredientCosts } from '@/lib/costing-server'
import { getOwnedFormulation, type TenantScope } from '@/lib/tenancy'

// One formulation iteration with everything Sous Chef reads about it: its lines, process steps,
// targets, ingredient costs and calculated nutrient profile. Shared by the get_formulation tool and
// the formulation blocks of the documents Sous Chef makes (lib/sous-chef-documents-server.ts).

const num = (v: string | number | null | undefined) => (v == null ? null : Number(v))

/** The iteration in detail, or null when the caller can't see it */
export async function loadFormulationDetail(scope: TenantScope, formulationId: string) {
  const f = await getOwnedFormulation(scope, formulationId)
  if (!f) return null
  const [project] = await db.select({ name: projects.name, client: projects.client, clientId: projects.clientId, targets: projects.targets }).from(projects).where(eq(projects.id, f.projectId))
  const iterations = await db
    .select({ id: formulations.id, version: formulations.version, status: formulations.status, iterationNote: formulations.iterationNote })
    .from(formulations)
    .where(and(eq(formulations.familyId, f.familyId), eq(formulations.accountId, scope.account.id), ne(formulations.id, f.id), isNull(formulations.iterationArchivedAt)))
    .orderBy(formulations.version)
  const lines = await db
    .select({
      ingredientId: formulationLines.ingredientId, name: ingredients.name, onHand: ingredients.onHand,
      moisturePct: ingredients.moisturePct, weightG: formulationLines.weightG, pct: formulationLines.pct,
      minPct: formulationLines.minPct, maxPct: formulationLines.maxPct,
      addedAfterStepId: formulationLines.addedAfterStepId, stagePct: formulationLines.stagePct,
    })
    .from(formulationLines)
    .innerJoin(ingredients, eq(formulationLines.ingredientId, ingredients.id))
    .where(eq(formulationLines.formulationId, f.id))
    .orderBy(formulationLines.position)
  const ids = [...new Set(lines.map(l => l.ingredientId))]
  const [nutrientRows, allNutrients, steps, targets, costs] = await Promise.all([
    ids.length
      ? db.select({ ingredientId: ingredientNutrients.ingredientId, nutrientId: ingredientNutrients.nutrientId, amountPer100g: ingredientNutrients.amountPer100g })
          .from(ingredientNutrients).where(inArray(ingredientNutrients.ingredientId, ids))
      : Promise.resolve([]),
    db.select({ id: nutrients.id, name: nutrients.name, unit: nutrients.unit, category: nutrients.category, dailyValueAmount: nutrients.dailyValueAmount })
      .from(nutrients).orderBy(nutrients.displayOrder),
    db.select({ id: processSteps.id, stepNo: processSteps.stepNo, instruction: processSteps.instruction, params: processSteps.params, lossType: processSteps.lossType, lossAmount: processSteps.lossAmount, lossUnit: processSteps.lossUnit, loss2Type: processSteps.loss2Type, loss2Amount: processSteps.loss2Amount, loss2Unit: processSteps.loss2Unit })
      .from(processSteps).where(eq(processSteps.formulationId, f.id)).orderBy(processSteps.stepNo),
    db.select({ nutrient: nutrients.name, label: formulationTargets.label, comparator: formulationTargets.comparator, value: formulationTargets.value, valueMax: formulationTargets.valueMax, unit: formulationTargets.unit, basis: formulationTargets.basis })
      .from(formulationTargets).leftJoin(nutrients, eq(formulationTargets.nutrientId, nutrients.id))
      .where(eq(formulationTargets.formulationId, f.id)),
    getIngredientCosts(scope.account.id, ids),
  ])
  const servingSizeG = num(f.servingSizeG) ?? undefined
  const calc = calcNutrientProfile({
    lines: lines.map(l => ({
      ingredientId: l.ingredientId,
      weightG: Number(l.weightG),
      moisturePct: num(l.moisturePct),
      addedAfterStepId: l.addedAfterStepId,
      nutrients: nutrientRows.filter(n => n.ingredientId === l.ingredientId).map(n => ({ nutrientId: n.nutrientId, amountPer100g: Number(n.amountPer100g) })),
    })),
    allNutrients: allNutrients.map(n => ({ ...n, dailyValueAmount: num(n.dailyValueAmount) })),
    servingSizeG,
    steps: steps.map(s => ({ id: s.id, lossType: s.lossType, lossAmount: num(s.lossAmount), lossUnit: s.lossUnit, loss2Type: s.loss2Type, loss2Amount: num(s.loss2Amount), loss2Unit: s.loss2Unit })),
  })
  return { f, project: project ?? null, iterations, lines, steps, targets, costs, calc, servingSizeG: servingSizeG ?? null }
}

export type FormulationDetail = NonNullable<Awaited<ReturnType<typeof loadFormulationDetail>>>
