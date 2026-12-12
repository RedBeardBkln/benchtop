import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { isAdminConfigured } from '@/lib/supabase/admin'
import { acceptTeamInvite } from '@/lib/team-join-server'

// A signed-in person who already has a login accepts a team invitation sent to their email.
// Needs a session but no account (requireApi would turn away someone whose trial has ended or who
// has no workspace). If they own a workspace it is closed as they join: see lib/team-join.ts.

const acceptSchema = z.object({
  token: z.string().min(1).max(200),
  confirmEmail: z.string().max(320).optional(),
})

export async function POST(req: NextRequest) {
  const parsed = acceptSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isAdminConfigured()) {
    return NextResponse.json({ error: 'Joining a team is not available in this environment', code: 'not_configured' }, { status: 503 })
  }

  const result = await acceptTeamInvite({ token: parsed.data.token, user: { id: user.id, email: user.email }, confirmEmail: parsed.data.confirmEmail })
  if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status })
  return NextResponse.json({ ok: true })
}
