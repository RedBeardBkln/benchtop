import Link from 'next/link'
import { ToolPage } from '@/components/tools/tool-page'
import { RoundingCalculator } from '@/components/tools/calculators'
import { tool } from '@/lib/tools'
import { pageMetadata } from '@/lib/seo'

const t = tool('nutrition-facts-rounding')
export const metadata = pageMetadata({ title: t.title, description: t.description, path: `/tools/${t.slug}` })

export default function Page() {
  return (
    <ToolPage
      slug={t.slug}
      intro="Pick a nutrient, enter the unrounded amount per serving, and see what the FDA rules say to print, with the %Daily Value."
      explainer={<>
        <h2>How Nutrition Facts rounding works</h2>
        <p>
          21 CFR 101.9 sets a rounding rule for every nutrient on the panel. Most rules have bands: very small amounts are
          declared as zero, some nutrients allow a “less than” statement, and larger amounts round to a fixed increment. For
          example, total fat under 0.5 g is declared as 0, under 5 g it rounds to the nearest 0.5 g, and from 5 g it rounds
          to the nearest gram.
        </p>
        <p>
          Always round from the unrounded value, once, at the end. Values exactly halfway between two increments round up.
          The %DV is calculated from the unrounded amount here; the regulation also allows using the declared amount, as long
          as you are consistent.
        </p>
        <p>
          The full table of rules, with Daily Values, is in our <Link href="/guides/fda-nutrition-facts-label-guide">guide to the Nutrition Facts label</Link>.
        </p>
      </>}
    >
      <RoundingCalculator />
    </ToolPage>
  )
}
