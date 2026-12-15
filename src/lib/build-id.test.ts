import { describe, expect, it } from 'vitest'
import { isNewBuild } from './build-id'

describe('isNewBuild', () => {
  it('spots a different live build', () => {
    expect(isNewBuild('abc123', 'def456')).toBe(true)
  })
  it('is quiet when the build is the same', () => {
    expect(isNewBuild('abc123', 'abc123')).toBe(false)
  })
  it('is off when either side is unknown (local runs, odd responses)', () => {
    expect(isNewBuild('', 'def456')).toBe(false)
    expect(isNewBuild('abc123', '')).toBe(false)
    expect(isNewBuild('abc123', undefined)).toBe(false)
    expect(isNewBuild('abc123', 42)).toBe(false)
  })
})
