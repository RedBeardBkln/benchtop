import type { Metadata } from 'next'
import Link from 'next/link'
import { Check, KeyRound, Sparkles } from 'lucide-react'
import { SignupCta, PageIntro, SiteLayout, siteBtnPrimary, siteBtnSecondary } from '@/components/site/site-layout'
import { FaqList } from '@/components/site/faq-list'
import { AI_PLAN, FAQ_GROUPS, PLAN_INCLUDES, PRICING } from '@/lib/site-content'
import { JsonLd } from '@/components/site/json-ld'
import { pageMetadata, softwareApplicationJsonLd } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: `Pricing: food formulation software from $${PRICING.monthly} per user a month | Benchtop`,
  description: `One plan with every feature: $${PRICING.monthly} per user a month or $${PRICING.yearly} per user a year, with a ${PRICING.trialDays}-day free trial and no card to start.`,
  path: '/pricing',
})

export default function PricingPage() {
  const billingFaqs = FAQ_GROUPS.find(g => g.title === 'Pricing and billing')?.faqs ?? []
  return (
    <SiteLayout>
      <JsonLd data={softwareApplicationJsonLd()} />
      <PageIntro
        eyebrow="Pricing"
        title="One plan. Every feature. No surprises."
        lead={`Start with ${PRICING.trialDays} days free, with no card needed. After that, pay monthly or save with a yearly plan.`}
      />

      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid gap-6 md:grid-cols-2">
          <PlanCard
            name="Monthly"
            price={`$${PRICING.monthly}`}
            per="per user per month"
            seat="Per user. Owners, admins and members all cost the same."
          />
          <PlanCard
            name="Yearly"
            price={`$${PRICING.yearly}`}
            per="per user per year"
            seat="Per user. Owners, admins and members all cost the same."
            badge={`Save $${PRICING.yearlySavings} a year`}
            highlight
          />
        </div>

        <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-6 sm:p-8 grid gap-8 md:grid-cols-2">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">Every account includes</h2>
            <ul className="mt-4 space-y-2.5">
              {PLAN_INCLUDES.map(i => (
                <li key={i} className="flex items-start gap-3 text-gray-700">
                  <Check size={18} className="mt-0.5 shrink-0 text-lcd-600" />
                  <span>{i}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-xl font-semibold text-gray-900">How the trial works</h2>
            <ol className="mt-4 space-y-3 text-gray-700">
              <li><span className="font-mono text-tang-700 mr-2">01</span>Sign up with your email or Google account. No card needed.</li>
              <li><span className="font-mono text-tang-700 mr-2">02</span>Your {PRICING.trialDays}-day free trial starts that day, with every feature. Label and photo reading work straight away.</li>
              <li><span className="font-mono text-tang-700 mr-2">03</span>Invite your team and turn on AI with your own key, if you want it.</li>
              <li><span className="font-mono text-tang-700 mr-2">04</span>Subscribe any time before it ends. You aren’t charged until the trial is over.</li>
            </ol>
          </div>
        </div>

        <AiPlanSection />

        <p className="mt-6 text-sm text-gray-500">
          Prices are in US dollars. Every person on the account is one seat at the same price, whatever their role, all
          billed on one subscription.
        </p>
      </section>

      <section className="max-w-3xl mx-auto px-4 sm:px-6 pb-4">
        <h2 className="text-2xl font-semibold tracking-tight text-gray-900">Billing questions</h2>
        <FaqList faqs={billingFaqs} />
        <Link href="/faq" className="mt-4 inline-block text-blue-600 font-medium">All questions</Link>
      </section>

      <SignupCta
        title="Start with a free trial"
        text={`Sign up in a minute and get ${PRICING.trialDays} days with every feature before you decide. Sous Chef and the other AI tools run on your own Claude or OpenAI key. No card needed.`}
      />
    </SiteLayout>
  )
}

const AI_ICONS = { off: Sparkles, claude: KeyRound, openai: KeyRound } as const

function AiPlanSection() {
  return (
    <div id="ai" className="mt-8 scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
      <h2 className="text-xl font-semibold text-gray-900">{AI_PLAN.title}</h2>
      <p className="mt-2 text-gray-600 max-w-3xl">{AI_PLAN.lead}</p>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {AI_PLAN.options.map(o => {
          const Icon = AI_ICONS[o.key as keyof typeof AI_ICONS]
          const own = o.key === 'off'
          return (
            <div key={o.key} className={`rounded-xl border-[1.5px] p-5 ${own ? 'lcd-panel border-ink-900 text-ink-900' : 'border-gray-200 bg-gray-50 text-gray-900'}`}>
              <Icon size={20} className={own ? 'text-ink-900' : 'text-lcd-600'} />
              <h3 className="mt-3 font-semibold">{o.title}</h3>
              <p className={`font-mono text-sm mt-1 ${own ? 'text-ink-800' : 'text-tang-700'}`}>{o.price}</p>
              <p className={`mt-2 text-sm leading-relaxed ${own ? 'text-ink-800' : 'text-gray-600'}`}>{o.text}</p>
            </div>
          )
        })}
      </div>
      <p className="mt-5 text-sm text-gray-500 max-w-3xl">{AI_PLAN.note}</p>
    </div>
  )
}

function PlanCard({
  name, price, per, seat, badge, highlight = false,
}: {
  name: string
  price: string
  per: string
  seat: string
  badge?: string
  highlight?: boolean
}) {
  return (
    <div className={`rounded-2xl border-[1.5px] p-6 sm:p-8 ${highlight ? 'lcd-panel border-ink-900 text-ink-900' : 'border-gray-300 bg-white text-gray-900'}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-mono text-sm uppercase tracking-wider">{name}</h2>
        {badge && <span className="rounded-full bg-ink-900 px-3 py-1 font-mono text-xs text-lcd-300">{badge}</span>}
      </div>
      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-5xl font-semibold tracking-tight">{price}</span>
        <span className={highlight ? 'text-ink-700' : 'text-gray-500'}>{per}</span>
      </div>
      <p className={`mt-2 text-sm ${highlight ? 'text-ink-800' : 'text-gray-600'}`}>Includes the account owner. {seat}.</p>
      <Link href="/signup" className={`mt-6 w-full ${highlight ? siteBtnPrimary : siteBtnSecondary}`}>Start free trial</Link>
    </div>
  )
}
