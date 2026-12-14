import { describe, expect, it } from 'vitest'
import {
  describeFormulationActivity, describeHeaderChanges, describeLineChanges, describeStepChanges, describeStepReorder,
  lossText, mergeLog, sortLog, type LogEntry, type StepSnapshot,
} from './formulation-log'

const ID = '11111111-2222-3333-4444-555555555555'
const STEP = '99999999-8888-7777-6666-555555555555'

describe('describeLineChanges', () => {
  const sugar = { ingredientId: 'a', name: 'Sugar', weightG: 100 }
  const salt = { ingredientId: 'b', name: 'Salt', weightG: 2 }
  it('lists added, removed and changed amounts', () => {
    expect(describeLineChanges([sugar, salt], [{ ...sugar, weightG: 120 }, { ingredientId: 'c', name: 'Oats', weightG: 50 }]))
      .toEqual(['Sugar: 100 g → 120 g', 'Added Oats (50 g)', 'Removed Salt (2 g)'])
  })
  it('notices a new order when nothing else changed', () => {
    expect(describeLineChanges([sugar, salt], [salt, sugar])).toEqual(['Changed the order of the ingredients'])
  })
  it('is empty when nothing changed', () => {
    expect(describeLineChanges([sugar], [sugar])).toEqual([])
  })
  it('tells apart the same ingredient used twice', () => {
    expect(describeLineChanges([sugar, sugar], [sugar, { ...sugar, weightG: 5 }])).toEqual(['Sugar: 100 g → 5 g'])
  })
})

describe('describeHeaderChanges', () => {
  const before = { name: 'Bar', servingSizeG: '40.0000', unitSizeG: null, batchSizeG: '1000', batchLocked: false, notes: null, iterationNote: null }
  it('lists real changes and ignores values sent unchanged', () => {
    expect(describeHeaderChanges(before, { name: 'Bar', servingSizeG: 45, batchSizeG: 1000 }, false, false, false))
      .toEqual(['Serving size: 40 g → 45 g'])
  })
  it('describes renames, locking and archiving', () => {
    expect(describeHeaderChanges(before, { name: 'Protein bar', status: 'locked', archived: true }, false, false, false)).toEqual([
      'Renamed from “Bar” to “Protein bar”', 'Finalized (locked) this iteration', 'Archived the formulation',
    ])
  })
  it('says nothing for view-only changes', () => {
    expect(describeHeaderChanges(before, {}, false, false, false)).toEqual([])
  })
})

const step = (over: Partial<StepSnapshot> = {}): StepSnapshot => ({
  stepNo: 1, instruction: 'Mix', params: {}, equipmentName: null,
  lossType: null, lossAmount: null, lossUnit: null, loss2Type: null, loss2Amount: null, loss2Unit: null, ...over,
})

describe('process steps', () => {
  it('describes each changed field', () => {
    expect(describeStepChanges(
      step({ params: { ph: '4.2' } }),
      step({ instruction: 'Mix well', params: { ph: '4.5', temp_c: '80' }, equipmentName: 'Mixer', lossType: 'moisture', lossAmount: '10', lossUnit: 'pct' }),
    )).toEqual([
      'Instruction: “Mix” → “Mix well”',
      'pH: 4.2 → 4.5',
      'Temperature (°C): none → 80',
      'Equipment: none → Mixer',
      'Loss: none → moisture loss 10%',
    ])
  })
  it('notices a cleared value', () => {
    expect(describeStepChanges(step({ params: { solids_pct: '25' } }), step({ params: {} }))).toEqual(['Solids (%): 25 → none'])
  })
  it('writes two losses in order', () => {
    expect(lossText(step({ lossType: 'moisture', lossAmount: '12', lossUnit: 'pct', loss2Type: 'production', loss2Amount: '5', loss2Unit: 'g' })))
      .toBe('moisture loss 12%, then production loss 5 g')
  })
  it('lists the steps a reorder moved', () => {
    const before = [{ id: 'x', stepNo: 1, instruction: 'Mix' }, { id: 'y', stepNo: 2, instruction: 'Bake' }]
    expect(describeStepReorder(before, ['y', 'x'])).toEqual(['“Mix”: step 1 → step 2', '“Bake”: step 2 → step 1'])
  })
})

describe('describeFormulationActivity', () => {
  it('describes older formulation changes', () => {
    expect(describeFormulationActivity('PUT', `/api/formulations/${ID}/lines`)).toBe('Saved changes to the formula')
    expect(describeFormulationActivity('PATCH', `/api/formulations/${ID}/process-steps/${STEP}`)).toBe('Edited a process step')
    expect(describeFormulationActivity('POST', `/api/formulations/${ID}/iterate`)).toBe('Created a new iteration from this one')
  })
  it('leaves out calls that change nothing', () => {
    expect(describeFormulationActivity('POST', `/api/formulations/${ID}/solve`)).toBeNull()
    expect(describeFormulationActivity('PUT', `/api/formulations/${ID}/reverse-draft`)).toBeNull()
    expect(describeFormulationActivity('POST', '/api/ingredients')).toBeNull()
  })
})

const entry = (over: Partial<LogEntry>): LogEntry => ({
  id: Math.random().toString(36), at: '2026-12-14T10:00:00.000Z', userId: 'u1', userName: 'Dana',
  version: 1, summary: 'Edited step 2', details: [], source: 'detailed', ...over,
})

describe('mergeLog', () => {
  it('folds a run of saves into one entry, from the first old value to the last new one', () => {
    const merged = mergeLog(sortLog([
      entry({ at: '2026-12-14T10:00:00.000Z', details: ['Instruction: “Mi” → “Mix”'] }),
      entry({ at: '2026-12-14T10:00:05.000Z', details: ['Instruction: “Mix” → “Mix well”'] }),
      entry({ at: '2026-12-14T10:00:09.000Z', details: ['Instruction: “Mix well” → “Mix well, 2 min”', 'pH: none → 4'] }),
    ]))
    expect(merged).toHaveLength(1)
    expect(merged[0].count).toBe(3)
    expect(merged[0].details).toEqual(['Instruction: “Mi” → “Mix well, 2 min”', 'pH: none → 4'])
  })
  it('drops a value that was changed and changed back', () => {
    const merged = mergeLog(sortLog([
      entry({ at: '2026-12-14T10:00:00.000Z', details: ['pH: 4 → 5'] }),
      entry({ at: '2026-12-14T10:01:00.000Z', details: ['pH: 5 → 4'] }),
    ]))
    expect(merged[0].details).toEqual([])
  })
  it('keeps changes by different people, iterations or kinds apart', () => {
    expect(mergeLog(sortLog([
      entry({ at: '2026-12-14T10:00:00.000Z' }),
      entry({ at: '2026-12-14T10:00:01.000Z', userId: 'u2' }),
      entry({ at: '2026-12-14T10:00:02.000Z', version: 2 }),
      entry({ at: '2026-12-14T10:00:03.000Z', summary: 'Added a note' }),
    ]))).toHaveLength(4)
  })
  it('keeps saves far apart in time separate', () => {
    expect(mergeLog(sortLog([
      entry({ at: '2026-12-14T10:00:00.000Z' }),
      entry({ at: '2026-12-14T11:00:00.000Z' }),
    ]))).toHaveLength(2)
  })
})
