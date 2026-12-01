import { ImageResponse } from 'next/og'
import { BRAND, LOGO_WORDMARK } from '@/lib/brand'

// The share image for every page (link previews in Slack, LinkedIn, iMessage, X and search)
export const alt = 'Benchtop: food formulation software, from bench to label'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

function wordmarkDataUri(width: number) {
  const { box, d } = LOGO_WORDMARK
  const height = Math.round((width * box.height) / box.width)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" width="${width}" height="${height}">` +
    `<path d="${d}" fill="${BRAND.ink}"/></svg>`
  return { src: `data:image/svg+xml;base64,${btoa(svg)}`, width, height }
}

export default function OpengraphImage() {
  const logo = wordmarkDataUri(640)
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '0 96px',
          background: BRAND.lcd,
          color: BRAND.ink,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo.src} width={logo.width} height={logo.height} alt="" />
        <div style={{ marginTop: 56, fontSize: 54, fontWeight: 700, lineHeight: 1.15 }}>
          Food formulation software, from bench to label.
        </div>
        <div style={{ marginTop: 24, fontSize: 32, opacity: 0.8 }}>
          Recipes · live nutrition · Nutrition Facts panels · costing
        </div>
      </div>
    ),
    size,
  )
}
