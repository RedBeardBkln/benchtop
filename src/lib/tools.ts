// The free calculators on /tools: one entry per page, used by the index, the sitemap and each page.
export const TOOLS = [
  {
    slug: 'nutrition-facts-rounding',
    name: 'Nutrition Facts rounding calculator',
    title: 'FDA Nutrition Facts rounding calculator | Benchtop',
    description: 'Enter an unrounded amount per serving and see what to declare on an FDA Nutrition Facts label, the %DV, and which 21 CFR 101.9 rounding rule applies.',
    blurb: 'What to print for any nutrient, with its %DV and the rule that applies.',
  },
  {
    slug: 'protein-dv',
    name: 'Protein %DV calculator (PDCAAS)',
    title: 'Protein %Daily Value calculator with PDCAAS | Benchtop',
    description: 'Calculate the %Daily Value for protein the FDA way: correct the grams of protein with its PDCAAS, then divide by the 50 g Daily Value.',
    blurb: 'Correct protein for quality with its PDCAAS, then find the %DV.',
  },
  {
    slug: 'vitamin-units',
    name: 'Vitamin unit converter',
    title: 'Vitamin IU to mcg and mg converter (A, D, E, folate) | Benchtop',
    description: 'Convert vitamin D IU to mcg, vitamin A IU to mcg RAE, vitamin E IU to mg and folic acid to mcg DFE, with the %Daily Value for each.',
    blurb: 'IU to mcg and mg for vitamins A, D and E, and folic acid to DFE.',
  },
  {
    slug: 'batch-scaler',
    name: 'Batch scaler',
    title: 'Recipe and formula batch scaler | Benchtop',
    description: 'Scale a food formula to any batch size. See each ingredient as a true percentage of the batch and its scaled weight.',
    blurb: 'Scale a formula to any batch size and see true percentages.',
  },
] as const

export type ToolSlug = (typeof TOOLS)[number]['slug']

export function tool(slug: ToolSlug) {
  return TOOLS.find(t => t.slug === slug)!
}
