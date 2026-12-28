import type { Range } from './evaluate'
import type { Vec2 } from './vec'

/**
 * On a logarithmic axis a curve that goes to zero has no end, but numbers do: beside π they are 10⁻¹⁵ apart, so nothing of
 * tan(x) is found below that. The line is upright there, so what is missing is known.
 */

/** So near in x, in pixels, that a line between both is upright. */
const UPRIGHT = 1e-6
/** And so steep: more than this many pixels up or down. */
const STEEP = 0.5

/** `pixels`: the size of a unit along x and y. `window`: how far the drawing goes along y. */
export function endless(parts: readonly Vec2[][], pixels: Vec2, window: Range): Vec2[][] {
  const way = ([ax, ay]: Vec2, [bx, by]: Vec2) => {
    const [across, up] = [Math.abs(bx - ax) * pixels[0], (by - ay) * pixels[1]]
    return across < UPRIGHT && Math.abs(up) > STEEP ? Math.sign(up) : 0
  }
  /** Where the curve goes at one of its ends, seen from the inside: 1 is up, -1 down and 0 nowhere. */
  const endOf = (part: readonly Vec2[], isLast: boolean) => {
    const end = isLast ? part[part.length - 1] : part[0]
    for (let index = 1; index < part.length; index++) {
      const inner = isLast ? part[part.length - 1 - index] : part[index]
      if (Math.abs(end[0] - inner[0]) * pixels[0] >= UPRIGHT) break
      const direction = way(inner, end)
      if (direction !== 0) return direction
    }
    return 0
  }
  const joined: Vec2[][] = []
  for (const part of parts) {
    const before = joined.at(-1)
    const to = before ? way(before[before.length - 1], part[0]) : 0
    // Pieces of one upright line, which were too far from each other for a curve. A jump has a flat side
    const isOn = before && to !== 0 && (before.length < 2 || endOf(before, true) === to) && (part.length < 2 || endOf(part, false) === -to)
    if (isOn) before.push(...part)
    else joined.push([...part])
  }
  for (const part of joined) {
    const [first, last] = [endOf(part, false), endOf(part, true)]
    const far = (direction: number, from: number) => (direction > 0 ? Math.max(window[1], from) : Math.min(window[0], from))
    if (first !== 0) part.unshift([part[0][0], far(first, part[0][1])])
    if (last !== 0) part.push([part[part.length - 1][0], far(last, part[part.length - 1][1])])
  }
  return joined
}
