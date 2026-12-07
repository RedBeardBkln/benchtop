import { NextRequest, NextResponse } from 'next/server'
import { lookupPackage } from '@/lib/client-packages-server'
import {
  ACCESS_TTL_SECONDS, accessCookieName, accessCookiePath, accessCookieValue, checkAccessCode,
} from '@/lib/package-access-server'

// The code box on a package's link page: a form POST of the emailed code. A right code sets the signed
// access cookie for this package's pages and goes back to the page, now open.

type Ctx = { params: Promise<{ token: string }> }

export async function POST(req: NextRequest, { params }: Ctx) {
  const { token } = await params
  const page = new URL(`/package/${encodeURIComponent(token)}`, req.nextUrl.origin)
  const found = await lookupPackage(token)
  if (!found || found.state !== 'ready') return NextResponse.redirect(page, 303)

  const form = await req.formData().catch(() => null)
  const code = String(form?.get('code') ?? '').slice(0, 20)
  const to = String(form?.get('to') ?? '0')
  const result = await checkAccessCode(found.pkg, code, req.headers)
    .catch((e): 'error' => {
      console.error('[client-package] could not check an access code', e)
      return 'error'
    })
  if (result !== 'ok') {
    page.searchParams.set('to', to)
    page.searchParams.set('sent', '1')
    page.searchParams.set('code_error', result)
    return NextResponse.redirect(page, 303)
  }

  const res = NextResponse.redirect(page, 303)
  res.cookies.set(accessCookieName(found.pkg.id), accessCookieValue(found.pkg.id), {
    httpOnly: true,
    secure: req.nextUrl.protocol === 'https:',
    sameSite: 'lax',
    path: accessCookiePath(token),
    maxAge: ACCESS_TTL_SECONDS,
  })
  return res
}
