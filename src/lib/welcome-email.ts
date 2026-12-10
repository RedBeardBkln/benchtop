import { escapeHtml } from '@/lib/email'
import { brandedEmailHtml, EMAIL_COLORS, EMAIL_FONT, emailButton, emailTextFooter } from '@/lib/email-brand'

// The welcome email every new self-serve account's owner gets once, however they signed up (see
// ensureOwnAccount in lib/signup-server.ts). Pure, so it is unit-testable. The frame comes from
// lib/email-brand.ts.

export const WELCOME_REPLY_TO = 'hello@benchtop.solutions'

export type WelcomeTip = { title: string; text: string; href: string; link: string }

/** The six things to try first, in the order a new account would do them */
export function welcomeTips(origin: string): WelcomeTip[] {
  return [
    {
      title: 'Snap a package',
      text: 'In Ingredients, click Scan photos and add pictures of the label, Nutrition Facts panel and ingredient list. Benchtop reads the name, nutrition, allergens and sub-ingredients for you. No AI key needed.',
      href: `${origin}/ingredients`, link: 'Go to Ingredients',
    },
    {
      title: 'Build a formula',
      text: 'Create a project, add a formulation and enter ingredients by weight. Percentages, batch size and nutrition stay in step as you change it, and every version is kept.',
      href: `${origin}/projects`, link: 'Go to Projects',
    },
    {
      title: 'See your Nutrition Facts panel',
      text: 'Each formulation builds a label-ready panel with FDA rounding applied, plus the ingredient statement and allergens, ready to export.',
      href: `${origin}/projects`, link: 'Open a formulation',
    },
    {
      title: 'Set nutrition targets',
      text: 'Give a project its targets once, such as protein per serving or a sugar limit, and check every version against them.',
      href: `${origin}/projects`, link: 'Open a project',
    },
    {
      title: 'Know your cost',
      text: 'Add ingredient prices and Benchtop works out the cost per batch, kilo, serving and package before anything leaves the bench.',
      href: `${origin}/ingredients`, link: 'Add prices',
    },
    {
      title: 'Ask Sous Chef',
      text: 'A food science assistant beside the formula you have open, for swaps, texture, shelf life and more. It runs on your team’s own Claude or OpenAI key: add one in Settings › AI.',
      href: `${origin}/settings/ai`, link: 'Turn on AI',
    },
  ]
}

const trialDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function welcomeEmail(p: { name: string; trialEndsAt: Date | null; origin: string }) {
  const first = p.name.trim().split(/\s+/)[0] || 'there'
  const tips = welcomeTips(p.origin)
  const app = `${p.origin}/projects`
  const trial = p.trialEndsAt
    ? `Your free trial runs until ${trialDate(p.trialEndsAt)}, with every feature and no card needed (AI tools like Sous Chef run on your own Claude or OpenAI key). Choose a plan in Settings › Billing whenever you’re ready.`
    : 'Every feature is ready for you.'

  const subject = 'Welcome to Benchtop'

  const text = [
    `Hi ${first},`,
    '',
    `Welcome to Benchtop. Your workspace is ready, and it’s private to your company. ${trial}`,
    '',
    `Open Benchtop: ${app}`,
    '',
    'Six ways to get started:',
    '',
    ...tips.flatMap((t, i) => [`${i + 1}. ${t.title}`, `   ${t.text}`, `   ${t.href}`, '']),
    'The Start here checklist on your Projects page walks you through the first steps.',
    '',
    'Questions, or something missing? Reply to this email and it comes straight to us.',
    '',
    'The Benchtop team',
    '',
    emailTextFooter(p.origin),
  ].join('\n')

  const C = EMAIL_COLORS
  const tipRows = tips.map((t, i) => `
<tr><td style="padding:0 0 18px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
    <td width="34" valign="top" style="padding-top:1px">
      <div style="width:26px;height:26px;line-height:26px;border-radius:6px;background:${C.ink};color:${C.lime};font:700 13px ui-monospace,Menlo,Consolas,monospace;text-align:center">${String(i + 1).padStart(2, '0')}</div>
    </td>
    <td valign="top" style="${EMAIL_FONT};font-size:15px;line-height:1.5;color:${C.ink}">
      <div style="font-weight:700">${escapeHtml(t.title)}</div>
      <div style="color:${C.body}">${escapeHtml(t.text)}</div>
      <a href="${escapeHtml(t.href)}" style="color:${C.muted};font-weight:600;text-decoration:underline">${escapeHtml(t.link)} &rarr;</a>
    </td>
  </tr></table>
</td></tr>`).join('')

  const html = brandedEmailHtml({
    origin: p.origin,
    title: subject,
    preheader: 'Your workspace is ready. Six ways to get started.',
    rows: `
    <tr><td style="padding:30px 32px 8px;${EMAIL_FONT};font-size:15px;line-height:1.6;color:${C.ink}">
      <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3">Welcome to Benchtop, ${escapeHtml(first)}.</h1>
      <p style="margin:0 0 14px">Your workspace is ready, and it’s private to your company. ${escapeHtml(trial)}</p>
      ${emailButton(app, 'Open Benchtop')}
      <h2 style="margin:0 0 16px;font-size:17px">Six ways to get started</h2>
    </td></tr>
    <tr><td style="padding:0 32px">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${tipRows}</table>
    </td></tr>
    <tr><td style="padding:4px 32px 28px;${EMAIL_FONT};font-size:15px;line-height:1.6;color:${C.ink}">
      <p style="margin:0 0 14px;padding:12px 14px;background:${C.paper};border-radius:8px">The <strong>Start here</strong> checklist on your Projects page walks you through the first steps.</p>
      <p style="margin:0 0 4px">Questions, or something missing? Reply to this email and it comes straight to us.</p>
      <p style="margin:0">The Benchtop team</p>
    </td></tr>`,
  })

  return { subject, text, html }
}
