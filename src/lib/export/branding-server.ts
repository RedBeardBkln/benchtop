import { createElement } from 'react'
import { ImageResponse } from 'next/og'
import { LOGO_WORDMARK } from '@/lib/brand'
import { isAccountLogoPath, logoContentType } from '@/lib/logo'
import { readLogo } from '@/lib/logo-server'
import { BENCHTOP_LABEL, BENCHTOP_URL, imageSize, type BrandImage, type DocBranding } from './branding'

// Makes the letterhead images for a client data package (see branding.ts). Every file format takes a
// PNG, so the firm's logo (PNG, JPEG or WEBP) and the Benchtop wordmark (an SVG outline) are drawn to PNG
// with the same renderer as the app's share images.

const INK = '#16200E'

async function toPng(src: string, width: number, height: number): Promise<BrandImage> {
  const res = new ImageResponse(createElement('img', { src, width, height }), { width, height })
  return { png: new Uint8Array(await res.arrayBuffer()), width, height }
}

/** The Benchtop wordmark, 64 px tall */
async function benchtopWordmark(): Promise<BrandImage> {
  const { box, d } = LOGO_WORDMARK
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.width} ${box.height}"><path d="${d}" fill="${INK}"/></svg>`
  const height = 64
  return toPng(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, Math.round((height * box.width) / box.height), height)
}

/** A logo from the account's branding folder as a PNG up to 160 px tall, or null if there's none or it can't be drawn */
async function accountLogo(accountId: string, path: string | null | undefined): Promise<BrandImage | null> {
  const type = path ? logoContentType(path) : null
  if (!isAccountLogoPath(accountId, path) || !type) return null
  try {
    const bytes = await readLogo(path)
    const size = bytes ? imageSize(bytes) : null
    if (!bytes || !size || !size.width || !size.height) return null
    // Kept at its own size when small enough; never enlarged
    const scale = Math.min(1, 160 / size.height, 800 / size.width)
    const width = Math.max(1, Math.round(size.width * scale))
    const height = Math.max(1, Math.round(size.height * scale))
    return await toPng(`data:${type};base64,${Buffer.from(bytes).toString('base64')}`, width, height)
  } catch (e) {
    console.warn('[branding] a logo could not be drawn; the name is used instead', e)
    return null
  }
}

/**
 * The letterhead for files a firm prepares: its logo (the team logo, else the preparer's own, as on the
 * firm's other documents) and details (the preparer's company, else the account name; their name,
 * email and phone), and the logo of the client it's for, if any.
 */
export async function buildDocBranding(opts: {
  accountId: string
  accountName: string
  teamLogoPath: string | null | undefined
  profile: { company?: string | null; fullName?: string | null; phone?: string | null; logoPath?: string | null } | null | undefined
  email: string | null | undefined
  /** The client the document is for */
  client?: { name: string; logoPath: string | null } | null
}): Promise<DocBranding> {
  const { accountId, accountName, teamLogoPath, profile, email, client } = opts
  const [logo, clientLogo, benchtop] = await Promise.all([
    accountLogo(accountId, isAccountLogoPath(accountId, teamLogoPath) ? teamLogoPath : profile?.logoPath),
    client ? accountLogo(accountId, client.logoPath) : null,
    benchtopWordmark(),
  ])
  const contact = [email, profile?.phone?.trim()].filter(Boolean).join(' · ')
  return {
    firm: {
      company: profile?.company?.trim() || accountName,
      lines: [profile?.fullName?.trim(), contact].filter((x): x is string => !!x),
      logo,
    },
    client: client ? { name: client.name, logo: clientLogo } : null,
    benchtop: { logo: benchtop, url: BENCHTOP_URL, label: BENCHTOP_LABEL },
  }
}
