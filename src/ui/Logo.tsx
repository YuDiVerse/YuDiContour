const POINTS = 48

/** A line of equal height around a peak. */
function ring(radius: number, x: number, y: number, turn: number): string {
  const points = Array.from({ length: POINTS }, (_, index) => {
    const angle = (2 * Math.PI * index) / POINTS
    const r = radius * (1 + 0.13 * Math.cos(2 * angle + turn) + 0.07 * Math.cos(3 * angle - 1.7 * turn))
    return `${(x + r * Math.cos(angle)).toFixed(1)} ${(y + r * Math.sin(angle)).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

const LINES = ring(18, 23.6, 24.4, 0.5) + ring(10.6, 24.8, 23.2, 0.62)
const PEAK = ring(4.2, 25.6, 22.2, 0.8)

/** A hill on a map. `public/favicon.svg` is the same picture. */
export default function Logo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={LINES} stroke="currentColor" strokeWidth={3.6} />
      <path d={PEAK} fill="var(--color-primary)" />
    </svg>
  )
}
