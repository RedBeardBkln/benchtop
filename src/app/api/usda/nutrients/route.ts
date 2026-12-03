import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireApi } from '@/lib/auth/context'
import { db } from '@/lib/db'
import { nutrients } from '@/lib/db/schema'
import { fetchFdcFood, parseUsdaNutrients } from '@/lib/usda-import'

// A USDA food's nutrients, mapped to the library's nutrients, per 100 g. Nothing is saved:
// "Edit nutrients" puts them in the editor for the user to check and save.

const bodySchema = z.object({
  fdcId: z.number().int().positive(),
  fallbackFood: z.object({
    description: z.string().max(500),
    foodNutrients: z.array(z.unknown()).max(500).optional(),
  }).optional(),
})

export async function POST(req: NextRequest) {
  const auth = await requireApi({ libraryEdit: true })
  if (!auth.ok) return auth.res

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a USDA food' }, { status: 400 })
  const { fdcId, fallbackFood } = parsed.data

  const apiKey = process.env.USDA_FDC_API_KEY
  if (!apiKey) {
    console.error('USDA_FDC_API_KEY is not set in environment')
    return NextResponse.json({ error: 'USDA API key not configured on server' }, { status: 500 })
  }

  let food: Record<string, unknown>
  try {
    food = await fetchFdcFood(fdcId, apiKey, fallbackFood)
  } catch (err) {
    console.error('USDA nutrients fetch error:', err)
    const message = err instanceof Error ? err.message : 'USDA lookup failed'
    return NextResponse.json({ error: message }, { status: /rate limit/i.test(message) ? 429 : 502 })
  }

  const library = await db.select({ id: nutrients.id, fdcNutrientNumber: nutrients.fdcNutrientNumber }).from(nutrients)
  const nutrientMap = new Map(library.filter(n => n.fdcNutrientNumber != null).map(n => [n.fdcNutrientNumber!, n.id]))
  const rows = parseUsdaNutrients((food.foodNutrients as unknown[]) ?? [], nutrientMap, fdcId)

  return NextResponse.json({
    fdcId,
    description: typeof food.description === 'string' ? food.description : `FDC ${fdcId}`,
    sourceRef: `USDA FDC ${fdcId}`,
    sourceUrl: `https://fdc.nal.usda.gov/food-details/${fdcId}/nutrients`,
    nutrients: rows.map(r => ({ nutrientId: r.nutrientId, amountPer100g: Number(r.amountPer100g) })),
  })
}
