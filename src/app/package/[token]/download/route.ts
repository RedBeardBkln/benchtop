import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/admin'
import { PACKAGE_BUCKET, lookupPackage, recordPackageEvent } from '@/lib/client-packages-server'
import { accessCookieName, hasAccess } from '@/lib/package-access-server'

// The package's zip, for whoever has the link. A form POST from the link page, so link scanners and
// previews (which only GET) don't count as downloads. Needs the access cookie set by entering the
// emailed code (lib/package-access-server.ts). Logs the download, then hands over a short-lived
// signed URL to the stored file.

type Ctx = { params: Promise<{ token: string }> }

export async function POST(req: NextRequest, { params }: Ctx) {
  const { token } = await params
  const page = new URL(`/package/${encodeURIComponent(token)}`, req.nextUrl.origin)
  const found = await lookupPackage(token)
  if (!found || found.state !== 'ready' || found.pkg.fileRemovedAt) return NextResponse.redirect(page, 303)
  // No code entered (or it ran out): back to the page, which asks for one
  if (!hasAccess(found.pkg.id, req.cookies.get(accessCookieName(found.pkg.id))?.value)) return NextResponse.redirect(page, 303)

  const { data, error } = await getSupabaseAdmin().storage.from(PACKAGE_BUCKET)
    .createSignedUrl(found.pkg.storagePath, 120, { download: found.pkg.fileName })
  if (error || !data) {
    console.error('[client-package] could not sign the download', error?.message)
    page.searchParams.set('error', '1')
    return NextResponse.redirect(page, 303)
  }
  recordPackageEvent(found.pkg, found.firmName, 'downloaded', req.headers)
  return NextResponse.redirect(data.signedUrl, 303)
}
