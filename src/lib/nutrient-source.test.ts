import { describe, expect, it } from 'vitest'
import { matchPageNutrients, nutrientSourceFor, nutrientSourceUrlFor } from './nutrient-source'

describe('nutrientSourceFor', () => {
  it('gives a changed value the new source reference', () => {
    expect(nutrientSourceFor({ amount: '12', sourceRef: 'COA 2024', originalAmount: '10' }, 'COA 2026')).toBe('COA 2026')
  })
  it('keeps the old note on an untouched value', () => {
    expect(nutrientSourceFor({ amount: '10', sourceRef: 'COA 2024', originalAmount: '10.0' }, 'COA 2026')).toBe('COA 2024')
  })
  it('keeps the old note on a changed value when no new reference is typed', () => {
    expect(nutrientSourceFor({ amount: '12', sourceRef: 'COA 2024', originalAmount: '10' }, '  ')).toBe('COA 2024')
  })
  it('uses the reference for new values, and the parsed note for parsed ones', () => {
    expect(nutrientSourceFor({ amount: '5', sourceRef: '' }, 'Spec sheet')).toBe('Spec sheet')
    expect(nutrientSourceFor({ amount: '5', sourceRef: '' }, '')).toBe('')
    expect(nutrientSourceFor({ amount: '5', sourceRef: 'Parsed from: COA', fromParse: true, originalAmount: '4' }, 'X'))
      .toBe('Parsed from: COA')
  })
})

describe('nutrientSourceUrlFor', () => {
  it('keeps the link while the value keeps its note', () => {
    const edit = { amount: '10', sourceRef: 'USDA FDC 1', originalAmount: '10', sourceUrl: 'https://fdc' }
    expect(nutrientSourceUrlFor(edit, 'USDA FDC 1')).toBe('https://fdc')
  })
  it('drops the link when the value takes a new source reference', () => {
    const edit = { amount: '12', sourceRef: 'USDA FDC 1', originalAmount: '10', sourceUrl: 'https://fdc' }
    expect(nutrientSourceUrlFor(edit, 'COA 2026')).toBeUndefined()
  })
})

describe('matchPageNutrients', () => {
  const library = [
    { id: 'p', name: 'Protein', unit: 'g' },
    { id: 'd', name: 'Vitamin D', unit: 'mcg' },
    { id: 's', name: 'Total Sugars', unit: 'g' },
  ]
  const canonical = (n: string) => (n.toLowerCase() === 'sugars' ? 'Total Sugars' : n.trim())
  const convert = (v: number, from: string, to: string) =>
    from === to ? v : from === 'IU' && to === 'mcg' ? v / 40 : null

  it('matches by name, converts units and reports what it could not use', () => {
    const r = matchPageNutrients(
      [
        { name: 'protein', amountPer100g: 25, unit: 'g' },
        { name: 'Sugars', amountPer100g: 4, unit: '' },
        { name: 'Vitamin D', amountPer100g: 400, unit: 'IU' },
        { name: 'Protein', amountPer100g: 1, unit: 'cups' },
        { name: 'Caffeine', amountPer100g: 80, unit: 'mg' },
      ],
      library, canonical, convert,
    )
    expect(r.matched).toEqual([
      { nutrientId: 'p', amountPer100g: 25 },
      { nutrientId: 's', amountPer100g: 4 },
      { nutrientId: 'd', amountPer100g: 10 },
    ])
    expect(r.unconvertible).toEqual(['Protein (cups → g)'])
    expect(r.unknown).toEqual(['Caffeine'])
  })
})
