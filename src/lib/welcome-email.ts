import { escapeHtml } from '@/lib/email'
import { LEGAL_ENTITY_NAME } from '@/lib/legal'

// The welcome email every new self-serve account's owner gets once, however they signed up (see
// ensureOwnAccount in lib/signup-server.ts). Pure, so it is unit-testable. Inline styles and
// tables only, since email clients ignore stylesheets; the brand's lime and ink colors.

export const WELCOME_REPLY_TO = 'hello@benchtop.solutions'

const LIME = '#D6F55A'
const INK = '#16200E'
const PAPER = '#FBF8EC'
const MUTED = '#52683F'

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
    ? `Your free trial runs until ${trialDate(p.trialEndsAt)}, with every feature and no card needed. Choose a plan in Settings › Billing whenever you’re ready.`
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
    `${LEGAL_ENTITY_NAME} · ${p.origin.replace(/^https?:\/\//, '')}`,
  ].join('\n')

  const font = 'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif'
  const tipRows = tips.map((t, i) => `
<tr><td style="padding:0 0 18px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
    <td width="34" valign="top" style="padding-top:1px">
      <div style="width:26px;height:26px;line-height:26px;border-radius:6px;background:${INK};color:${LIME};font:700 13px ui-monospace,Menlo,Consolas,monospace;text-align:center">${String(i + 1).padStart(2, '0')}</div>
    </td>
    <td valign="top" style="${font};font-size:15px;line-height:1.5;color:${INK}">
      <div style="font-weight:700">${escapeHtml(t.title)}</div>
      <div style="color:#3b4a2e">${escapeHtml(t.text)}</div>
      <a href="${escapeHtml(t.href)}" style="color:${MUTED};font-weight:600;text-decoration:underline">${escapeHtml(t.link)} &rarr;</a>
    </td>
  </tr></table>
</td></tr>`).join('')

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:${PAPER}">
<div style="display:none;max-height:0;overflow:hidden">Your workspace is ready. Six ways to get started.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${PAPER}"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width:600px;width:100%;background:#ffffff;border:1.5px solid ${INK};border-radius:12px;overflow:hidden">
    <tr><td style="background:${LIME};padding:26px 32px 22px">
      <a href="${escapeHtml(p.origin)}"><img src="${escapeHtml(p.origin)}/email/benchtop-wordmark-ink.png" width="200" height="30" alt="Benchtop" style="display:block;border:0;width:200px;height:30px"></a>
      <div style="${font};margin-top:12px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#384D28">Formulation, from bench to label.</div>
    </td></tr>
    <tr><td style="padding:30px 32px 8px;${font};font-size:15px;line-height:1.6;color:${INK}">
      <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3">Welcome to Benchtop, ${escapeHtml(first)}.</h1>
      <p style="margin:0 0 14px">Your workspace is ready, and it’s private to your company. ${escapeHtml(trial)}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 28px"><tr>
        <td style="background:${INK};border-radius:8px"><a href="${escapeHtml(app)}" style="display:inline-block;padding:12px 22px;${font};font-size:15px;font-weight:700;color:${LIME};text-decoration:none">Open Benchtop</a></td>
      </tr></table>
      <h2 style="margin:0 0 16px;font-size:17px">Six ways to get started</h2>
    </td></tr>
    <tr><td style="padding:0 32px">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${tipRows}</table>
    </td></tr>
    <tr><td style="padding:4px 32px 28px;${font};font-size:15px;line-height:1.6;color:${INK}">
      <p style="margin:0 0 14px;padding:12px 14px;background:${PAPER};border-radius:8px">The <strong>Start here</strong> checklist on your Projects page walks you through the first steps.</p>
      <p style="margin:0 0 4px">Questions, or something missing? Reply to this email and it comes straight to us.</p>
      <p style="margin:0">The Benchtop team</p>
    </td></tr>
    <tr><td style="padding:16px 32px;border-top:1px solid #E1E7D9;${font};font-size:12px;color:#71865C">
      ${escapeHtml(LEGAL_ENTITY_NAME)} &middot; <a href="${escapeHtml(p.origin)}" style="color:#71865C">${escapeHtml(p.origin.replace(/^https?:\/\//, ''))}</a>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`

  return { subject, text, html }
}
