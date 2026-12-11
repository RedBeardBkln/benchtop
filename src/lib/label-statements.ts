// Default ingredient and allergen statements for a Nutrition Facts Panel — pure, fully testable

export type LabelInfo = {
  labelName: string | null
  allergens: string[]
  subIngredients: string[]
}

export type StatementLine = {
  ingredientId: string
  ingredientName: string
  weightG: number
}

/**
 * One entry of the ingredient statement. A library ingredient keeps its own declared sub-ingredients
 * (`subs`) in parentheses wherever it moves; an entry with `children` is a group the user combined
 * on the panel, printed as "Name (child, child)".
 */
export type StatementItem = {
  id: string
  name: string
  weightG: number
  subs: string[]
  children: StatementItem[]
}

const byWeightDesc = (a: StatementItem, b: StatementItem) => b.weightG - a.weightG

/** One entry per ingredient in use, heaviest first, named by its label name when it has one. */
export function buildStatementItems(lines: StatementLine[], info: Map<string, LabelInfo>): StatementItem[] {
  const items = new Map<string, StatementItem>()
  for (const l of lines) {
    if (!(l.weightG > 0)) continue
    // The same ingredient on two lines is declared once, with their combined weight
    const existing = items.get(l.ingredientId)
    if (existing) { existing.weightG += l.weightG; continue }
    const i = info.get(l.ingredientId)
    items.set(l.ingredientId, {
      id: l.ingredientId,
      name: i?.labelName?.trim() || l.ingredientName,
      weightG: l.weightG,
      subs: i?.subIngredients ?? [],
      children: [],
    })
  }
  return [...items.values()].sort(byWeightDesc)
}

export function renderItem(item: StatementItem): string {
  const inner = item.children.length > 0 ? item.children.map(renderItem) : item.subs
  const name = item.name.trim()
  if (inner.length === 0) return name
  return name ? `${name} (${inner.join(', ')})` : `(${inner.join(', ')})`
}

export function renderStatement(items: StatementItem[]): string {
  return items.map(renderItem).filter(Boolean).join(', ')
}

/** Default statement text: heaviest first, label names, sub-ingredients in parentheses. */
export function ingredientStatement(lines: StatementLine[], info: Map<string, LabelInfo>): string {
  return renderStatement(buildStatementItems(lines, info))
}

export function isDescendingByWeight(items: StatementItem[]): boolean {
  return items.every((it, i) => i === 0 || it.weightG <= items[i - 1].weightG + 1e-9)
}

export function sortByWeight(items: StatementItem[]): StatementItem[] {
  return [...items].sort(byWeightDesc)
}

/** Move a top-level entry so it sits just before or after another. */
export function moveItem(
  items: StatementItem[], dragId: string, targetId: string, where: 'before' | 'after',
): StatementItem[] {
  if (dragId === targetId) return items
  const dragged = items.find(i => i.id === dragId)
  if (!dragged || !items.some(i => i.id === targetId)) return items
  const rest = items.filter(i => i.id !== dragId)
  const at = rest.findIndex(i => i.id === targetId) + (where === 'after' ? 1 : 0)
  return [...rest.slice(0, at), dragged, ...rest.slice(at)]
}

/**
 * Drop one top-level entry onto another. Onto a group it joins that group; onto a plain entry the two
 * become a new group named `groupName`, at the target's position. Children stay heaviest first.
 */
export function combineItems(
  items: StatementItem[], dragId: string, targetId: string, newId: string, groupName: string,
): StatementItem[] {
  if (dragId === targetId) return items
  const dragged = items.find(i => i.id === dragId)
  const target = items.find(i => i.id === targetId)
  if (!dragged || !target) return items
  const merged: StatementItem = target.children.length > 0
    ? { ...target, weightG: target.weightG + dragged.weightG, children: [...target.children, dragged].sort(byWeightDesc) }
    : {
        id: newId,
        name: groupName,
        weightG: target.weightG + dragged.weightG,
        subs: [],
        children: [target, dragged].sort(byWeightDesc),
      }
  return items.filter(i => i.id !== dragId).map(i => (i.id === targetId ? merged : i))
}

/** Break a group back into its entries, in its place. */
export function separateGroup(items: StatementItem[], groupId: string): StatementItem[] {
  return items.flatMap(i => (i.id === groupId && i.children.length > 0 ? i.children : [i]))
}

/** Take one entry out of a group and put it back in the list just after the group; a group left with one entry dissolves. */
export function removeFromGroup(items: StatementItem[], groupId: string, childId: string): StatementItem[] {
  return items.flatMap(i => {
    if (i.id !== groupId) return [i]
    const child = i.children.find(c => c.id === childId)
    if (!child) return [i]
    const remaining = i.children.filter(c => c.id !== childId)
    if (remaining.length <= 1) return [...remaining, child]
    return [{ ...i, weightG: i.weightG - child.weightG, children: remaining }, child]
  })
}

export function renameItem(items: StatementItem[], id: string, name: string): StatementItem[] {
  return items.map(i => {
    if (i.id === id) return { ...i, name }
    if (i.children.some(c => c.id === id)) return { ...i, children: renameItem(i.children, id, name) }
    return i
  })
}

/** Replace an entry's parenthetical sub-ingredients (on this label only). */
export function setSubIngredients(items: StatementItem[], id: string, subs: string[]): StatementItem[] {
  return items.map(i => {
    if (i.id === id) return { ...i, subs }
    if (i.children.some(c => c.id === id)) return { ...i, children: setSubIngredients(i.children, id, subs) }
    return i
  })
}

/** Split a typed ingredient list on commas that aren't inside parentheses or brackets; drops empty entries. */
export function splitIngredientList(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++
    else if ((ch === ')' || ch === ']') && depth > 0) depth--
    if (ch === ',' && depth === 0) { parts.push(current); current = '' }
    else current += ch
  }
  parts.push(current)
  return parts.map(p => p.trim()).filter(Boolean)
}

/** "Milk, Soy." from every declared allergen of the ingredients in use (the panel prints "Contains:"); empty when none. */
export function allergenStatement(lines: StatementLine[], info: Map<string, LabelInfo>): string {
  const byKey = new Map<string, string>()
  for (const l of lines) {
    if (!(l.weightG > 0)) continue
    for (const raw of info.get(l.ingredientId)?.allergens ?? []) {
      const a = raw.replace(/^custom:/i, '').trim()
      if (a && !byKey.has(a.toLowerCase())) byKey.set(a.toLowerCase(), a)
    }
  }
  const all = [...byKey.values()].sort((a, b) => a.localeCompare(b))
  return all.length > 0 ? `${all.join(', ')}.` : ''
}

/** How the ingredient statement is capitalized on the label. */
export const INGREDIENT_CASES = ['as-entered', 'title', 'sentence', 'entry', 'lower', 'upper'] as const
export type IngredientCase = (typeof INGREDIENT_CASES)[number]

export const INGREDIENT_CASE_LABELS: Record<IngredientCase, string> = {
  'as-entered': 'As entered',
  title: 'Title Case: Whole Milk, Cane Sugar',
  sentence: 'Sentence case: Whole milk, cane sugar',
  entry: 'Each ingredient capitalized: Whole milk, Cane sugar',
  lower: 'lowercase: whole milk, cane sugar',
  upper: 'UPPERCASE: WHOLE MILK, CANE SUGAR',
}

// A word keeps its apostrophes and "&" ("Brewer's", "FD&C"); hyphens and slashes separate words
const WORD = /[\p{L}\p{N}&'’]+/gu
// Short joining words Title Case leaves lowercase, unless one starts an entry
const MINOR_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'nor', 'of', 'on', 'or', 'the', 'to', 'with'])

/**
 * Words whose capitals carry meaning, kept as written: acronyms and codes ("FD&C", "DATEM", "pH", "D3", "B12")
 * and single capital letters ("Vitamin A"). Ignored when the whole statement was typed in capitals.
 */
function keepsItsCase(word: string): boolean {
  const letters = word.replace(/[^\p{L}]/gu, '')
  if (letters.length === 0) return false
  if (/\p{Lu}/u.test(letters.slice(1))) return true
  if (letters.length === 1 && /\p{Lu}/u.test(letters)) return true
  return /\p{N}/u.test(word) && /\p{Lu}/u.test(letters)
}

function capitalize(word: string): string {
  const lower = word.toLowerCase()
  const i = lower.search(/\p{L}/u)
  return i < 0 ? lower : lower.slice(0, i) + lower[i].toUpperCase() + lower.slice(i + 1)
}

/** Apply a capitalization style to a finished ingredient statement, sub-ingredients in parentheses included. */
export function formatIngredientCase(text: string, style: IngredientCase): string {
  if (style === 'as-entered') return text
  if (style === 'lower') return text.toLowerCase()
  if (style === 'upper') return text.toUpperCase()
  const allCaps = !/\p{Ll}/u.test(text)
  let first = true
  return text.replace(WORD, (word, offset: number) => {
    const isFirst = first
    first = false
    // An entry starts the statement, or follows a comma, semicolon, colon or opening parenthesis
    const before = text.slice(0, offset).trimEnd()
    const startsEntry = before === '' || /[,;:([]$/.test(before)
    if (!allCaps && keepsItsCase(word)) return word
    switch (style) {
      case 'title': return startsEntry || !MINOR_WORDS.has(word.toLowerCase()) ? capitalize(word) : word.toLowerCase()
      case 'sentence': return isFirst ? capitalize(word) : word.toLowerCase()
      case 'entry': return startsEntry ? capitalize(word) : word.toLowerCase()
    }
  })
}
