import { NextRequest, NextResponse } from 'next/server'
import { lookupPackage, recordPackageEvent } from '@/lib/client-packages-server'

// The link page was opened in a browser. Sent by the page's script rather than logged when the page is
// served, so email link scanners and chat previews (which don't run scripts) don't count as views.

type Ctx = { params: Promise<{ token: string }> }

export async function POST(req: NextRequest, { params }: Ctx) {
  const { token } = await params
  const found = await lookupPackage(token)
  if (found) recordPackageEvent(found.pkg, found.firmName, 'viewed', req.headers)
  return new NextResponse(null, { status: 204 })
}
