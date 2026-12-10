import type { Metadata } from 'next'
import { SignupCta, PageIntro, SiteLayout } from '@/components/site/site-layout'
import { FaqList } from '@/components/site/faq-list'
import { FAQ_GROUPS } from '@/lib/site-content'
import { LEGAL_CONTACT_EMAIL } from '@/lib/legal'
import { JsonLd } from '@/components/site/json-ld'
import { faqPageJsonLd, pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Food formulation software FAQ | Benchtop',
  description: 'Answers about Benchtop: who it’s for, getting started, pricing and AI, how your formulation data is protected, and how it works.',
  path: '/faq',
})

export default function FaqPage() {
  return (
    <SiteLayout>
      <JsonLd data={faqPageJsonLd()} />
      <PageIntro
        eyebrow="FAQ"
        title="Questions, answered."
        lead={<>Can’t find what you’re looking for? Write to us at <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="text-blue-600">{LEGAL_CONTACT_EMAIL}</a>.</>}
      />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        {FAQ_GROUPS.map(g => (
          <section key={g.title}>
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900">{g.title}</h2>
            <FaqList faqs={g.faqs} />
          </section>
        ))}
      </div>
      <SignupCta />
    </SiteLayout>
  )
}
