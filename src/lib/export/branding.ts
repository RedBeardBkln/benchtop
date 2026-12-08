// Letterhead for documents a firm prepares (client data packages, Sous Chef's documents): the client's
// logo top left and the firm's logo and details top right of each file's header, and the Benchtop logo
// and website in its footer. Pure types and helpers; the images are made in
// branding-server.ts.

import { SITE_URL } from '@/lib/seo'

/** A PNG with its size in pixels */
export type BrandImage = { png: Uint8Array; width: number; height: number }

export type DocBranding = {
  firm: {
    /** The firm's company name */
    company: string
    /** Who prepared it and how to reach them, one item per line: "Jane Doe", "jane@firm.com · 555-0100" */
    lines: string[]
    /** Null when the firm has no logo (or it couldn't be read): the company name stands in */
    logo: BrandImage | null
  }
  /** The client the document is for; null when it isn't for one */
  client: {
    name: string
    /** Null when the client has no logo (or it couldn't be read): their name stands in */
    logo: BrandImage | null
  } | null
  benchtop: { logo: BrandImage; url: string; label: string }
}

export const BENCHTOP_URL = SITE_URL
export const BENCHTOP_LABEL = SITE_URL.replace(/^https?:\/\//, '')

/** Width for an image drawn `height` tall, capped at `maxWidth` (then the height shrinks to match) */
export function fitImage(img: Pick<BrandImage, 'width' | 'height'>, height: number, maxWidth: number) {
  const width = (img.width / img.height) * height
  return width <= maxWidth ? { width, height } : { width: maxWidth, height: (maxWidth / width) * height }
}

/** The firm's details as text lines, for the README and spreadsheet headers */
export const firmText = (b: DocBranding) => [b.firm.company, ...b.firm.lines].filter(Boolean)

/** Size of a PNG, JPEG or WEBP image from its header, or null if it isn't one of those */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const b = bytes
  const u16be = (i: number) => (b[i] << 8) | b[i + 1]
  const u32be = (i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3]
  const u16le = (i: number) => b[i] | (b[i + 1] << 8)
  const ascii = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n))
  if (b.length > 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG') return { width: u32be(16), height: u32be(20) }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      const marker = b[i + 1]
      // Start-of-frame markers carry the size (not DHT c4, JPG c8, DAC cc)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: u16be(i + 7), height: u16be(i + 5) }
      i += 2 + u16be(i + 2)
    }
    return null
  }
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4)
    if (chunk === 'VP8 ') return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff }
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
    if (chunk === 'VP8X') {
      return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }
    }
  }
  return null
}
