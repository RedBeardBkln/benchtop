'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { readErrorMessage } from '@/lib/utils'
import { btnPrimary } from '@/components/settings/ui'

// On /no-account: a signed-in person without an account starts their own (and its free trial)
export function CreateOwnAccountButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function create() {
    setBusy(true); setError('')
    const r = await fetch('/api/signup/account', { method: 'POST' })
    if (!r.ok) {
      setError(await readErrorMessage(r, 'Could not create your account'))
      setBusy(false)
      return
    }
    router.push('/projects')
    router.refresh()
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={create} disabled={busy} className={btnPrimary}>
        {busy ? 'Creating your account…' : 'Create my own account'}
      </button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  )
}
