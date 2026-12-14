// The change log of a formulation (every iteration of it), shown from the formula's Options menu.
// Pure rules, so they're unit-testable; writing and reading live in lib/formulation-log-server.ts.
//
// Entries are stored in audit_log (entity 'formulation', entity_id = the iteration's id) with a
// readable summary and details worked out when the change is made. Changes from before this log
// existed come from the activity log, which recorded who called which API and when, so those
// older entries say what kind of change it was but not the exact values.

export const FORMULATION_LOG_ENTITY = 'formulation'

/** What's stored in audit_log.after for a formulation change */
export type StoredChange = {
  summary: string
  details?: string[]
  /** The API path, so the matching activity-log row isn't listed twice */
  path?: string | null
}

export type LogEntry = {
  id: string
  at: string
  userId: string | null
  userName: string
  /** The iteration it happened on, when known */
  version: number | null
  summary: string
  details: string[]
  /** 'detailed' = recorded with the change; 'activity' = from the older activity log */
  source: 'detailed' | 'activity' | 'created'
  /** How many saves were folded into this entry (see mergeLog) */
  count?: number
}

const trim = (n: number, dp = 4) => String(Number(n.toFixed(dp)))
export const grams = (g: number) => `${trim(g, 2)} g`

export type LineSnapshot = { ingredientId: string; name: string; weightG: number }

/**
 * What changed in the formula's ingredient lines: added, removed and changed amounts, or just a
 * new order. The same ingredient can appear twice, so lines are matched by ingredient in order.
 */
export function describeLineChanges(before: LineSnapshot[], after: LineSnapshot[]): string[] {
  const key = (l: LineSnapshot, seen: Map<string, number>) => {
    const n = (seen.get(l.ingredientId) ?? 0) + 1
    seen.set(l.ingredientId, n)
    return `${l.ingredientId}#${n}`
  }
  const keyed = (lines: LineSnapshot[]) => {
    const seen = new Map<string, number>()
    return lines.map(l => ({ k: key(l, seen), l }))
  }
  const b = keyed(before)
  const a = keyed(after)
  const bMap = new Map(b.map(x => [x.k, x.l]))
  const aMap = new Map(a.map(x => [x.k, x.l]))

  const out: string[] = []
  for (const { k, l } of a) {
    const old = bMap.get(k)
    if (!old) out.push(`Added ${l.name} (${grams(l.weightG)})`)
    else if (Math.abs(old.weightG - l.weightG) > 1e-6) out.push(`${l.name}: ${grams(old.weightG)} → ${grams(l.weightG)}`)
  }
  for (const { k, l } of b) {
    if (!aMap.has(k)) out.push(`Removed ${l.name} (${grams(l.weightG)})`)
  }
  if (out.length === 0) {
    const order = (xs: { k: string }[]) => xs.map(x => x.k).join('|')
    if (order(b) !== order(a)) out.push('Changed the order of the ingredients')
  }
  return out
}

type HeaderValues = {
  name?: string | null
  servingSizeG?: number | string | null
  unitSizeG?: number | string | null
  batchSizeG?: number | string | null
  batchLocked?: boolean | null
  notes?: string | null
  iterationNote?: string | null
}

const num = (v: number | string | null | undefined) => (v == null || v === '' ? null : Number(v))
const sizeText = (v: number | null) => (v == null ? 'none' : grams(v))
const short = (s: string, max = 80) => (s.length > max ? `${s.slice(0, max - 1)}…` : s)

/**
 * Readable changes for an edit of the formulation's details. `patch` holds only the fields sent;
 * view preferences (grid columns, display unit) aren't changes to the formula and aren't listed.
 */
export function describeHeaderChanges(
  before: HeaderValues,
  patch: HeaderValues & { status?: 'draft' | 'locked'; archived?: boolean; iterationArchived?: boolean },
  wasLocked: boolean,
  wasArchived: boolean,
  wasIterationArchived: boolean,
): string[] {
  const out: string[] = []
  if (patch.name !== undefined && patch.name !== before.name) out.push(`Renamed from “${before.name}” to “${patch.name}”`)
  const sizes: Array<[keyof HeaderValues, string]> = [
    ['servingSizeG', 'Serving size'], ['unitSizeG', 'Package size'], ['batchSizeG', 'Batch size'],
  ]
  for (const [k, label] of sizes) {
    if (patch[k] === undefined) continue
    const o = num(before[k] as number | string | null), n = num(patch[k] as number | string | null)
    if (o === n || (o != null && n != null && Math.abs(o - n) < 1e-9)) continue
    out.push(`${label}: ${sizeText(o)} → ${sizeText(n)}`)
  }
  if (patch.batchLocked !== undefined && patch.batchLocked !== !!before.batchLocked) {
    out.push(patch.batchLocked ? 'Locked the batch size' : 'Unlocked the batch size')
  }
  if (patch.notes !== undefined && (patch.notes ?? '') !== (before.notes ?? '')) {
    out.push(patch.notes ? `Notes changed to “${short(patch.notes)}”` : 'Cleared the notes')
  }
  if (patch.iterationNote !== undefined && (patch.iterationNote ?? '') !== (before.iterationNote ?? '')) {
    out.push(patch.iterationNote ? `Iteration note changed to “${short(patch.iterationNote)}”` : 'Cleared the iteration note')
  }
  if (patch.status !== undefined && (patch.status === 'locked') !== wasLocked) {
    out.push(patch.status === 'locked' ? 'Finalized (locked) this iteration' : 'Unlocked this iteration for editing')
  }
  if (patch.archived !== undefined && patch.archived !== wasArchived) {
    out.push(patch.archived ? 'Archived the formulation' : 'Restored the formulation from the archive')
  }
  if (patch.iterationArchived !== undefined && patch.iterationArchived !== wasIterationArchived) {
    out.push(patch.iterationArchived ? 'Archived this iteration' : 'Restored this iteration')
  }
  return out
}

/** The one-line summary for a set of header changes */
export function headerSummary(details: string[]): string {
  if (details.length === 1) return details[0]
  return 'Updated the formulation details'
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A description of an older change from the activity log (method + API path), or null when the
 * call didn't change the formulation (a calculation, a search, the label-reverse wizard's own
 * draft) and shouldn't appear in its log.
 */
export function describeFormulationActivity(method: string, path: string): string | null {
  const parts = path.split('?')[0].split('/').filter(Boolean) // api, formulations, <id>, ...
  if (parts[0] !== 'api' || parts[1] !== 'formulations' || !UUID_RE.test(parts[2] ?? '')) return null
  const rest = parts.slice(3).filter(p => !UUID_RE.test(p))
  const area = rest.join('/')
  const m = method.toUpperCase()
  switch (area) {
    case '': return m === 'PATCH' ? 'Updated the formulation details' : null
    case 'lines': return m === 'PUT' ? 'Saved changes to the formula' : null
    case 'process-steps':
      if (m === 'POST') return 'Added a process step'
      if (m === 'PATCH') return 'Edited a process step'
      if (m === 'DELETE') return 'Deleted a process step'
      return null
    case 'process-steps/reorder': return 'Reordered the process steps'
    case 'notes':
      if (m === 'POST') return 'Added a note'
      if (m === 'PATCH') return 'Edited a note'
      if (m === 'DELETE') return 'Deleted a note'
      return null
    case 'iterate': return 'Created a new iteration from this one'
    case 'fork': return 'Copied this into a new formulation'
    case 'nfp-panels':
      if (m === 'POST') return 'Saved a Nutrition Facts panel'
      if (m === 'PUT') return 'Updated a saved Nutrition Facts panel'
      if (m === 'DELETE') return 'Deleted a saved Nutrition Facts panel'
      return null
    case 'complete-batch': return 'Logged a production run'
    case 'save-as-ingredient': return 'Saved this formula as an ingredient'
    default: return null
  }
}

// Consecutive saves of the same kind by the same person on the same iteration within this long
// read as one edit (a step instruction saves every pause in typing)
const MERGE_WINDOW_MS = 15 * 60 * 1000

const CHANGE_RE = /^(.*?): (.*) → (.*)$/

/**
 * Folds runs of the same change into one entry, newest first in and out. Details that read
 * "Label: old → new" keep the first old value and the last new one; a value changed and then
 * changed back drops out. Other details keep the latest of each label.
 */
export function mergeLog(newestFirst: LogEntry[]): LogEntry[] {
  const out: LogEntry[] = []
  for (const e of newestFirst) {
    const prev = out[out.length - 1]
    const mergeable = prev && e.source !== 'created' && prev.source === e.source
      && prev.userId === e.userId && prev.version === e.version && prev.summary === e.summary
      && new Date(prev.at).getTime() - new Date(e.at).getTime() < MERGE_WINDOW_MS
    if (!mergeable) {
      out.push({ ...e, details: [...e.details], count: e.count ?? 1 })
      continue
    }
    // prev is the later change; e happened before it
    const labelOf = (d: string) => d.match(CHANGE_RE)?.[1] ?? d.split(': ')[0]
    const merged = new Map<string, string>()
    for (const d of e.details) merged.set(labelOf(d), d)
    for (const d of prev.details) {
      const label = labelOf(d)
      const earlier = merged.get(label)
      const later = d.match(CHANGE_RE)
      const first = earlier?.match(CHANGE_RE)
      if (later && first) {
        merged.set(label, first[2] === later[3] ? '' : `${label}: ${first[2]} → ${later[3]}`)
      } else {
        merged.set(label, d)
      }
    }
    prev.details = [...merged.values()].filter(Boolean)
    prev.count = (prev.count ?? 1) + (e.count ?? 1)
    // The run started when the earliest save happened; keep the latest time on show
  }
  return out
}

/** Newest first; entries at the same moment keep a stable order */
export function sortLog(entries: LogEntry[]): LogEntry[] {
  return [...entries].sort((x, y) => (x.at === y.at ? x.id.localeCompare(y.id) : x.at < y.at ? 1 : -1))
}

// ---- Process steps ----

const PARAM_LABELS: Record<string, string> = {
  start_time: 'Start time', end_time: 'End time', ph: 'pH', temp_c: 'Temperature (°C)', time: 'Time',
  time_min: 'Time (min)', speed: 'Speed', notes: 'Step notes', solids_pct: 'Solids (%)', shear: 'Shear', pressure: 'Pressure',
}

export type StepSnapshot = {
  stepNo: number
  instruction: string
  params: Record<string, string> | null
  equipmentName: string | null
  lossType: string | null
  lossAmount: string | number | null
  lossUnit: string | null
  loss2Type: string | null
  loss2Amount: string | number | null
  loss2Unit: string | null
}

function oneLoss(type: string | null, amount: string | number | null, unit: string | null): string | null {
  if (type !== 'production' && type !== 'moisture') return null
  const n = amount == null ? null : Number(amount)
  const amt = n == null || !Number.isFinite(n) ? '' : ` ${trim(n, 2)}${unit === 'pct' ? '%' : ' g'}`
  return `${type === 'moisture' ? 'moisture' : 'production'} loss${amt}`
}

/** A step's losses in words, e.g. "moisture loss 12%, then production loss 5 g", or "none" */
export function lossText(s: Pick<StepSnapshot, 'lossType' | 'lossAmount' | 'lossUnit' | 'loss2Type' | 'loss2Amount' | 'loss2Unit'>): string {
  const parts = [oneLoss(s.lossType, s.lossAmount, s.lossUnit), oneLoss(s.loss2Type, s.loss2Amount, s.loss2Unit)].filter(Boolean)
  return parts.length ? parts.join(', then ') : 'none'
}

const quote = (s: string) => `“${short(s)}”`
const orNone = (v: string | null | undefined) => (v == null || v.trim() === '' ? 'none' : v.trim())

/** Each field of one step that changed, e.g. "pH: none → 4.2" */
export function describeStepChanges(before: StepSnapshot, after: StepSnapshot): string[] {
  const out: string[] = []
  if (before.instruction !== after.instruction) out.push(`Instruction: ${quote(before.instruction)} → ${quote(after.instruction)}`)
  const bp = before.params ?? {}, ap = after.params ?? {}
  for (const key of new Set([...Object.keys(bp), ...Object.keys(ap)])) {
    const o = orNone(bp[key]), n = orNone(ap[key])
    if (o !== n) out.push(`${PARAM_LABELS[key] ?? key.replace(/_/g, ' ')}: ${o} → ${n}`)
  }
  if ((before.equipmentName ?? '') !== (after.equipmentName ?? '')) {
    out.push(`Equipment: ${before.equipmentName ?? 'none'} → ${after.equipmentName ?? 'none'}`)
  }
  const lb = lossText(before), la = lossText(after)
  if (lb !== la) out.push(`Loss: ${lb} → ${la}`)
  return out
}

/** Which steps moved, as "“Mix dry ingredients”: step 1 → step 3" */
export function describeStepReorder(before: Array<{ id: string; stepNo: number; instruction: string }>, order: string[]): string[] {
  const out: string[] = []
  for (const s of [...before].sort((a, b) => a.stepNo - b.stepNo)) {
    const at = order.indexOf(s.id) + 1
    if (at > 0 && at !== s.stepNo) out.push(`${quote(s.instruction)}: step ${s.stepNo} → step ${at}`)
  }
  return out
}
