import { NextRequest, NextResponse } from 'next/server'
import { signupMetadata, signupSchema } from '@/lib/signup'
import { verifyCaptcha } from '@/lib/signup-server'
import { findAuthUserIdByEmail, getSupabaseAdmin, isAdminConfigured } from '@/lib/supabase/admin'
import { getAppOrigin } from '@/lib/app-url'
import { escapeHtml, sendEmail } from '@/lib/email'
import { PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal'
import { PAID_TRIAL_DAYS } from '@/lib/billing/plans'

// PUBLIC route (see middleware): self-serve sign-up. Checks Turnstile, makes an unconfirmed login
// that carries the form's details, and emails a confirmation link. The account is only created
// when that link is opened (app/auth/confirm), so an unconfirmed address never gets one.
// Someone who signed up before but never confirmed gets a fresh link (and the password they just
// chose); an address that is already confirmed is told to sign in.

const GENERIC_ERROR = 'We couldn’t create your account just now. Please try again in a few minutes.'

function clientIp(req: NextRequest): string | null {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip')
}

export async function POST(req: NextRequest) {
  const parsed = signupSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, { status: 400 })
  }
  const input = parsed.data

  if (!(await verifyCaptcha(input.captchaToken, clientIp(req)))) {
    return NextResponse.json({ error: 'Please complete the check that you’re not a robot, then try again.', code: 'captcha' }, { status: 400 })
  }
  if (!isAdminConfigured()) {
    return NextResponse.json({ error: 'Sign-up is not available in this environment', code: 'signup_not_configured' }, { status: 503 })
  }

  const admin = getSupabaseAdmin()
  const origin = getAppOrigin(req.nextUrl.origin)
  const data = signupMetadata(input, { terms: TERMS_VERSION, privacy: PRIVACY_VERSION }, new Date())

  let link: { hashedToken: string; type: 'signup' | 'magiclink' }
  const existingId = await findAuthUserIdByEmail(input.email)
  if (existingId) {
    const { data: found, error } = await admin.auth.admin.getUserById(existingId)
    if (error || !found.user) {
      console.error('[signup] getUserById failed:', error?.message)
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
    }
    if (found.user.email_confirmed_at) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in instead.', code: 'email_exists' },
        { status: 409 },
      )
    }
    // Signed up before and never confirmed: take the new details and send a fresh link
    const { error: updErr } = await admin.auth.admin.updateUserById(existingId, { password: input.password, user_metadata: data })
    if (updErr) {
      console.error('[signup] updating the unconfirmed login failed:', updErr.message)
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
    }
    const { data: gen, error: genErr } = await admin.auth.admin.generateLink({ type: 'magiclink', email: input.email })
    if (genErr || !gen.properties?.hashed_token) {
      console.error('[signup] magic link failed:', genErr?.message)
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
    }
    link = { hashedToken: gen.properties.hashed_token, type: 'magiclink' }
  } else {
    const { data: gen, error } = await admin.auth.admin.generateLink({
      type: 'signup',
      email: input.email,
      password: input.password,
      options: { data },
    })
    if (error || !gen.properties?.hashed_token) {
      const msg = error?.message?.toLowerCase() ?? ''
      if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
        return NextResponse.json(
          { error: 'An account with this email already exists. Please sign in instead.', code: 'email_exists' },
          { status: 409 },
        )
      }
      console.error('[signup] generateLink failed:', error?.message)
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
    }
    link = { hashedToken: gen.properties.hashed_token, type: 'signup' }
  }

  const confirmUrl = `${origin}/auth/confirm?${new URLSearchParams({ token_hash: link.hashedToken, type: link.type, next: '/projects' })}`
  const sent = await sendEmail(confirmationEmail(input.email, input.fullName, confirmUrl))
  if (!sent) return NextResponse.json({ error: 'We couldn’t send the confirmation email. Please try again in a few minutes.' }, { status: 502 })

  return NextResponse.json({ ok: true }, { status: 201 })
}

function confirmationEmail(to: string, name: string, url: string) {
  const first = name.split(/\s+/)[0] || name
  return {
    to: [to],
    subject: 'Confirm your email to start using Benchtop',
    text: [
      `Hi ${first},`,
      '',
      `Confirm your email to finish creating your Benchtop account. Your ${PAID_TRIAL_DAYS}-day free trial starts when you do.`,
      '',
      url,
      '',
      'The link works once. If it has expired, sign up again with the same email for a new one. If you didn’t sign up for Benchtop, you can ignore this email.',
    ].join('\n'),
    html: `<p>Hi ${escapeHtml(first)},</p>
<p>Confirm your email to finish creating your Benchtop account. Your ${PAID_TRIAL_DAYS}-day free trial starts when you do.</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 18px;background:#16200e;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600">Confirm my email</a></p>
<p style="color:#666;font-size:13px">The link works once. If it has expired, sign up again with the same email for a new one. If you didn’t sign up for Benchtop, you can ignore this email.</p>`,
  }
}
