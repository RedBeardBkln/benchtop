import { type EmailOtpType } from '@supabase/supabase-js'
import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/auth/next-path'
import { ensureOwnAccount } from '@/lib/signup-server'
import { getAppOrigin } from '@/lib/app-url'

// Email links land here: password resets, and the sign-up confirmation from /api/signup. Opening a
// sign-up link confirms the address, signs the person in, and creates their own account.
const SIGNUP_TYPES: EmailOtpType[] = ['signup', 'magiclink', 'email']

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const code = searchParams.get('code')
  const next = safeNextPath(searchParams.get('next'), '/')

  const supabase = await createClient()

  if (token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash, type })
    if (!error) {
      if (SIGNUP_TYPES.includes(type) && data.user) {
        try {
          await ensureOwnAccount(data.user, getAppOrigin(origin))
        } catch (e) {
          // They're signed in; /no-account offers to try again
          console.error('[auth confirm] creating the account failed:', e)
        }
      }
      return NextResponse.redirect(`${origin}${next}`)
    }
    if (SIGNUP_TYPES.includes(type)) return NextResponse.redirect(`${origin}/signup?error=link`)
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  return NextResponse.redirect(`${origin}/login?error=invalid-reset-link`)
}
