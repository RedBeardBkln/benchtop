import Link from 'next/link'
import { ToolPage } from '@/components/tools/tool-page'
import { BatchScaler } from '@/components/tools/calculators'
import { tool } from '@/lib/tools'
import { pageMetadata } from '@/lib/seo'

const t = tool('batch-scaler')
export const metadata = pageMetadata({ title: t.title, description: t.description, path: `/tools/${t.slug}` })

export default function Page() {
  return (
    <ToolPage
      slug={t.slug}
      intro="Enter your formula's weights and a target batch size. Every ingredient scales by the same factor, and the true percentages stay the same."
      explainer={<>
        <h2>How batch scaling works</h2>
        <p>
          The scale factor is the new batch weight divided by the current batch weight. Multiply every ingredient by it and
          the formula keeps its proportions. The percentages shown are true percentages of the whole batch, not baker’s
          percentages, so they always add up to 100%.
        </p>
        <h2>What the math can’t tell you</h2>
        <ul>
          <li>Rounding scaled weights to convenient numbers shifts the percentages, most of all for small ingredients.</li>
          <li>Leavening, mixing, heating and evaporation don’t scale in a straight line. Confirm a big scale-up with a pilot run.</li>
          <li>If the process loses weight, the batch you make isn’t the batch you sell. Account for yield too.</li>
        </ul>
        <p>
          More in our <Link href="/guides/food-formulation-math#scaling-a-batch">formulation math guide</Link>.
        </p>
      </>}
    >
      <BatchScaler />
    </ToolPage>
  )
}
