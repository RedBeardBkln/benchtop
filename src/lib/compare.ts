import { PRICING } from '@/lib/site-content'

// Comparison pages at /compare/<slug>. Keep them factual and fair:
// - Every claim about another product comes from its own website, listed in `sources`, and the page
//   shows `checkedOn`. Re-check and update the date at least every six months, or drop the claim.
// - Say plainly where the other product is the better choice.
// - Claims about Benchtop must match the Features and FAQ pages.

export type CompareRow = { feature: string; benchtop: string; them: string }

export type Comparison = {
  slug: string
  /** Short name used in headings, e.g. "ReciPal" */
  them: string
  title: string
  description: string
  intro: string
  /** ISO date the competitor facts were last checked against `sources` */
  checkedOn: string | null
  sources: { label: string; url: string }[]
  rows: CompareRow[]
  chooseThem: string[]
  chooseBenchtop: string[]
}

const BENCHTOP_PRICE = `$${PRICING.monthly} per user a month or $${PRICING.yearly} per user a year, every feature included, ${PRICING.trialDays}-day free trial with no card`

export const COMPARISONS: Comparison[] = [
  {
    slug: 'recipal',
    them: 'ReciPal',
    title: 'Benchtop vs ReciPal: food formulation software compared | Benchtop',
    description: 'An honest comparison of Benchtop and ReciPal for nutrition labels, formulation, costing and pricing, with notes on which one fits which kind of work.',
    intro:
      'ReciPal and Benchtop both turn a recipe into an FDA Nutrition Facts panel, an ingredient statement and a cost. ReciPal is built around making labels; Benchtop is built around developing the formula that the label comes from.',
    checkedOn: '2026-12-09',
    sources: [
      { label: 'ReciPal pricing', url: 'https://www.recipal.com/pricing' },
      { label: 'ReciPal features', url: 'https://www.recipal.com/features' },
    ],
    rows: [
      { feature: 'Pricing', benchtop: BENCHTOP_PRICE, them: '$29 per recipe one-time; Business $59/month ($49 billed yearly, 1 user, 50 recipes a month); Business Plus $129/month ($107 billed yearly, up to 5 users)' },
      { feature: 'US Nutrition Facts panel', benchtop: 'Yes, with the FDA rounding rules and the rule behind each line', them: 'Yes, in many formats (vertical, tabular, linear, dual column, aggregate and more)' },
      { feature: 'Supplement Facts panel', benchtop: 'No', them: 'Yes' },
      { feature: 'Canadian (CFIA) labels', benchtop: 'No', them: 'Yes, including bilingual formats' },
      { feature: 'Ingredient statement and allergens', benchtop: 'Yes', them: 'Yes, with automatic allergen flags' },
      { feature: 'Ingredient data', benchtop: 'USDA FoodData Central imports, plus AI that reads package photos, product pages and spec sheets', them: 'USDA database plus your own ingredients' },
      { feature: 'Formulation versions and targets', benchtop: 'Every iteration kept; nutrition targets per project; reverse-engineering toward targets', them: 'Not a focus of the product' },
      { feature: 'Process steps and yield', benchtop: 'Moisture and production losses per step, carried into nutrition and cost', them: 'Not listed on its features page' },
      { feature: 'Costing', benchtop: 'Per batch, kilo, serving and package, with stock that updates with production', them: 'Costing with packaging and labor; inventory sold separately' },
      { feature: 'Clients and billable time', benchtop: 'Client records, project permissions, time tracking and client data packages', them: 'Not listed on its features page' },
      { feature: 'AI assistant', benchtop: 'Sous Chef, a food science assistant beside the recipe, on your own Claude or OpenAI key', them: 'AI matching of recipe lines to ingredients' },
      { feature: 'Availability', benchtop: `Open sign-up, ${PRICING.trialDays}-day free trial`, them: 'Open sign-up' },
    ],
    chooseThem: [
      'You need Supplement Facts panels or Canadian labels.',
      'You need many label formats, barcodes or an embeddable label.',
      'You only need a label for one or two recipes and would rather pay per recipe.',
    ],
    chooseBenchtop: [
      'You develop formulas and iterate on them, and want every version, target and change in one place.',
      'Cooking or drying losses matter to your numbers.',
      'You formulate for clients and want client separation, time tracking and handover packages.',
      'You want every feature for one flat price.',
    ],
  },
  {
    slug: 'esha-genesis',
    them: 'ESHA Genesis',
    title: 'Benchtop vs ESHA Genesis (Trustwell): which fits your team? | Benchtop',
    description: 'How Benchtop compares with Trustwell’s Genesis Foods (ESHA Genesis R&D) for formulation, labeling and pricing, and which teams each one suits.',
    intro:
      'Genesis Foods, from Trustwell (formerly ESHA Research), is an established enterprise system for nutrition analysis and regulatory labeling across many countries. Benchtop is a newer, lighter workspace for developing formulas, priced for small teams and independent consultants.',
    checkedOn: '2026-12-09',
    sources: [
      { label: 'Trustwell Genesis', url: 'https://www.trustwell.com/products/genesis/' },
      { label: 'Genesis Foods: food formulation and labeling', url: 'https://www.trustwell.com/products/genesis/food-formulation-and-labeling/' },
    ],
    rows: [
      { feature: 'Pricing', benchtop: BENCHTOP_PRICE, them: 'Not published on its website; you request a demo' },
      { feature: 'Label regulations', benchtop: 'US (FDA) Nutrition Facts', them: 'Rules for the US, Canada, Mexico, Australia/New Zealand, the EU and more' },
      { feature: 'Supplement Facts', benchtop: 'No', them: 'Yes, through Genesis Supplements' },
      { feature: 'Ingredient database', benchtop: 'USDA FoodData Central imports, plus your own ingredients read from labels and spec sheets', them: 'Over 90,000 ingredients' },
      { feature: 'Formulation', benchtop: 'Weights and percentages in step, nutrition targets, every iteration kept, process losses', them: 'Formulation with version tracking and audit trails' },
      { feature: 'Claims and compliance', benchtop: 'FDA rounding rules applied and explained', them: 'Nutrient content claims, allergen declarations and regulatory rounding by country' },
      { feature: 'Costing and stock', benchtop: 'Per batch, kilo, serving and package; stock updates with production', them: 'Not a focus of the pages we checked' },
      { feature: 'Clients and billable time', benchtop: 'Client records, time tracking and client data packages', them: 'Not a focus of the pages we checked' },
      { feature: 'AI', benchtop: 'Sous Chef, a food science assistant beside the recipe', them: 'AskReg, an AI regulatory assistant, sold separately' },
      { feature: 'Deployment', benchtop: 'In the browser', them: 'Cloud-based' },
    ],
    chooseThem: [
      'You label for several countries, or need Supplement Facts.',
      'You need a very large ingredient database and formal audit trails.',
      'You are a larger company buying for a regulatory or R&D department, with training and consulting.',
    ],
    chooseBenchtop: [
      'You are a small team, a startup or an independent consultant selling in the US.',
      'You want published, flat pricing you can start on today, without a sales call.',
      'Costing, stock, clients and billable time matter as much as the label.',
    ],
  },
  {
    slug: 'spreadsheets',
    them: 'spreadsheets',
    title: 'Food formulation software vs spreadsheets | Benchtop',
    description: 'When an Excel or Google Sheets formula is enough, when it starts costing you, and what food formulation software like Benchtop does differently.',
    intro:
      'Most formulas start in a spreadsheet, and many stay there. Spreadsheets are flexible, free and familiar. They also make it easy to break a formula without noticing. Here is an honest look at where each one wins.',
    checkedOn: null,
    sources: [],
    rows: [
      { feature: 'Cost', benchtop: BENCHTOP_PRICE, them: 'Usually free, or part of software you already pay for' },
      { feature: 'Flexibility', benchtop: 'Built for formulation; less freeform', them: 'Anything you can build' },
      { feature: 'Percentages and weights', benchtop: 'Always in step; change one and the other follows', them: 'Up to your formulas, and easy to break when a row is added' },
      { feature: 'Nutrition Facts panel', benchtop: 'Built from the formula with the FDA rounding rules', them: 'Built and maintained by hand' },
      { feature: 'Ingredient data', benchtop: 'One shared library, from USDA or read from labels and spec sheets', them: 'Copied into each file, and copies drift apart' },
      { feature: 'Versions', benchtop: 'Every iteration kept automatically', them: '“Final_v3_really_final.xlsx”' },
      { feature: 'Process losses', benchtop: 'Moisture and production losses per step', them: 'Possible, if you build it' },
      { feature: 'Team access', benchtop: 'Roles and project permissions', them: 'Shared files and links' },
      { feature: 'Getting data out', benchtop: 'Full export, plus Excel, Word and PDF documents', them: 'It’s already a file' },
    ],
    chooseThem: [
      'You have a handful of simple formulas and they rarely change.',
      'You don’t need a Nutrition Facts panel, or you get labels made elsewhere.',
      'You need a one-off calculation the software doesn’t cover.',
    ],
    chooseBenchtop: [
      'You iterate often and need to know which version is which.',
      'You make Nutrition Facts panels and want the rounding rules applied for you.',
      'Several people work on the same formulas or ingredient library.',
      'You have been caught out by a broken formula or an outdated ingredient value.',
    ],
  },
]

export function findComparison(slug: string): Comparison | undefined {
  return COMPARISONS.find(c => c.slug === slug)
}
