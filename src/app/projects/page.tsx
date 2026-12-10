import { count, eq } from 'drizzle-orm'
import { requirePage, type AuthContext } from '@/lib/auth/context'
import { AppShell } from '@/components/app-shell'
import { ProjectList } from '@/components/projects/project-list'
import { canCreateAnyProject, isTeamAdmin } from '@/lib/team-access'
import { db } from '@/lib/db'
import { accountMembers, formulations, ingredients, projects } from '@/lib/db/schema'
import { teamAiAvailability } from '@/lib/ai/access'
import { ENTITLED_STATUSES } from '@/lib/billing/entitlement'
import { startHereComplete, startHereSteps } from '@/lib/start-here'

// The new-account checklist (lib/start-here.ts): owners and admins only, until every step is done
async function loadStartHere(ctx: AuthContext) {
  if (!isTeamAdmin(ctx.role)) return null
  const n = async (table: typeof ingredients | typeof projects | typeof formulations | typeof accountMembers) => {
    const [row] = await db.select({ n: count() }).from(table).where(eq(table.accountId, ctx.account.id))
    return row?.n ?? 0
  }
  const [ingredientCount, projectCount, formulationCount, members, ai] = await Promise.all([
    n(ingredients), n(projects), n(formulations), n(accountMembers), teamAiAvailability(ctx),
  ])
  const steps = startHereSteps({
    ingredients: ingredientCount,
    projects: projectCount,
    formulations: formulationCount,
    aiOn: ai === 'all',
    teamLogo: Boolean(ctx.account.logoPath),
    members,
    needsPlan: !ctx.account.billingExempt && ctx.account.plan === 'paid',
    subscribed: Boolean(ctx.subscription && ENTITLED_STATUSES.includes(ctx.subscription.status)),
  })
  return startHereComplete(steps) ? null : { accountId: ctx.account.id, steps }
}

export default async function ProjectsPage() {
  const ctx = await requirePage()
  const startHere = await loadStartHere(ctx).catch(e => {
    // The checklist is a nicety; never break the projects page over it
    console.error('[projects] start-here checklist failed:', e)
    return null
  })

  return (
    <AppShell userEmail={ctx.user.email} isPlatformAdmin={ctx.isPlatformAdmin}>
      <ProjectList canCreate={canCreateAnyProject(ctx.access)} startHere={startHere} />
    </AppShell>
  )
}
