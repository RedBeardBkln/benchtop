import { NextRequest, NextResponse } from 'next/server'
import { lookupPackage } from '@/lib/client-packages-server'
import { sendAccessCode } from '@/lib/package-access-server'

// "Email me a code" on a package's link page: a form POST naming which of the package's recipients
// (by place in the list) to send a one-time code to. Answers by sending the browser back to the page.

type Ctx = { params: Promise<{ token: string }> }

export async function POST(req: NextRequest, { params }: Ctx) {
  const { token } = await params
  const page = new URL(`/package/${encodeURIComponent(token)}`, req.nextUrl.origin)
  const found = await lookupPackage(token)
  if (!found || found.state !== 'ready') return NextResponse.redirect(page, 303)

  const form = await req.formData().catch(() => null)
  const to = Number(form?.get('to') ?? 0)
  const result = await sendAccessCode(found.pkg, found.firmName, Number.isInteger(to) ? to : -1, req.headers)
    .catch((e): 'error' => {
      console.error('[client-package] could not send an access code', e)
      return 'error'
    })
  page.searchParams.set('to', String(to))
  // 'too_soon' means a code went out under a minute ago: show the code box as if just sent
  if (result === 'sent' || result === 'too_soon') page.searchParams.set('sent', result === 'sent' ? '1' : 'recent')
  else page.searchParams.set('code_error', result)
  return NextResponse.redirect(page, 303)
}
