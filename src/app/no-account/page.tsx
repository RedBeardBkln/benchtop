import { redirect } from 'next/navigation'
import { Logo } from '@/components/logo'
import { getContext } from '@/lib/auth/context'
import { SignOutButton } from '@/components/settings/sign-out-button'
import { CreateOwnAccountButton } from '@/components/create-own-account-button'
import { PAID_TRIAL_DAYS } from '@/lib/billing/plans'

// Landing page for a signed-in user who has no account (e.g. they were removed from a team, or
// creating their account failed when they confirmed their email). They can start their own.
export default async function NoAccountPage() {
  const result = await getContext()
  if (!result.ok && result.reason === 'unauthenticated') redirect('/login')
  // Users who do have an account have no business here
  if (result.ok || result.reason === 'not_entitled') redirect('/projects')
  if (result.reason === 'suspended') redirect('/suspended')

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md bg-white rounded-lg shadow-sm border border-gray-200 p-8 space-y-4">
        <Logo variant="wordmark" height={13} className="text-gray-600" />
        <h1 className="text-2xl font-semibold text-gray-900">No account found</h1>
        <p className="text-sm text-gray-600">
          You are signed in, but this login is not linked to a Benchtop account. If you expected to be on a teammate’s account,
          ask them to check your access. Or create your own account, with a {PAID_TRIAL_DAYS}-day free trial.
        </p>
        <div className="flex flex-wrap items-start gap-3">
          <CreateOwnAccountButton />
          <SignOutButton />
        </div>
      </div>
    </div>
  )
}
