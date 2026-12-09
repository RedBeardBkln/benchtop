import { AppShell } from '@/components/app-shell'
import { HelpNav, HelpSearch } from '@/components/help/help-ui'
import { SiteLayout } from '@/components/site/site-layout'
import { getContext, requirePage } from '@/lib/auth/context'

// Help is public: visitors and search engines read it inside the marketing site, and signed-in
// members read it inside the app (open to everyone with an account, subscribed or not, like
// Settings). The content is static text, so nothing here depends on who is reading.
export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const result = await getContext()

  if (!result.ok && result.reason === 'unauthenticated') {
    return (
      <SiteLayout>
        <div className="px-4 py-8 sm:px-6 sm:py-12 max-w-6xl mx-auto">
          <HelpHeader />
          <HelpBody>{children}</HelpBody>
        </div>
      </SiteLayout>
    )
  }

  // Signed in: the usual checks (no account, suspended, terms) still apply
  const ctx = await requirePage({ allowUnentitled: true })
  return (
    <AppShell userEmail={ctx.user.email} isPlatformAdmin={ctx.isPlatformAdmin}>
      <div className="px-4 py-5 sm:px-8 sm:py-8 max-w-6xl">
        <HelpHeader />
        <HelpBody>{children}</HelpBody>
      </div>
    </AppShell>
  )
}

function HelpHeader() {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-semibold text-gray-900">Help & FAQ</h1>
      <p className="text-sm text-gray-500 mt-1">Step-by-step guides for everything in Benchtop, and answers to common questions.</p>
    </div>
  )
}

function HelpBody({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mb-6 max-w-2xl">
        <HelpSearch />
      </div>
      <div className="flex flex-col lg:flex-row gap-6">
        <HelpNav />
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </>
  )
}
