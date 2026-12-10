import { escapeHtml } from '@/lib/email'
import { LEGAL_ENTITY_NAME } from '@/lib/legal'

// The branded frame for Benchtop's own emails (welcome, sign-up confirmation): the lime header
// with the wordmark, a white card and a small footer. Inline styles and tables only, since email
// clients ignore stylesheets. The wordmark is served from public/email.

export const EMAIL_COLORS = {
  lime: '#D6F55A',
  ink: '#16200E',
  paper: '#FBF8EC',
  muted: '#52683F',
  body: '#3b4a2e',
  faint: '#71865C',
  rule: '#E1E7D9',
} as const

export const EMAIL_FONT = 'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif'

const C = EMAIL_COLORS

export const emailDomain = (origin: string) => origin.replace(/^https?:\/\//, '')

/** The plain-text sign-off line every branded email ends with */
export const emailTextFooter = (origin: string) => `${LEGAL_ENTITY_NAME} · ${emailDomain(origin)}`

/** A dark button with lime text; works in Outlook because the color sits on the cell */
export function emailButton(href: string, label: string, margin = '22px 0 28px'): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:${margin}"><tr>
        <td style="background:${C.ink};border-radius:8px"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 22px;${EMAIL_FONT};font-size:15px;font-weight:700;color:${C.lime};text-decoration:none">${escapeHtml(label)}</a></td>
      </tr></table>`
}

/**
 * Wraps body rows in the branded frame. `rows` is trusted HTML made of `<tr><td>` rows for the
 * card (escape anything user-supplied before passing it in). `preheader` is the inbox preview.
 */
export function brandedEmailHtml(p: { origin: string; title: string; preheader: string; rows: string }): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(p.title)}</title></head>
<body style="margin:0;padding:0;background:${C.paper}">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(p.preheader)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.paper}"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width:600px;width:100%;background:#ffffff;border:1.5px solid ${C.ink};border-radius:12px;overflow:hidden">
    <tr><td style="background:${C.lime};padding:26px 32px 22px">
      <a href="${escapeHtml(p.origin)}"><img src="${escapeHtml(p.origin)}/email/benchtop-wordmark-ink.png" width="200" height="30" alt="Benchtop" style="display:block;border:0;width:200px;height:30px"></a>
      <div style="${EMAIL_FONT};margin-top:12px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#384D28">Formulation, from bench to label.</div>
    </td></tr>${p.rows}
    <tr><td style="padding:16px 32px;border-top:1px solid ${C.rule};${EMAIL_FONT};font-size:12px;color:${C.faint}">
      ${escapeHtml(LEGAL_ENTITY_NAME)} &middot; <a href="${escapeHtml(p.origin)}" style="color:${C.faint}">${escapeHtml(emailDomain(p.origin))}</a>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`
}
