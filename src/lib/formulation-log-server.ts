import { headers } from 'next/headers'
import { and, asc, eq, gte, inArray, lte, or } from 'drizzle-orm'
import { db } from '@/lib/db'
import { activityLog, auditLog, formulations, profiles } from '@/lib/db/schema'
import { getAuthEmails } from '@/lib/supabase/admin'
import { PATH_HEADER } from '@/lib/activity'
import {
  describeFormulationActivity, FORMULATION_LOG_ENTITY, mergeLog, sortLog, type LogEntry, type StoredChange,
} from '@/lib/formulation-log'

// Writing and reading the formulation change log (rules in lib/formulation-log.ts).

type Who = { account: { id: string }; user: { id: string } }

/**
 * Records a change to one iteration. Best effort, like the activity log: a failure is logged and
 * swallowed so it never stops the change itself. Call it after the change has been saved.
 */
export async function logFormulationChange(
  who: Who,
  formulationId: string,
  change: { action: string; summary: string; details?: string[] },
): Promise<void> {
  try {
    let path: string | null = null
    try { path = (await headers()).get(PATH_HEADER) } catch { /* outside a request */ }
    const after: StoredChange = {
      summary: change.summary.slice(0, 300),
      details: (change.details ?? []).slice(0, 50).map(d => d.slice(0, 300)),
      path,
    }
    await db.insert(auditLog).values({
      accountId: who.account.id,
      entity: FORMULATION_LOG_ENTITY,
      entityId: formulationId,
      action: change.action,
      after,
      userId: who.user.id,
    })
  } catch (err) {
    console.error('[formulation log] insert failed:', err)
  }
}

// An activity-log row and a detailed entry for the same call land within moments of each other
const SAME_CALL_MS = 15_000
// Older activity is matched to the person who created an iteration within this window
const CREATED_MATCH_MS = 120_000

/** The whole log of a formulation: every iteration, newest first. Callers check access first. */
export async function loadFormulationLog(accountId: string, familyId: string): Promise<LogEntry[]> {
  const family = await db
    .select({ id: formulations.id, version: formulations.version, createdAt: formulations.createdAt, projectId: formulations.projectId, parentId: formulations.parentFormulationId })
    .from(formulations)
    .where(and(eq(formulations.familyId, familyId), eq(formulations.accountId, accountId)))
    .orderBy(asc(formulations.version))
  if (family.length === 0) return []
  const ids = family.map(f => f.id)
  const versionOf = new Map(family.map(f => [f.id, f.version]))

  const [detailed, activity] = await Promise.all([
    db.select().from(auditLog).where(and(
      eq(auditLog.accountId, accountId),
      eq(auditLog.entity, FORMULATION_LOG_ENTITY),
      inArray(auditLog.entityId, ids),
    )),
    db.select().from(activityLog).where(and(
      eq(activityLog.accountId, accountId),
      eq(activityLog.entity, 'formulations'),
      inArray(activityLog.entityId, ids),
    )),
  ])

  const entries: LogEntry[] = []
  const detailedCalls: Array<{ userId: string | null; path: string; at: number }> = []
  for (const row of detailed) {
    const stored = (row.after ?? {}) as StoredChange
    if (stored.path) detailedCalls.push({ userId: row.userId, path: stored.path, at: row.at.getTime() })
    entries.push({
      id: row.id,
      at: row.at.toISOString(),
      userId: row.userId,
      userName: '',
      version: versionOf.get(row.entityId) ?? null,
      summary: stored.summary ?? row.action,
      details: stored.details ?? [],
      source: row.action === 'created' ? 'created' : 'detailed',
    })
  }

  // Older changes, from before the detailed log: skip calls that also have a detailed entry
  for (const row of activity) {
    const summary = describeFormulationActivity(row.method, row.path)
    if (!summary) continue
    const t = row.at.getTime()
    if (detailedCalls.some(c => c.userId === row.userId && c.path === row.path && Math.abs(c.at - t) < SAME_CALL_MS)) continue
    entries.push({
      id: row.id,
      at: row.at.toISOString(),
      userId: row.userId,
      userName: '',
      version: row.entityId ? versionOf.get(row.entityId) ?? null : null,
      summary,
      details: [],
      source: 'activity',
    })
  }

  // When each iteration was made, unless that was recorded in detail. Who made it comes from the
  // activity log: the call that created it lands just after its created_at.
  const createdLogged = new Set(detailed.filter(r => r.action === 'created').map(r => r.entityId))
  const needCreator = family.filter(f => !createdLogged.has(f.id))
  let creators: Array<{ userId: string; path: string; method: string; at: Date }> = []
  if (needCreator.length > 0) {
    creators = await db
      .select({ userId: activityLog.userId, path: activityLog.path, method: activityLog.method, at: activityLog.at })
      .from(activityLog)
      .where(and(
        eq(activityLog.accountId, accountId),
        eq(activityLog.method, 'POST'),
        or(...needCreator.map(f => and(
          gte(activityLog.at, new Date(f.createdAt.getTime() - 5_000)),
          lte(activityLog.at, new Date(f.createdAt.getTime() + CREATED_MATCH_MS)),
        ))),
      ))
  }
  for (const f of needCreator) {
    const created = f.createdAt.getTime()
    const candidates = creators.filter(r => {
      const dt = r.at.getTime() - created
      if (dt < -5_000 || dt > CREATED_MATCH_MS) return false
      return f.version === 1
        ? r.path.startsWith(`/api/projects/${f.projectId}/formulations`) || r.path.startsWith('/api/formulation-imports/commit') || /\/fork$/.test(r.path)
        : r.path.endsWith('/iterate') || r.path.startsWith('/api/sous-chef/')
    })
    candidates.sort((a, b) => Math.abs(a.at.getTime() - created) - Math.abs(b.at.getTime() - created))
    const parentVersion = f.parentId ? versionOf.get(f.parentId) : undefined
    entries.push({
      id: `created-${f.id}`,
      at: f.createdAt.toISOString(),
      userId: candidates[0]?.userId ?? null,
      userName: '',
      version: f.version,
      summary: f.version === 1 ? 'Created the formulation' : `Created v${f.version}${parentVersion ? ` from v${parentVersion}` : ''}`,
      details: [],
      source: 'created',
    })
  }

  // Names: the profile's full name, else the email, else "Someone" (e.g. a removed teammate)
  const userIds = [...new Set(entries.flatMap(e => (e.userId ? [e.userId] : [])))]
  const names = new Map<string, string>()
  if (userIds.length > 0) {
    const rows = await db.select({ userId: profiles.userId, fullName: profiles.fullName }).from(profiles).where(inArray(profiles.userId, userIds))
    for (const r of rows) if (r.fullName?.trim()) names.set(r.userId, r.fullName.trim())
    const missing = userIds.filter(id => !names.has(id))
    if (missing.length > 0) for (const [id, email] of await getAuthEmails(missing)) names.set(id, email)
  }
  for (const e of entries) e.userName = e.userId ? names.get(e.userId) ?? 'A former team member' : 'Not recorded'

  return mergeLog(sortLog(entries))
}
