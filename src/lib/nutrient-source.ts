// Which source note a nutrient value is saved with when editing an ingredient's nutrients.
// The "Source reference" box applies to values that are new or that you changed; untouched
// values keep the note they already had; values read from a document keep "Parsed from: …".

export type NutrientEditSource = {
  amount: string
  /** The note the value already has ('' for none) */
  sourceRef: string
  /** The stored amount when editing began; undefined for a value that didn't exist */
  originalAmount?: string
  /** Filled in by "Parse with AI" and not retyped since */
  fromParse?: boolean
}

export function nutrientSourceFor(edit: NutrientEditSource, globalSource: string): string {
  const global = globalSource.trim()
  if (edit.fromParse && edit.sourceRef) return edit.sourceRef
  const changed = edit.originalAmount === undefined || parseFloat(edit.amount) !== parseFloat(edit.originalAmount)
  if (changed && global) return global
  return edit.sourceRef || global
}

/**
 * The page link saved with a value: kept only while the value keeps the note it came with
 * (an untouched value, or one read from a page). A value that takes a new source reference drops it.
 */
export function nutrientSourceUrlFor(
  edit: NutrientEditSource & { sourceUrl?: string },
  savedSourceRef: string,
): string | undefined {
  return edit.sourceUrl && savedSourceRef === edit.sourceRef ? edit.sourceUrl : undefined
}

/**
 * Nutrients read from a product page (by name, in whatever unit the page used) → the library's
 * nutrients, converted to each one's own unit. `convert` is units.convertToUnit.
 */
export function matchPageNutrients(
  found: Array<{ name: string; amountPer100g: number; unit?: string }>,
  library: Array<{ id: string; name: string; unit: string }>,
  canonicalName: (name: string) => string,
  convert: (value: number, from: string, to: string, nutrientName: string) => number | null,
): { matched: Array<{ nutrientId: string; amountPer100g: number }>; unconvertible: string[]; unknown: string[] } {
  const matched: Array<{ nutrientId: string; amountPer100g: number }> = []
  const unconvertible: string[] = []
  const unknown: string[] = []
  for (const f of found) {
    if (typeof f?.name !== 'string' || !Number.isFinite(f.amountPer100g) || f.amountPer100g < 0) continue
    const wanted = canonicalName(f.name).toLowerCase()
    const n = library.find(l => l.name.toLowerCase() === wanted)
    if (!n) { unknown.push(f.name); continue }
    const unit = f.unit?.trim()
    const amount = unit ? convert(f.amountPer100g, unit, n.unit, n.name) : f.amountPer100g
    if (amount == null) { unconvertible.push(`${f.name} (${unit} → ${n.unit})`); continue }
    matched.push({ nutrientId: n.id, amountPer100g: amount })
  }
  return { matched, unconvertible, unknown }
}
