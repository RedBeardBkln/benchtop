import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Check } from 'lucide-react'
import { PageIntro, SiteLayout } from '@/components/site/site-layout'
import { SignupForm } from '@/components/signup-form'
import { createClient } from '@/lib/supabase/server'
import { PRICING } from '@/lib/site-content'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Start your free Benchtop trial',
  description: `Create your Benchtop account: formulation, nutrition labels, costing and specs in one place. ${PRICING.trialDays} days free, no card needed.`,
  path: '/signup',
})

// Read per request, so Vercel settings take effect without a rebuild
export const dynamic = 'force-dynamic'

// A computed name keeps the bundler from inlining the build-time value of the variable
function runtimeEnv(name: string): string | undefined {
  return process.env[name]?.trim() || undefined
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  // Signed in already: straight into the app
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (user) redirect('/projects')

  const sp = await searchParams
  const googleSignIn = runtimeEnv(['NEXT_PUBLIC', 'GOOGLE_SIGN_IN'].join('_'))?.toLowerCase() === 'true'
  const captchaSiteKey = runtimeEnv(['NEXT_PUBLIC', 'TURNSTILE_SITE_KEY'].join('_')) ?? null

  return (
    <SiteLayout>
      <PageIntro
        eyebrow="Free trial"
        title="Start your free trial."
        lead={`Every feature for ${PRICING.trialDays} days, with no card needed. Label and photo reading work straight away; Sous Chef and the other AI tools run on your own Claude or OpenAI key.`}
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid gap-10 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="space-y-4">
          {sp.error === 'link' && (
            <div role="alert" className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              That confirmation link has expired or was already used. Sign up again with the same email and we’ll send a new one.
            </div>
          )}
          <SignupForm googleSignIn={googleSignIn} captchaSiteKey={captchaSiteKey} />
        </div>
        <aside className="rounded-2xl border border-gray-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-gray-900">How it works</h2>
          <ol className="mt-4 space-y-4 text-sm text-gray-700">
            <li>
              <div className="font-mono text-tang-700">01</div>
              Create your login and confirm your email.
            </li>
            <li>
              <div className="font-mono text-tang-700">02</div>
              Follow the short start-here checklist: an ingredient, a formula and its Nutrition Facts panel.
            </li>
            <li>
              <div className="font-mono text-tang-700">03</div>
              Before the trial ends, choose monthly or yearly billing at ${PRICING.monthly} per user a month or ${PRICING.yearly} per user a year.
            </li>
          </ol>
          <ul className="mt-6 space-y-2 border-t border-gray-200 pt-5 text-sm text-gray-700">
            {[
              `${PRICING.trialDays}-day free trial with every feature`,
              'No card needed to start',
              'Label and photo reading included; Sous Chef and the other AI tools on your own Claude or OpenAI key',
              'Private to your company; invite your team whenever you are ready',
            ].map(t => (
              <li key={t} className="flex items-start gap-2">
                <Check size={16} className="mt-0.5 shrink-0 text-lcd-600" />
                {t}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </SiteLayout>
  )
}
