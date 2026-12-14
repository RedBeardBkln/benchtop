import { describe, expect, it } from 'vitest'
import { complementPct, paramPatchError, stepHasDetails, stepMeasurementBoxes } from './step-measurements'

describe('solids and moisture', () => {
  it('always add up to 100', () => {
    expect(complementPct('25')).toBe('75')
    expect(complementPct('75')).toBe('25')
    expect(complementPct('12.345')).toBe('87.66')
    expect(complementPct('0')).toBe('100')
    expect(complementPct('100')).toBe('0')
  })
  it('gives nothing for a value that is not a percentage', () => {
    expect(complementPct('')).toBe('')
    expect(complementPct('abc')).toBe('')
    expect(complementPct('120')).toBe('')
    expect(complementPct('-5')).toBe('')
  })
  it('only accepts solids between 0 and 100, and lets it be cleared', () => {
    expect(paramPatchError({ solids_pct: '25' })).toBeNull()
    expect(paramPatchError({ solids_pct: '101' })).toMatch(/between 0 and 100/)
    expect(paramPatchError({ solids_pct: 'lots' })).toMatch(/between 0 and 100/)
    expect(paramPatchError({ solids_pct: null })).toBeNull()
  })
  it('prints moisture beside solids', () => {
    const labels = stepMeasurementBoxes({ solids_pct: '25' }, null).map(b => `${b.label}=${b.value}`)
    expect(labels).toContain('Solids (%)=25')
    expect(labels).toContain('Moisture (%)=75')
  })
})

describe('stepHasDetails', () => {
  const bare = { lossType: null, loss2Type: null, equipmentId: null, params: {} }
  it('is false for a step with only an instruction', () => {
    expect(stepHasDetails(bare)).toBe(false)
    expect(stepHasDetails({ ...bare, params: null })).toBe(false)
    expect(stepHasDetails({ ...bare, params: { ph: ' ', notes: '' } })).toBe(false)
  })
  it('is true with a loss or equipment', () => {
    expect(stepHasDetails({ ...bare, lossType: 'moisture' })).toBe(true)
    expect(stepHasDetails({ ...bare, loss2Type: 'production' })).toBe(true)
    expect(stepHasDetails({ ...bare, equipmentId: 'e1' })).toBe(true)
  })
  it('is true with any measurement filled in', () => {
    expect(stepHasDetails({ ...bare, params: { ph: '4.2' } })).toBe(true)
    expect(stepHasDetails({ ...bare, params: { solids_pct: '25' } })).toBe(true)
    expect(stepHasDetails({ ...bare, params: { notes: 'Stir well' } })).toBe(true)
  })
})
