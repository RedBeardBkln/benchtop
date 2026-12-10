'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Script from 'next/script'
import { toast } from 'sonner'
import { MailCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { PASSWORD_MIN_LENGTH } from '@/lib/account-schemas'
import { Field, inputCls } from '@/components/settings/ui'
import { PasswordInput } from '@/components/password-input'
import { GoogleMark } from '@/components/google-mark'
import { siteBtnPrimary } from '@/components/site/site-layout'

// Cloudflare Turnstile, loaded only when a site key is set
type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove: (id: string) => void
}
declare global { interface Window { turnstile?: Turnstile } }

export function SignupForm({ googleSignIn, captchaSiteKey }: { googleSignIn: boolean; captchaSiteKey: string | null }) {
  const [fullName, setFullName] = useState('')
  const [company, setCompany] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)

  const [captchaToken, setCaptchaToken] = useState('')
  const [scriptReady, setScriptReady] = useState(false)
  const captchaEl = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)

  const renderCaptcha = useCallback(() => {
    if (!captchaSiteKey || !captchaEl.current || !window.turnstile || widgetId.current) return
    widgetId.current = window.turnstile.render(captchaEl.current, {
      sitekey: captchaSiteKey,
      callback: (t: string) => setCaptchaToken(t),
      'expired-callback': () => setCaptchaToken(''),
      'error-callback': () => setCaptchaToken(''),
    })
  }, [captchaSiteKey])

  useEffect(() => {
    if (scriptReady) renderCaptcha()
  }, [scriptReady, renderCaptcha])

  useEffect(() => () => {
    if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current)
  }, [])

  async function signUpWithGoogle() {
    setGoogleLoading(true)
    const { error: oauthError } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent('/projects')}`,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (oauthError) {
      toast.error(oauthError.message)
      setGoogleLoading(false)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!fullName.trim()) return setError('Full name is required')
    if (password.length < PASSWORD_MIN_LENGTH) return setError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
    if (password !== confirm) return setError('Passwords do not match')
    if (!accepted) return setError('You must accept the Terms and Privacy Policy')
    if (captchaSiteKey && !captchaToken) return setError('Please complete the check that you’re not a robot')

    setLoading(true)
    const res = await fetch('/api/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, company, email, password, acceptTerms: true, captchaToken: captchaToken || undefined }),
    })
    setLoading(false)
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      setError(body?.error ?? `Sign-up failed (${res.status})`)
      // A Turnstile token works once
      if (widgetId.current && window.turnstile) { window.turnstile.reset(widgetId.current); setCaptchaToken('') }
      return
    }
    setSentTo(email.trim())
  }

  if (sentTo) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center space-y-3">
        <MailCheck size={36} className="mx-auto text-lcd-600" />
        <h2 className="text-xl font-semibold text-gray-900">Check your email</h2>
        <p className="text-sm text-gray-600">
          We sent a confirmation link to <strong>{sentTo}</strong>. Open it to finish creating your account. It can
          take a minute to arrive; check your spam folder if you don’t see it.
        </p>
        <button type="button" onClick={() => setSentTo(null)} className="text-sm text-blue-600 hover:underline">
          Use a different email
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
      {captchaSiteKey && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onReady={() => setScriptReady(true)}
        />
      )}

      {googleSignIn && (
        <>
          <button
            type="button"
            onClick={signUpWithGoogle}
            disabled={googleLoading || loading}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-white text-gray-800 text-sm font-medium
                       border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500
                       disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <GoogleMark />
            {googleLoading ? 'Opening Google…' : 'Sign up with Google'}
          </button>
          <div className="my-5 flex items-center gap-3 text-xs text-gray-400" aria-hidden>
            <span className="h-px flex-1 bg-gray-200" />or with your email<span className="h-px flex-1 bg-gray-200" />
          </div>
        </>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="fullName">
            <input id="fullName" required maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} className={inputCls} autoComplete="name" />
          </Field>
          <Field label="Company (optional)" htmlFor="company">
            <input id="company" maxLength={120} value={company} onChange={e => setCompany(e.target.value)} className={inputCls} autoComplete="organization" />
          </Field>
        </div>
        <Field label="Work email" htmlFor="email">
          <input id="email" type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} className={inputCls} autoComplete="email" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" htmlFor="password" hint={`At least ${PASSWORD_MIN_LENGTH} characters`}>
            <PasswordInput id="password" required minLength={PASSWORD_MIN_LENGTH} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="Confirm password" htmlFor="confirm">
            <PasswordInput id="confirm" required value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
          </Field>
        </div>

        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} className="mt-1" />
          <span>
            I agree to the{' '}
            <Link href="/legal/terms" target="_blank" className="text-blue-600 hover:underline">Terms of Service</Link>{' '}
            and{' '}
            <Link href="/legal/privacy" target="_blank" className="text-blue-600 hover:underline">Privacy Policy</Link>.
          </span>
        </label>

        {captchaSiteKey && <div ref={captchaEl} />}

        {error && <div role="alert" className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{error}</div>}

        <button type="submit" disabled={loading || googleLoading} className={`${siteBtnPrimary} w-full justify-center`}>
          {loading ? 'Creating your account…' : 'Start free trial'}
        </button>
        <p className="text-xs text-gray-500 text-center">
          Already have an account? <Link href="/login" className="text-blue-600 hover:underline">Sign in</Link>
        </p>
      </form>
    </div>
  )
}
