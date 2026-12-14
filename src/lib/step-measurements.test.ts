import { describe, expect, it } from 'vitest'
import { complementPct, hasExtraMeasurements, paramPatchError, stepMeasurementBoxes } from './step-measurements'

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

describe('hasExtraMeasurements', () => {
  it('is true when solids, shear or pressure has a value', () => {
    expect(hasExtraMeasurements({ solids_pct: '25' })).toBe(true)
    expect(hasExtraMeasurements({ shear: 'high' })).toBe(true)
    expect(hasExtraMeasurements({ pressure: '2 bar' })).toBe(true)
  })
  it('is false when they are empty, whatever else is set', () => {
    expect(hasExtraMeasurements({})).toBe(false)
    expect(hasExtraMeasurements({ solids_pct: ' ', ph: '4.2', temp_c: '80' })).toBe(false)
  })
})
