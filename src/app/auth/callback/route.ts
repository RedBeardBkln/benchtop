import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/auth/next-path'
import { ensureOwnAccount } from '@/lib/signup-server'
import { getAppOrigin } from '@/lib/app-url'

// Where Supabase sends people back after "Continue with Google" (login and sign-up pages).
// Someone who already has a Benchtop account goes on in. A new Google login gets its own account
// (Google has confirmed the address) and then accepts the Terms on /accept-terms, which every
// page requires first. Supabase links a Google login to an existing email login with the same
// address, so that person keeps their account.

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const next = safeNextPath(searchParams.get('next'))
  const fail = (error: string) => NextResponse.redirect(`${origin}/login?error=${error}`)

  const code = searchParams.get('code')
  if (!code) return fail(searchParams.get('error') === 'access_denied' ? 'google-canceled' : 'google-failed')

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) {
    console.error('[auth callback] code exchange failed:', error?.message)
    return fail('google-failed')
  }

  try {
    const created = await ensureOwnAccount(data.user, getAppOrigin(origin))
    if (created) return NextResponse.redirect(`${origin}/projects`)
  } catch (e) {
    // Signed in without an account: /no-account offers to try again
    console.error('[auth callback] creating the account failed:', e)
  }
  return NextResponse.redirect(`${origin}${next}`)
}
