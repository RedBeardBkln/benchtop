import Link from 'next/link'
import { ToolPage } from '@/components/tools/tool-page'
import { VitaminUnitConverter } from '@/components/tools/calculators'
import { tool } from '@/lib/tools'
import { pageMetadata } from '@/lib/seo'

const t = tool('vitamin-units')
export const metadata = pageMetadata({ title: t.title, description: t.description, path: `/tools/${t.slug}` })

export default function Page() {
  return (
    <ToolPage
      slug={t.slug}
      intro="Convert vitamin amounts from IU (and folic acid) into the units the Nutrition Facts label uses, with the %Daily Value."
      explainer={<>
        <h2>The conversion factors</h2>
        <ul>
          <li><strong>Vitamin D:</strong> 1 IU = 0.025 mcg, so 1,000 IU = 25 mcg.</li>
          <li><strong>Vitamin A, as retinol or retinyl esters:</strong> 1 IU = 0.3 mcg RAE.</li>
          <li><strong>Vitamin A, as supplemental beta-carotene:</strong> 1 IU = 0.3 mcg RAE. From food, 1 IU = 0.05 mcg RAE.</li>
          <li><strong>Vitamin E, natural (d-alpha-tocopherol):</strong> 1 IU = 0.67 mg.</li>
          <li><strong>Vitamin E, synthetic (dl-alpha-tocopherol):</strong> 1 IU = 0.45 mg.</li>
          <li><strong>Folic acid:</strong> 1 mcg folic acid = 1.7 mcg DFE (dietary folate equivalents).</li>
        </ul>
        <p>
          These follow FDA guidance on converting units for vitamins A, D, E and folate. The Daily Values shown are for adults
          and children 4 and older: vitamin A 900 mcg RAE, vitamin D 20 mcg, vitamin E 15 mg and folate 400 mcg DFE.
        </p>
        <p>
          See the full table in our <Link href="/guides/food-formulation-math#converting-vitamin-units">formulation math guide</Link>.
        </p>
      </>}
    >
      <VitaminUnitConverter />
    </ToolPage>
  )
}
