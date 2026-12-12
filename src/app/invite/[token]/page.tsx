import Link from 'next/link'
import { Logo } from '@/components/logo'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { accounts } from '@/lib/db/schema'
import { InviteForm } from '@/components/invite/invite-form'
import { btnPrimary } from '@/components/settings/ui'
import { INVITE_FAILURE_MESSAGES } from '@/lib/invitations'
import { lookupInvite } from '@/lib/invitations-server'
import { asAccountPlan, describePlan } from '@/lib/billing/plans'
import { createClient } from '@/lib/supabase/server'
import { findAuthUserIdByEmail } from '@/lib/supabase/admin'
import { currentWorkspace } from '@/lib/team-join-server'
import { JOIN_BLOCK_MESSAGES } from '@/lib/team-join'
import { JoinTeamPanel, SignOutAndReturn } from '@/components/invite/join-team-panel'

// Public page. The token is validated server-side; the form re-validates on submit. A team
// invitation for an email that already has a login is accepted signed in (JoinTeamPanel) rather
// than by creating a login.
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const result = await lookupInvite(token)

  // Team invitations join an existing account
  let teamName: string | undefined
  if (result.ok && result.invite.accountId) {
    const [account] = await db
      .select({ name: accounts.name })
      .from(accounts)
      .where(eq(accounts.id, result.invite.accountId))
      .limit(1)
    teamName = account?.name
  }

  // Someone who already has a login: sign in as them, then join (see lib/team-join.ts)
  const existing = result.ok && result.invite.accountId && teamName
    ? await findAuthUserIdByEmail(result.invite.email)
    : null
  let signedIn: { id: string; email: string } | null = null
  if (existing) {
    const { data: { user } } = await (await createClient()).auth.getUser()
    if (user) signedIn = { id: user.id, email: user.email ?? '' }
  }
  const matches = Boolean(existing && signedIn && signedIn.id === existing)
  const workspace = matches ? await currentWorkspace(existing!) : null
  const alreadyOnTeam = Boolean(workspace && result.ok && workspace.accountId === result.invite.accountId)

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 py-8">
      <div className="w-full max-w-md bg-white rounded-lg shadow-sm border border-gray-200 p-8">
        <div className="mb-6">
          <Logo variant="wordmark" height={13} className="mb-5 text-gray-600" />
          <h1 className="text-2xl font-semibold text-gray-900">Join Benchtop</h1>
          <p className="text-sm text-gray-500 mt-1">
            {teamName ? `You have been invited to join the ${teamName} team.` : 'You have been invited to create an account.'}
          </p>
          {result.ok && !result.invite.accountId && (
            <p className="mt-3 rounded-md bg-green-50 border border-green-100 px-3 py-2 text-sm text-green-800">
              {describePlan(asAccountPlan(result.invite.plan), result.invite.freeDays)}, starting when you create your account.
            </p>
          )}
        </div>

        {result.ok && existing && teamName ? (
          !signedIn ? (
            <div className="space-y-4 text-sm text-gray-700">
              <p>
                <strong>{result.invite.email}</strong> already has a Benchtop login. Sign in with it to accept this invitation.
              </p>
              <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className={`${btnPrimary} w-full justify-center`}>
                Sign in to accept
              </Link>
            </div>
          ) : !matches ? (
            <div className="space-y-4 text-sm text-gray-700">
              <p>
                You’re signed in as <strong>{signedIn.email}</strong>, but this invitation is for{' '}
                <strong>{result.invite.email}</strong>. Sign out, then sign in with the invited email.
              </p>
              <SignOutAndReturn />
            </div>
          ) : alreadyOnTeam ? (
            <div className="space-y-4 text-sm text-gray-700">
              <p>You’re already on the {teamName} team.</p>
              <Link href="/projects" className={`${btnPrimary} w-full justify-center`}>Open Benchtop</Link>
            </div>
          ) : workspace?.block ? (
            <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              {JOIN_BLOCK_MESSAGES[workspace.block]}
            </div>
          ) : (
            <JoinTeamPanel
              token={token}
              email={result.invite.email}
              teamName={teamName}
              workspace={workspace ? { name: workspace.name, counts: workspace.counts } : null}
            />
          )
        ) : result.ok ? (
          <InviteForm token={token} email={result.invite.email} teamName={teamName} />
        ) : (
          <div className="space-y-4">
            <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              {INVITE_FAILURE_MESSAGES[result.reason]}
            </div>
            <Link href="/login" className="block text-center text-sm text-blue-600 hover:underline">
              Go to sign in
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
