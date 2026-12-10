import { escapeHtml } from '@/lib/email'
import { brandedEmailHtml, EMAIL_COLORS, EMAIL_FONT, emailButton, emailTextFooter } from '@/lib/email-brand'
import { PAID_TRIAL_DAYS } from '@/lib/billing/plans'

// The "confirm your email" message a password sign-up gets (app/api/signup). Pure, so it is
// unit-testable. Google sign-ups skip it: Google has already confirmed the address.

export function confirmationEmail(p: { name: string; url: string; origin: string }) {
  const first = p.name.trim().split(/\s+/)[0] || 'there'
  const subject = 'Confirm your email to start using Benchtop'
  const lead = `Confirm your email to finish creating your Benchtop account. Your ${PAID_TRIAL_DAYS}-day free trial starts when you do.`
  const fine = 'The link works once. If it has expired, sign up again with the same email for a new one. If you didn’t sign up for Benchtop, you can ignore this email.'
  const C = EMAIL_COLORS

  const text = [
    `Hi ${first},`,
    '',
    lead,
    '',
    `Confirm my email: ${p.url}`,
    '',
    fine,
    '',
    'The Benchtop team',
    '',
    emailTextFooter(p.origin),
  ].join('\n')

  const html = brandedEmailHtml({
    origin: p.origin,
    title: subject,
    preheader: `One click and your ${PAID_TRIAL_DAYS}-day free trial begins.`,
    rows: `
    <tr><td style="padding:30px 32px 28px;${EMAIL_FONT};font-size:15px;line-height:1.6;color:${C.ink}">
      <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3">Almost there, ${escapeHtml(first)}.</h1>
      <p style="margin:0 0 14px">${escapeHtml(lead)}</p>
      ${emailButton(p.url, 'Confirm my email', '22px 0 24px')}
      <p style="margin:0 0 6px;font-size:13px;color:${C.body}">Button not working? Paste this link into your browser:</p>
      <p style="margin:0 0 20px;font-size:13px;word-break:break-all"><a href="${escapeHtml(p.url)}" style="color:${C.muted}">${escapeHtml(p.url)}</a></p>
      <p style="margin:0;padding:12px 14px;background:${C.paper};border-radius:8px;font-size:13px;color:${C.body}">${escapeHtml(fine)}</p>
    </td></tr>`,
  })

  return { subject, text, html }
}
