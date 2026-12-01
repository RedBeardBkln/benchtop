import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requirePage } from '@/lib/auth/context'
import { createClient } from '@/lib/supabase/server'
import { SiteHome } from '@/components/site/site-home'
import { JsonLd } from '@/components/site/json-ld'
import { organizationJsonLd, pageMetadata, softwareApplicationJsonLd, websiteJsonLd } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Food formulation software for R&D teams | Benchtop',
  description:
    'Food formulation software for food, beverage and supplement developers. Build recipes, see live nutrition, export Nutrition Facts panels and cost every serving.',
  path: '/',
})

export default async function HomePage() {
  // Visitors get the public site. Signed in: no account -> /no-account, unentitled -> billing page.
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return (
      <>
        <JsonLd data={[organizationJsonLd(), websiteJsonLd(), softwareApplicationJsonLd()]} />
        <SiteHome />
      </>
    )
  }

  await requirePage()
  redirect('/projects')
}
