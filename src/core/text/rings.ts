import { matchRings, type RingPair } from '../math/rings'
import type { Vec2 } from '../math/vec'
import { COMMAND, type Glyph } from './outline'

/** The outlines of signs as closed lines of points. */

/** A bend of a letter in so many straight pieces is still round when the letter fills the screen for a moment. */
const PIECES = 8

/** Each ring of a sign, in sizes of the text from the left end of the base line. */
export function flattened({ shape: { commands, points }, scale, at }: Glyph): Vec2[][] {
  const rings: Vec2[][] = []
  let next = 0
  const read = (): Vec2 => [at[0] + scale[0] * points[next++], at[1] + scale[1] * points[next++]]
  for (const command of commands) {
    if (command === COMMAND.move) rings.push([read()])
    if (command === COMMAND.move || command === COMMAND.close) continue
    const ring = rings[rings.length - 1]
    const [x, y] = ring[ring.length - 1]
    if (command === COMMAND.line) ring.push(read())
    else if (command === COMMAND.bend) {
      const [[ax, ay], [bx, by]] = [read(), read()]
      for (let piece = 1; piece <= PIECES; piece++) {
        const [t, s] = [piece / PIECES, 1 - piece / PIECES]
        ring.push([s * s * x + 2 * s * t * ax + t * t * bx, s * s * y + 2 * s * t * ay + t * t * by])
      }
    } else {
      const [[ax, ay], [bx, by], [cx, cy]] = [read(), read(), read()]
      for (let piece = 1; piece <= PIECES; piece++) {
        const [t, s] = [piece / PIECES, 1 - piece / PIECES]
        const [p, q, r, u] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
        ring.push([p * x + q * ax + r * bx + u * cx, p * y + q * ay + r * by + u * cy])
      }
    }
  }
  // The last point is often the first one again
  return rings.map(ring => (ring.length > 1 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 1e-6 ? ring.slice(0, -1) : ring))
}

export const alignRingsOf = (a: Glyph, b: Glyph): RingPair[] | null => matchRings(flattened(a), flattened(b))
