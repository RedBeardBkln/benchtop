import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import ExcelJS from 'exceljs'
import { fitImage, imageSize, type DocBranding } from './branding'
import { renderDocx } from './render-docx'
import { renderWorkbook } from './render-xlsx'
import type { Report, Workbook } from './model'

// A 1×1 PNG
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'))

const branding = (withLogo: boolean, client: DocBranding['client'] = null): DocBranding => ({
  firm: { company: 'Acme Labs & Co', lines: ['Jane Doe', 'jane@acme.test · 555-0100'], logo: withLogo ? { png: PNG, width: 300, height: 100 } : null },
  client,
  benchtop: { logo: { png: PNG, width: 424, height: 64 }, url: 'https://benchtop.solutions', label: 'benchtop.solutions' },
})

const report: Report = { path: 'r', title: 'Bar', subtitle: 'Prepared by Acme Labs', blocks: [{ t: 'h1', text: 'Ingredients' }, { t: 'p', text: 'Hello' }] }
const book: Workbook = {
  path: 'b',
  sheets: [
    { name: 'Projects', columns: [{ label: 'Project' }, { label: 'Status' }], rows: [['Protein Bar', 'Active']] },
    { name: 'v1', sections: [{ t: 'title', text: 'Bar v1' }, { t: 'fields', fields: [['Project', 'Protein Bar']] }] },
  ],
}

describe('letterhead', () => {
  it('reads image sizes from PNG, JPEG and WEBP headers', () => {
    expect(imageSize(PNG)).toEqual({ width: 1, height: 1 })
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x32, 0x00, 0x64, 0x03, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(imageSize(jpeg)).toEqual({ width: 100, height: 50 })
    const webp = new Uint8Array(30)
    webp.set([...'RIFF'].map(c => c.charCodeAt(0)), 0)
    webp.set([...'WEBPVP8X'].map(c => c.charCodeAt(0)), 8)
    webp.set([199, 0, 0, 99, 0, 0], 24)
    expect(imageSize(webp)).toEqual({ width: 200, height: 100 })
    expect(imageSize(Uint8Array.from([1, 2, 3]))).toBeNull()
  })

  it('fits an image to a height, shrinking to a maximum width', () => {
    expect(fitImage({ width: 300, height: 100 }, 30, 170)).toEqual({ width: 90, height: 30 })
    expect(fitImage({ width: 1000, height: 100 }, 30, 150)).toEqual({ width: 150, height: 15 })
  })

  it('puts the firm in the Word header and Benchtop in its footer', async () => {
    const zip = await JSZip.loadAsync(await renderDocx(report, branding(true)))
    const names = Object.keys(zip.files)
    const header = await zip.file(names.find(n => /word\/header\d*\.xml$/.test(n))!)!.async('string')
    const footer = await zip.file(names.find(n => /word\/footer\d*\.xml$/.test(n))!)!.async('string')
    expect(header).toContain('Acme Labs &amp; Co')
    expect(header).toContain('jane@acme.test')
    expect(footer).toContain('benchtop.solutions')
    // Both test images are the same PNG, which Word stores once
    expect(names.some(n => n.startsWith('word/media/'))).toBe(true)
  })

  it('puts the client top left and the firm top right of the Word header', async () => {
    const zip = await JSZip.loadAsync(await renderDocx(report, branding(false, { name: 'Oat Co', logo: null })))
    const names = Object.keys(zip.files)
    const header = await zip.file(names.find(n => /word\/header\d*\.xml$/.test(n))!)!.async('string')
    expect(header.indexOf('Oat Co')).toBeGreaterThan(-1)
    expect(header.indexOf('Oat Co')).toBeLessThan(header.indexOf('Acme Labs'))
  })

  it('heads each sheet with the firm on the right and ends it with Benchtop, keeping the table filterable', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await renderWorkbook(book, branding(false)) as unknown as ExcelJS.Buffer)
    const table = wb.getWorksheet('Projects')!
    expect(table.getCell('A1').value).toBeNull()
    expect(table.getCell('D1').value).toBe('Acme Labs & Co')
    expect(table.getCell('D1').alignment?.horizontal).toBe('right')
    expect(table.getCell('D3').value).toBe('Jane Doe · jane@acme.test · 555-0100')
    expect(table.getCell('A5').value).toBe('Project')
    expect(table.getCell('A6').value).toBe('Protein Bar')
    expect(table.autoFilter).toBeTruthy()
    expect(JSON.stringify(table.getCell(`A${table.rowCount}`).value)).toContain('benchtop.solutions')
    expect(table.headerFooter.oddHeader).toContain('Acme Labs && Co')
    const page = wb.getWorksheet('v1')!
    expect(page.getCell('A5').value).toBe('Bar v1')
  })

  it('puts the client top left of each sheet, by logo or by name', async () => {
    const named = new ExcelJS.Workbook()
    await named.xlsx.load(await renderWorkbook(book, branding(true, { name: 'Oat Co', logo: null })) as unknown as ExcelJS.Buffer)
    const sheet = named.getWorksheet('Projects')!
    expect(sheet.getCell('A1').value).toBe('Oat Co')
    expect(sheet.getCell('D2').value).toBe('Acme Labs & Co')
    expect(sheet.headerFooter.oddHeader).toContain('&L&"-,Bold"Oat Co')
    expect(sheet.getImages().length).toBe(2) // the firm's logo and Benchtop's

    const logo = new ExcelJS.Workbook()
    await logo.xlsx.load(await renderWorkbook(book, branding(true, { name: 'Oat Co', logo: { png: PNG, width: 200, height: 100 } })) as unknown as ExcelJS.Buffer)
    const withLogo = logo.getWorksheet('Projects')!
    expect(withLogo.getCell('A1').value).toBeNull()
    expect(withLogo.getImages().length).toBe(3)
    expect(withLogo.getImages().some(i => i.range.tl.nativeCol === 0 && i.range.tl.nativeRow === 0)).toBe(true)
  })

  it('leaves unbranded files as they were', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await renderWorkbook(book) as unknown as ExcelJS.Buffer)
    expect(wb.getWorksheet('Projects')!.getCell('A1').value).toBe('Project')
  })
})
