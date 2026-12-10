import { z } from 'zod'
import { passwordSchema } from '@/lib/account-schemas'

// Self-serve sign-up (/signup). Pure, so it is unit-testable; the server side is in
// lib/signup-server.ts and app/api/signup.

export const signupSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required').max(120),
  company: z.string().trim().max(120).optional().transform(v => v || undefined),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  password: passwordSchema,
  acceptTerms: z.literal(true, { error: 'You must accept the Terms and Privacy Policy' }),
  // Cloudflare Turnstile response; required whenever TURNSTILE_SECRET_KEY is set
  captchaToken: z.string().max(4096).optional(),
})
export type SignupInput = z.infer<typeof signupSchema>

/**
 * What the sign-up form stores on the new login (Supabase user_metadata) until the email is
 * confirmed. The account itself is only created then, from these values.
 */
export type SignupMetadata = {
  full_name: string
  company?: string
  signup_terms_version: string
  signup_privacy_version: string
  signup_accepted_at: string
}

export function signupMetadata(input: Pick<SignupInput, 'fullName' | 'company'>, versions: { terms: string; privacy: string }, now: Date): SignupMetadata {
  return {
    full_name: input.fullName,
    ...(input.company ? { company: input.company } : {}),
    signup_terms_version: versions.terms,
    signup_privacy_version: versions.privacy,
    signup_accepted_at: now.toISOString(),
  }
}

/** The details a new account is made from, read back from a login's metadata (Google or email) */
export function accountDetailsFromMetadata(meta: Record<string, unknown> | null | undefined, email: string | undefined) {
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined)
  const fullName = str(meta?.full_name) ?? str(meta?.name) ?? email?.split('@')[0] ?? 'New user'
  const company = str(meta?.company)
  const termsVersion = str(meta?.signup_terms_version)
  const privacyVersion = str(meta?.signup_privacy_version)
  const acceptedAt = str(meta?.signup_accepted_at)
  return {
    fullName,
    company,
    // Accepted on the sign-up form; a Google sign-up accepts on /accept-terms instead
    accepted: termsVersion && privacyVersion && acceptedAt && !Number.isNaN(Date.parse(acceptedAt))
      ? { termsVersion, privacyVersion, at: new Date(acceptedAt) }
      : null,
  }
}

/** Account name: the company if given, else the person's name */
export const newAccountName = (d: { fullName: string; company?: string }) => d.company || d.fullName
