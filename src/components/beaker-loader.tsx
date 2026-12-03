'use client'

import { useId, type CSSProperties } from 'react'

/**
 * The "AI is thinking / reading" indicator: a lab beaker that fills to the brim over
 * `fillSeconds`, then overflows (a domed top and drips down both sides) for as long as the
 * wait goes on. Styles are in globals.css (.beaker-*). With reduced motion it shows a still,
 * half-full beaker.
 *
 * Decorative by default: put the words ("Reading…") next to it. Pass `label` when it stands alone.
 * The default size is about a US quarter on screen, so the wait is easy to see; <BeakerWait>
 * puts it in a block with its words underneath.
 */
export function BeakerLoader({
  size = 88,
  fillSeconds = 12,
  className = '',
  label,
}: {
  size?: number
  /** How long it takes to reach the brim; it overflows after that */
  fillSeconds?: number
  className?: string
  label?: string
}) {
  // useId gives characters (":", "«") that don't work inside url(#…)
  const clipId = `beaker-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const style = { '--beaker-fill': `${fillSeconds}s` } as CSSProperties

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`beaker-loader shrink-0 overflow-visible ${className}`}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="7" y="3" width="10" height="18" rx="2.5" />
        </clipPath>
      </defs>

      {/* Liquid and bubbles, inside the glass */}
      <g clipPath={`url(#${clipId})`}>
        <rect className="beaker-liquid" x="7" y="3" width="10" height="18" />
        <circle className="beaker-bubble" cx="10" cy="19" r="0.9" />
        <circle className="beaker-bubble beaker-bubble-2" cx="13.5" cy="19.5" r="0.7" />
        <circle className="beaker-bubble beaker-bubble-3" cx="11.8" cy="19" r="0.6" />
      </g>

      {/* Overflow: a dome over the rim, then drips down both sides */}
      <ellipse className="beaker-crown" cx="12" cy="2.6" rx="6.4" ry="2.4" />
      <circle className="beaker-drip" cx="5" cy="3.6" r="1.25" />
      <circle className="beaker-drip beaker-drip-2" cx="19" cy="3.6" r="1.25" />

      {/* The glass: rim with a lip, body, and measuring marks */}
      <path
        d="M5.5 3H18.5M7 3V18.5A2.5 2.5 0 0 0 9.5 21H14.5A2.5 2.5 0 0 0 17 18.5V3"
        fill="none"
        stroke="currentColor"
        strokeWidth={size >= 40 ? 1.2 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M7 8.5H9.2M7 12.5H9.2M7 16.5H9.2" stroke="currentColor" strokeWidth={size >= 40 ? 0.8 : 1.1} strokeLinecap="round" opacity="0.6" />
    </svg>
  )
}

/** A quarter-sized beaker with its words underneath, announced to screen readers. */
export function BeakerWait({
  label,
  fillSeconds,
  className = '',
}: {
  label: string
  fillSeconds?: number
  className?: string
}) {
  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center gap-2 py-3 ${className}`}>
      <BeakerLoader fillSeconds={fillSeconds} className="text-gray-700" />
      <span className="text-sm text-gray-600">{label}</span>
    </div>
  )
}
