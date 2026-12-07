import { NextRequest, NextResponse } from 'next/server'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import {
  ingredients,
  ingredientNutrients,
  ingredientAllergens,
  ingredientCerts,
  formulationLines,
  ingredientSuppliers,
  suppliers,
} from '@/lib/db/schema'
import { findSupplierByName } from '@/lib/suppliers-server'
import { and, desc, ilike, isNotNull, isNull, sql, eq } from 'drizzle-orm'
import { z } from 'zod'
import { duplicateResponse, findDuplicate, loadIdentityRows } from '@/lib/ingredient-duplicates'
import { duplicateCounts } from '@/lib/ingredient-identity'
import { formatIngredientName } from '@/lib/ingredient-name'
import { canonicalTerm, categoryOptions } from '@/lib/ingredient-categories'
import { loadTaxonomyEntries } from '@/lib/ingredient-taxonomy'

// Safety cap on one response; far above any real library
const MAX_LIST = 10000

export async function GET(request: NextRequest) {
  const auth = await requireApi()
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const q = request.nextUrl.searchParams.get('q')?.trim()
  // ?archived=1 lists only archived ingredients; otherwise they're left out (library list and pickers)
  const archived = request.nextUrl.searchParams.get('archived') === '1'
  // Searches (the pickers) ask for a handful; the library list gets everything
  const requested = parseInt(request.nextUrl.searchParams.get('limit') ?? '', 10)
  const limit = q
    ? Math.min(Math.max(Number.isFinite(requested) ? requested : 50, 1), 50)
    : Math.min(Math.max(Number.isFinite(requested) ? requested : MAX_LIST, 1), MAX_LIST)

  try {
    const formulationCountSq = db
      .select({ ingredientId: formulationLines.ingredientId, cnt: sql<number>`count(*)::int`.as('cnt') })
      .from(formulationLines)
      .where(sql`${formulationLines.ingredientId} in (select ${ingredients.id} from ${ingredients} where ${ingredients.accountId} = ${ctx.account.id})`)
      .groupBy(formulationLines.ingredientId)
      .as('fc')

    const rows = await db
      .select({
        id: ingredients.id,
        name: ingredients.name,
        sourceType: ingredients.sourceType,
        fdcId: ingredients.fdcId,
        verification: ingredients.verification,
        naturallyDerived: ingredients.naturallyDerived,
        defaultCostPerKg: ingredients.defaultCostPerKg,
        stockG: ingredients.stockG,
        notes: ingredients.notes,
        labelName: ingredients.labelName,
        brandName: ingredients.brandName,
        supplierName: ingredients.supplierName,
        itemCode: ingredients.itemCode,
        category: ingredients.category,
        subcategory: ingredients.subcategory,
        microCategory: ingredients.microCategory,
        onHand: ingredients.onHand,
        archivedAt: ingredients.archivedAt,
        createdAt: ingredients.createdAt,
        updatedAt: ingredients.updatedAt,
        formulationCount: sql<number>`coalesce(${formulationCountSq.cnt}, 0)`,
      })
      .from(ingredients)
      .leftJoin(formulationCountSq, eq(formulationCountSq.ingredientId, ingredients.id))
      .where(
        and(
          eq(ingredients.accountId, ctx.account.id),
          archived ? isNotNull(ingredients.archivedAt) : isNull(ingredients.archivedAt),
          q ? ilike(ingredients.name, `%${q}%`) : undefined,
        ),
      )
      // A search (the formulation pickers) lists what's physically on hand first
      .orderBy(...(q ? [desc(ingredients.onHand)] : []), desc(ingredients.createdAt))
      .limit(limit)

    // Flag entries that share name + brand + supplier + item code with another entry. Computed over the
    // whole library (not just this page/search) so a filtered list still shows the flag.
    const dupes = duplicateCounts(await loadIdentityRows(ctx.account.id))
    return NextResponse.json(rows.map(r => ({ ...r, duplicateCount: dupes.get(r.id) ?? 0 })))
  } catch (err) {
    console.error('GET /api/ingredients error:', err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

const createSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(255),
  sourceType: z.enum(['manual', 'supplier']).default('manual'),
  naturallyDerived: z.boolean().default(true),
  notes: z.string().max(2000).optional(),
  // 0 is valid for newly added ingredients with unknown/placeholder cost.
  defaultCostPerKg: z.number().min(0).optional(),
  moisturePct: z.number().min(0).max(100).optional(),
  labelName: z.string().trim().max(500).optional(),
  brandName: z.string().trim().max(255).optional(),
  supplierName: z.string().trim().max(255).optional(),
  // Also link the ingredient to the supplier named above: the account's supplier with that name,
  // or a new supplier when there isn't one. An archived supplier with that name isn't linked.
  linkSupplier: z.boolean().default(false),
  itemCode: z.string().trim().max(100).optional(),
  // Grams per mL, for showing formula amounts by volume
  densityGPerMl: z.number().positive().max(100).optional(),
  // Grams in stock; omitted when stock isn't tracked
  stockG: z.number().min(0).optional(),
  onHand: z.boolean().default(false),
  category: z.string().trim().max(120).optional(),
  subcategory: z.string().trim().max(120).optional(),
  microCategory: z.string().trim().max(120).optional(),
})

export async function POST(request: NextRequest) {
  const auth = await requireApi({ libraryEdit: true })
  if (!auth.ok) return auth.res
  const { ctx } = auth

  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })

  const parsed = createSchema.safeParse(body)
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors
    const firstError =
      Object.values(fieldErrors).flat().find(Boolean) ??
      parsed.error.flatten().formErrors[0] ??
      'Invalid ingredient input'
    return NextResponse.json({ error: firstError }, { status: 400 })
  }

  const d = { ...parsed.data, name: formatIngredientName(parsed.data.name) }
  try {
    // An existing supplier with this name is linked, and its spelling is used on the ingredient
    const linkName = d.linkSupplier ? d.supplierName?.trim() : ''
    const existingSupplier = linkName ? await findSupplierByName(ctx.account.id, linkName) : null
    if (existingSupplier) d.supplierName = existingSupplier.name

    const dupe = await findDuplicate(ctx.account.id, d)
    if (dupe) return duplicateResponse(d, dupe)

    // New values are allowed; ones matching an existing value (ignoring case) take its spelling.
    // Lower levels only go with a category, as on the edit form.
    const known = d.category ? await loadTaxonomyEntries(ctx.account.id) : []
    const category = d.category ? canonicalTerm(d.category, categoryOptions(known)) : null
    const subcategory = category ? canonicalTerm(d.subcategory, known.map(k => k.subcategory)) : null
    const microCategory = category ? canonicalTerm(d.microCategory, known.map(k => k.microCategory)) : null

    const row = await db.transaction(async tx => {
      const [created] = await tx
        .insert(ingredients)
        .values({
          accountId: ctx.account.id,
          name: d.name,
          sourceType: d.sourceType,
          naturallyDerived: d.naturallyDerived,
          notes: d.notes,
          labelName: d.labelName || null,
          brandName: d.brandName || null,
          supplierName: d.supplierName || null,
          itemCode: d.itemCode || null,
          verification: 'unverified',
          defaultCostPerKg: d.defaultCostPerKg?.toString(),
          moisturePct: d.moisturePct?.toString(),
          densityGPerMl: d.densityGPerMl?.toString(),
          stockG: d.stockG?.toString(),
          onHand: d.onHand,
          category,
          subcategory,
          microCategory,
        })
        .returning()

      if (linkName && !existingSupplier?.archivedAt) {
        let supplierId = existingSupplier?.id
        if (!supplierId) {
          const [s] = await tx
            .insert(suppliers)
            .values({ accountId: ctx.account.id, name: linkName })
            .returning({ id: suppliers.id })
          supplierId = s.id
        }
        await tx.insert(ingredientSuppliers).values({ ingredientId: created.id, supplierId })
      }
      return created
    })

    return NextResponse.json(row, { status: 201 })
  } catch (err) {
    console.error('POST /api/ingredients error:', err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
