import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ db: {} }))
// Vitest can't compile the PDF renderer's JSX (tsconfig preserves it); PDFs are checked by hand with tsx
vi.mock('@/lib/export/render-pdf', () => ({ renderPdf: vi.fn() }))

import { calcNutrientProfile } from '@/lib/formulation-calc'
import { renderDocx } from '@/lib/export/render-docx'
import { renderWorkbook } from '@/lib/export/render-xlsx'
import type { SectionSheet, Sheet } from '@/lib/export/model'
import {
  cellText, contentDisposition, createDocumentSchema, documentFileName, documentSummary, plainText, toReport, toWorkbook,
  writtenBlocks, type StoredDocument,
} from './sous-chef-documents'
import { formulationBlocks } from './sous-chef-documents-server'
import type { FormulationDetail } from './sous-chef-formulation'

const doc = (blocks: StoredDocument['blocks'], extra: Partial<StoredDocument> = {}): StoredDocument =>
  ({ title: 'Oat bar trial summary', letterhead: false, blocks, ...extra })

describe('createDocumentSchema', () => {
  it('takes written and data blocks', () => {
    const r = createDocumentSchema.safeParse({
      title: 'Trial summary', format: 'docx',
      content: [
        { type: 'heading', level: 1, text: 'Summary' },
        { type: 'paragraph', text: 'Three trials.' },
        { type: 'table', columns: [{ label: 'Trial' }, { label: 'Hardness', numeric: true }], rows: [['A', 12.5], ['B', null]] },
        { type: 'formulation', formulationId: 'f1', parts: ['ingredients', 'nutrition'] },
        { type: 'conversation' },
        { type: 'sheet', name: 'Data' },
        { type: 'page_break' },
      ],
    })
    expect(r.success).toBe(true)
  })

  it('refuses an unknown format, an empty document and an unknown block', () => {
    expect(createDocumentSchema.safeParse({ title: 'x', format: 'pptx', content: [{ type: 'page_break' }] }).success).toBe(false)
    expect(createDocumentSchema.safeParse({ title: 'x', format: 'pdf', content: [] }).success).toBe(false)
    expect(createDocumentSchema.safeParse({ title: 'x', format: 'pdf', content: [{ type: 'chart' }] }).success).toBe(false)
    expect(createDocumentSchema.safeParse({ title: 'x', format: 'pdf', content: [{ type: 'heading', level: 4, text: 'x' }] }).success).toBe(false)
  })
})

describe('writtenBlocks', () => {
  it('strips Markdown marks and squares up table rows', () => {
    const [table] = writtenBlocks({
      type: 'table', title: '**Results**',
      columns: [{ label: 'Trial' }, { label: 'pH', numeric: true }],
      rows: [['`A`'], ['B', 4.2, 'extra']],
    })
    expect(table).toEqual({
      t: 'table', title: 'Results',
      columns: [{ label: 'Trial' }, { label: 'pH', numeric: true }],
      rows: [['A', null], ['B', 4.2]],
    })
    expect(plainText('Use **0.2%** __gellan__')).toBe('Use 0.2% gellan')
  })

  it('maps headings to their level', () => {
    expect(writtenBlocks({ type: 'heading', level: 2, text: 'Method' })).toEqual([{ t: 'h2', text: 'Method' }])
  })
})

describe('toReport', () => {
  it('puts table titles above tables, sheets as top headings, and numbers as text', () => {
    const r = toReport(doc([
      { t: 'sheet', name: 'Trials' },
      { t: 'table', title: 'Hardness', columns: [{ label: 'Trial' }, { label: 'Force (g)' }], rows: [['A', 1234.56789], ['B', null]] },
    ]), 'x')
    expect(r.blocks).toEqual([
      { t: 'h1', text: 'Trials' },
      { t: 'h3', text: 'Hardness' },
      // An all-number column is right-aligned without being flagged
      { t: 'table', columns: [{ label: 'Trial', numeric: false }, { label: 'Force (g)', numeric: true }], rows: [['A', '1,234.5679'], ['B', '']] },
    ])
  })

  it('formats cells', () => {
    expect(cellText(0.000123)).toBe('0.0001')
    expect(cellText(null)).toBe('')
    expect(cellText('ok')).toBe('ok')
  })
})

describe('toWorkbook', () => {
  it('makes a sheet that is only a table a plain table sheet', () => {
    const wb = toWorkbook(doc([
      { t: 'sheet', name: 'Lines' },
      { t: 'h2', text: 'Ingredients' },
      { t: 'table', columns: [{ label: 'Ingredient' }, { label: 'Grams' }], rows: [['Oats', 400]] },
    ]), 'x')
    expect(wb.sheets).toEqual([{ name: 'Lines', columns: [{ label: 'Ingredient' }, { label: 'Grams' }], rows: [['Oats', 400]] }])
  })

  it('lays out mixed content down the sheet, with the title on the first', () => {
    const wb = toWorkbook(doc([
      { t: 'p', text: 'Summary first.' },
      { t: 'h2', text: 'Ingredients' },
      { t: 'table', columns: [{ label: 'Ingredient' }], rows: [['Oats']] },
      { t: 'bullets', items: ['one', 'two'], numbered: true },
    ], { subtitle: 'For Acme' }), 'x')
    const [sheet] = wb.sheets as SectionSheet[]
    expect(sheet.name).toBe('Oat bar trial summary')
    expect(sheet.sections).toEqual([
      { t: 'title', text: 'Oat bar trial summary' },
      { t: 'text', text: 'For Acme', muted: true },
      { t: 'text', text: 'Summary first.' },
      // The heading above an untitled table becomes its title
      { t: 'table', title: 'Ingredients', columns: [{ label: 'Ingredient' }], rows: [['Oats']] },
      { t: 'text', text: '1. one' },
      { t: 'text', text: '2. two' },
    ])
  })

  it('makes sheet names valid and unique', () => {
    const wb = toWorkbook(doc([
      { t: 'sheet', name: 'Q1/Q2: results [draft]' }, { t: 'p', text: 'a' },
      { t: 'sheet', name: 'q1-q2- results -draft-' }, { t: 'p', text: 'b' },
      { t: 'sheet', name: 'Empty' },
    ]), 'x')
    expect(wb.sheets.map(s => s.name)).toEqual(['Q1-Q2- results -draft-', 'q1-q2- results -draft- (2)'])
  })
})

describe('names and summary', () => {
  it('makes a safe file name and header', () => {
    expect(documentFileName('Bar: v2 / v3 compare.', 'xlsx', '2026-12-08')).toBe('Bar v2 v3 compare_2026-12-08.xlsx')
    expect(contentDisposition('Crème brûlée_2026-12-08.pdf'))
      .toBe(`attachment; filename="Creme brulee_2026-12-08.pdf"; filename*=UTF-8''Cr%C3%A8me%20br%C3%BBl%C3%A9e_2026-12-08.pdf`)
  })

  it('summarizes the contents', () => {
    expect(documentSummary(doc([{ t: 'h1', text: 'a' }, { t: 'table', columns: [{ label: 'x' }], rows: [] }]))).toBe('1 section · 1 table')
    expect(documentSummary(doc([{ t: 'p', text: 'a' }]))).toBe('Text')
  })
})

function detail(): FormulationDetail {
  const steps = [{ id: 's1', stepNo: 1, instruction: 'Bake', params: { temp_c: '180' }, lossType: 'moisture', lossAmount: '10', lossUnit: 'pct', loss2Type: null, loss2Amount: null, loss2Unit: 'g' }]
  const calc = calcNutrientProfile({
    lines: [
      { ingredientId: 'i1', weightG: 600, nutrients: [{ nutrientId: 'n1', amountPer100g: 10 }] },
      { ingredientId: 'i2', weightG: 400, nutrients: [], addedAfterStepId: 's1' },
    ],
    allNutrients: [
      { id: 'n1', name: 'Protein', unit: 'g', category: 'macros', dailyValueAmount: 50 },
      { id: 'n2', name: 'Iron', unit: 'mg', category: 'minerals', dailyValueAmount: 18 },
    ],
    servingSizeG: 40,
    steps: steps.map(s => ({ ...s, lossAmount: 10, loss2Amount: null })),
  })
  return {
    f: { name: 'Oat Bar', version: 3, status: 'draft', batchSizeG: '1000', notes: null, iterationNote: 'Less honey' },
    project: { name: 'Bars', client: 'Acme', targets: [{ nutrient: 'n1', label: 'Protein', comparator: '>=', value: 8, unit: 'g', basis: 'per_serving' }] },
    iterations: [],
    lines: [
      { ingredientId: 'i1', name: 'Oats', weightG: '600', pct: '60', addedAfterStepId: null },
      { ingredientId: 'i2', name: 'Chocolate chips', weightG: '400', pct: '40', addedAfterStepId: 's1' },
    ],
    steps, targets: [], costs: { i1: { cost: { perKg: 2 } } }, calc, servingSizeG: 40,
  } as unknown as FormulationDetail
}

describe('formulationBlocks', () => {
  it('fills in the formulation from its live data, without costs unless asked', () => {
    const blocks = formulationBlocks(detail(), {})
    expect(blocks[0]).toEqual({ t: 'h1', text: 'Oat Bar v3' })
    const fields = blocks.find(b => b.t === 'fields')
    expect(fields?.t === 'fields' && Object.fromEntries(fields.fields)).toMatchObject({
      Project: 'Bars', Client: 'Acme', Status: 'Draft', 'Batch size': '1000 g', 'What changed in this iteration': 'Less honey',
    })
    const tables = blocks.filter(b => b.t === 'table')
    expect(tables.map(t => t.t === 'table' && t.title)).toEqual(['Ingredients', 'Process', 'Nutrition (calculated, after process losses)', 'Targets'])
    const ingredients = tables[0].t === 'table' ? tables[0] : null
    expect(ingredients?.columns.map(c => c.label)).toEqual(['#', 'Ingredient', 'Grams', '% of batch'])
    expect(ingredients?.rows).toEqual([
      [1, 'Oats', 600, 60],
      [2, 'Chocolate chips (added after step 1)', 400, 40],
      [null, 'Total', 1000, 100],
    ])
    // Iron is all zero, so it's left out
    const nutrition = tables[2].t === 'table' ? tables[2] : null
    expect(nutrition?.rows.map(r => r[0])).toEqual(['Protein'])
    expect(tables[3].t === 'table' && tables[3].rows).toEqual([['Protein (project)', '≥ 8 g', 'per serving']])
  })

  it('adds costs and picks parts when asked', () => {
    const blocks = formulationBlocks(detail(), { parts: ['ingredients'], includeCosts: true, heading: false })
    expect(blocks).toHaveLength(1)
    const t = blocks[0]
    expect(t.t === 'table' && t.columns.map(c => c.label)).toEqual(['#', 'Ingredient', 'Grams', '% of batch', 'Cost / kg ($)', 'Cost ($)'])
    expect(t.t === 'table' && t.rows.at(-1)).toEqual([null, 'Total', 1000, 100, null, 1.2])
  })
})

describe('rendering', () => {
  const sample = doc([
    { t: 'h1', text: 'Summary' },
    { t: 'p', text: 'Trial B set firmest (β-glucan 2%).' },
    { t: 'bullets', items: ['Keep 0.2% gellan', 'Bake 12 min'] },
    { t: 'fields', fields: [['Prepared for', 'Acme']] },
    { t: 'sheet', name: 'Data' },
    { t: 'table', title: 'Hardness', columns: [{ label: 'Trial' }, { label: 'Force (g)' }], rows: [['A', 1234.5], ['B', null]] },
    { t: 'pagebreak' },
    ...formulationBlocks(detail(), { includeCosts: true }),
  ], { subtitle: 'December 8, 2026' })

  it('draws a Word file and a workbook', async () => {
    const [docx, xlsx] = await Promise.all([
      renderDocx(toReport(sample, 'x')),
      renderWorkbook(toWorkbook(sample, 'x')),
    ])
    expect(docx.subarray(0, 2).toString()).toBe('PK')
    expect(xlsx.subarray(0, 2).toString()).toBe('PK')
    const sheets = toWorkbook(sample, 'x').sheets
    expect(sheets.map(s => s.name)).toEqual(['Oat bar trial summary', 'Data'])
    expect((sheets[1] as Sheet).columns).toBeUndefined()
  }, 30_000)
})
