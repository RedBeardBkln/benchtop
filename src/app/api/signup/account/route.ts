import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { ensureOwnAccount } from '@/lib/signup-server'
import { getAppOrigin } from '@/lib/app-url'

// For someone signed in without an account (removed from a team, or account creation failed when
// they confirmed): create their own. Only for a confirmed address, so this can't skip the
// confirmation email.
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const confirmed = Boolean(user.email_confirmed_at) || (user.identities ?? []).some(i => i.provider === 'google')
  if (!confirmed) {
    return NextResponse.json({ error: 'Please confirm your email first, using the link we sent you.', code: 'email_unconfirmed' }, { status: 403 })
  }
  try {
    await ensureOwnAccount(user, getAppOrigin(req.nextUrl.origin))
  } catch (e) {
    console.error('[signup account] failed:', e)
    return NextResponse.json({ error: 'We couldn’t create your account just now. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true }, { status: 201 })
}
