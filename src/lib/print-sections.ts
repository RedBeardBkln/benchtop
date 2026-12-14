export type PrintSection = 'formulation' | 'process' | 'nutrients' | 'contributions' | 'validation' | 'notes'

/** Fixed print order, regardless of the order tokens appear in the URL. */
export const PRINT_SECTION_ORDER: readonly PrintSection[] = [
  'formulation',
  'process',
  'nutrients',
  'contributions',
  'validation',
  'notes',
]

/** What prints when no (or no valid) selection is given. */
export const DEFAULT_PRINT_SECTIONS: PrintSection[] = ['formulation', 'process']

/**
 * Parse the `?sections=` query value. Accepts a comma-separated string (or the
 * first element of an array, as Next gives for repeated params), ignores
 * unknown tokens and duplicates, and returns sections in print order. Falls
 * back to the defaults when nothing valid is present.
 */
export function parsePrintSections(raw: string | string[] | undefined): PrintSection[] {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value) return [...DEFAULT_PRINT_SECTIONS]
  const tokens = new Set(value.split(',').map(s => s.trim().toLowerCase()))
  const sections = PRINT_SECTION_ORDER.filter(s => tokens.has(s))
  return sections.length > 0 ? sections : [...DEFAULT_PRINT_SECTIONS]
}

/**
 * How process steps print: 'fields' (each step with its loss and the measurement boxes, blank ones
 * to fill in at the bench) or 'instructions' (just the numbered instructions). Anything else is the
 * default, 'fields'.
 */
export type StepPrintStyle = 'fields' | 'instructions'

export function parseStepPrintStyle(raw: string | string[] | undefined): StepPrintStyle {
  const value = Array.isArray(raw) ? raw[0] : raw
  return value?.trim().toLowerCase() === 'instructions' ? 'instructions' : 'fields'
}

export function serializePrintSections(sections: PrintSection[]): string {
  return PRINT_SECTION_ORDER.filter(s => sections.includes(s)).join(',')
}
