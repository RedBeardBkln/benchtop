import Link from 'next/link'
import { ToolPage } from '@/components/tools/tool-page'
import { ProteinDvCalculator } from '@/components/tools/calculators'
import { tool } from '@/lib/tools'
import { pageMetadata } from '@/lib/seo'

const t = tool('protein-dv')
export const metadata = pageMetadata({ title: t.title, description: t.description, path: `/tools/${t.slug}` })

export default function Page() {
  return (
    <ToolPage
      slug={t.slug}
      intro="Enter the grams of protein per serving and the protein's PDCAAS to get the %Daily Value the FDA way."
      explainer={<>
        <h2>Why protein %DV needs PDCAAS</h2>
        <p>
          The %DV for protein measures quality as well as quantity. Before dividing by the 50 g Daily Value, you multiply the
          grams of protein by its PDCAAS (Protein Digestibility Corrected Amino Acid Score), a number from 0 to 1. Complete,
          highly digestible proteins such as milk, egg and soy isolate score at or near 1.0; many plant proteins score lower.
        </p>
        <h2>When you have to show it</h2>
        <ul>
          <li>When the product makes a protein claim, such as “good source of protein” or “high in protein”.</li>
          <li>On foods for infants and children under 4.</li>
        </ul>
        <p>
          Otherwise the protein %DV is optional. If your product blends several proteins, use a PDCAAS for the blend,
          calculated from its amino acid profile and digestibility, or ask your protein supplier for the figure.
        </p>
        <p>
          More in our <Link href="/guides/fda-nutrition-facts-label-guide#protein-and-pdcaas">Nutrition Facts label guide</Link>.
        </p>
      </>}
    >
      <ProteinDvCalculator />
    </ToolPage>
  )
}
