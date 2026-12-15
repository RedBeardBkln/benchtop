import { NextResponse } from 'next/server'
import { SERVER_BUILD_ID } from '@/lib/build-id'

// The build that's live now. Open tabs compare it with the build they loaded to know when
// Benchtop has been updated. Signed-in only (the middleware refuses visitors); it doesn't use
// requireApi so people whose trial has ended still learn about updates.
export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json({ buildId: SERVER_BUILD_ID }, { headers: { 'Cache-Control': 'no-store' } })
}
