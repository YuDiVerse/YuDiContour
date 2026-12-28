import type { Ease } from './timeline'

/** How far a change is after a part of its time. The same as `_eased` in `sandbox/python/yudimath/_animate.py`. */
export function eased(part: number, ease: Ease): number {
  switch (ease) {
    case 'smooth': return part * part * (3 - 2 * part)
    case 'linear': return part
    case 'slow start': return part * part
    case 'slow end': return part * (2 - part)
  }
}

/** After which part of its time a change is that far. */
export function whenEased(far: number, ease: Ease): number {
  switch (ease) {
    case 'smooth': return Math.max(0, 0.5 - Math.sin(Math.asin(1 - 2 * far) / 3))
    case 'linear': return far
    case 'slow start': return Math.sqrt(far)
    case 'slow end': return 1 - Math.sqrt(1 - far)
  }
}
