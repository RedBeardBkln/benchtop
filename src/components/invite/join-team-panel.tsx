'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { btnPrimary, Field, inputCls } from '@/components/settings/ui'

// The invite page for someone who already has a Benchtop login (see lib/team-join.ts). Signed in
// with the invited email, they accept here; if they own a workspace they first see what closing
// it deletes and confirm by typing their email.

type Workspace = { name: string; counts: { projects: number; formulations: number; ingredients: number } }

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function SignOutAndReturn({ label = 'Sign out' }: { label?: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        await createClient().auth.signOut()
        router.refresh()
      }}
      className={btnPrimary}
    >
      {busy ? 'Signing out…' : label}
    </button>
  )
}

export function JoinTeamPanel({ token, email, teamName, workspace }: {
  token: string
  email: string
  teamName: string
  workspace: Workspace | null
}) {
  const router = useRouter()
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const confirmed = !workspace || confirm.trim().toLowerCase() === email.toLowerCase()

  async function accept(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!confirmed) return setError('Type your email exactly as shown to confirm.')
    setLoading(true)
    const res = await fetch('/api/invitations/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, confirmEmail: workspace ? confirm : undefined }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      setLoading(false)
      return setError(body?.error ?? `Something went wrong (${res.status})`)
    }
    router.push('/projects')
    router.refresh()
  }

  const c = workspace?.counts
  const hasWork = c && c.projects + c.formulations + c.ingredients > 0

  return (
    <form onSubmit={accept} className="space-y-4">
      <p className="text-sm text-gray-700">
        You’re signed in as <strong>{email}</strong>.
      </p>
      {workspace && (
        <div className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900 space-y-2">
          <p>
            Each login belongs to one team. Joining {teamName} <strong>permanently deletes</strong> your own
            workspace, {workspace.name}
            {hasWork
              ? `, including ${plural(c.projects, 'project')}, ${plural(c.formulations, 'formulation')} and ${plural(c.ingredients, 'ingredient')}.`
              : '. It has no projects, formulations or ingredients yet.'}
            {' '}Your work does not move to the team.
          </p>
          {hasWork && (
            <p>
              Want a copy first?{' '}
              <Link href="/settings/privacy" className="font-medium underline">Download your data</Link>
              {' '}in Settings, then come back to this link.
            </p>
          )}
        </div>
      )}
      {workspace && (
        <Field label={`Type ${email} to confirm`} htmlFor="confirmEmail">
          <input
            id="confirmEmail"
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            autoComplete="off"
            className={inputCls}
          />
        </Field>
      )}
      {error && (
        <div role="alert" className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{error}</div>
      )}
      <button type="submit" disabled={loading || !confirmed} className={`${btnPrimary} w-full justify-center`}>
        {loading ? 'Joining…' : workspace ? `Delete my workspace and join ${teamName}` : `Join ${teamName}`}
      </button>
    </form>
  )
}
