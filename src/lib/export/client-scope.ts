// Narrows a whole-account export to one client, for a client data package. Pure.
//
// In: the client record, its projects (linked, or naming it from before client records existed), their
// formulations with every iteration, the ingredients those use or were saved from them, and the suppliers
// of those ingredients (by sourcing link or the ingredient's Supplier field).
// Out: everything else, and the firm's own records: the team, time entries, lab intake, the equipment list
// (steps keep their equipment names), Sous Chef. Costs and supplier prices only when chosen.

import { computeCogs } from '@/lib/costing'
import type { ExportClient, ExportData, ExportFormulation, ExportIngredient } from './data'

const nameKey = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()
const num = (v: string | null | undefined) => (v == null || v === '' ? null : Number(v))

/** What the download page lists: the projects and formulations, and counts of the rest */
export type PackageContents = {
  projects: Array<{ name: string; formulations: Array<{ name: string; iterations: number; latestVersion: number }> }>
  counts: { projects: number; formulations: number; iterations: number; ingredients: number; suppliers: number; documents: number }
}

export function scopeToClient(data: ExportData, client: ExportClient, opts: { firmName: string; includeCosts: boolean }): ExportData {
  const projects = data.projects.filter(p =>
    p.clientId === client.id || (!p.clientId && !!p.client && nameKey(p.client) === nameKey(client.name)))
  const projectIds = new Set(projects.map(p => p.id))
  const formulations = data.formulations.filter(f => projectIds.has(f.projectId))
  const formulationIds = new Set(formulations.map(f => f.id))

  const ingredientIds = new Set(formulations.flatMap(f => f.lines.map(l => l.ingredientId)))
  for (const i of data.ingredients) if (i.sourceFormulationId && formulationIds.has(i.sourceFormulationId)) ingredientIds.add(i.id)
  const ingredients = data.ingredients.filter(i => ingredientIds.has(i.id))

  const supplierIds = new Set(ingredients.flatMap(i => i.suppliers.map(s => s.supplierId)))
  const named = new Set(ingredients.map(i => nameKey(i.supplierName)).filter(Boolean))
  const suppliers = data.suppliers.filter(s => supplierIds.has(s.id) || named.has(nameKey(s.name)))

  return {
    ...data,
    audience: { kind: 'client', clientName: client.name, firmName: opts.firmName, includeCosts: opts.includeCosts },
    // Who at the firm ran it isn't the client's business; the package says which firm prepared it
    userEmail: null,
    clients: [client],
    projects,
    formulations: opts.includeCosts ? formulations : formulations.map(withoutCosts),
    ingredients: opts.includeCosts ? ingredients : ingredients.map(ingredientWithoutCosts),
    suppliers,
    equipment: [],
    intake: [],
    timeEntries: [],
    members: [],
    notebook: [],
    conversations: [],
  }
}

/** The formulation with its costing worked out as if nothing had a price */
function withoutCosts(f: ExportFormulation): ExportFormulation {
  return {
    ...f,
    cogs: computeCogs({
      lines: f.cogs.lines.map(({ key, ingredientId, name, weightG }) => ({ key, ingredientId, name, weightG })),
      costPerKg: () => null,
      finishedWeightG: f.cogs.finishedWeightG,
      servingSizeG: num(f.servingSizeG),
      unitSizeG: num(f.unitSizeG),
    }),
  }
}

function ingredientWithoutCosts(i: ExportIngredient): ExportIngredient {
  return {
    ...i,
    defaultCostPerKg: null,
    cost: null,
    suppliers: i.suppliers.map(s => ({ ...s, costPerUnit: null, useForCost: false })),
  }
}

export function packageContents(data: ExportData): PackageContents {
  const projects = data.projects
    .map(p => {
      const families = new Map<string, ExportFormulation[]>()
      for (const f of data.formulations.filter(x => x.projectId === p.id)) {
        families.set(f.familyId, [...(families.get(f.familyId) ?? []), f])
      }
      return {
        name: p.name,
        formulations: [...families.values()]
          .map(its => {
            const latest = its.reduce((a, b) => (b.version > a.version ? b : a))
            return { name: latest.name, iterations: its.length, latestVersion: latest.version }
          })
          .sort((a, b) => a.name.localeCompare(b.name)),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
  return {
    projects,
    counts: {
      projects: data.projects.length,
      formulations: new Set(data.formulations.map(f => f.familyId)).size,
      iterations: data.formulations.length,
      ingredients: data.ingredients.length,
      suppliers: data.suppliers.length,
      documents: data.ingredients.reduce((s, i) => s + i.docs.length, 0),
    },
  }
}
