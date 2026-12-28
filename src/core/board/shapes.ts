import { flattened } from '../text/rings'
import type { FormulaOutline } from '../text/outline'
import { matchRings, ringBetween, type Ring, type RingPair } from '../math/rings'
import { linesOf } from '../math/lines'
import type { Vec2 } from '../math/vec'
import { cornersOfArea } from './bounds'
import { fainter, mixedColour } from './colour'
import { latexOf, type AreaObject, type CurveObject, type FormulaObject, type SceneObject } from './scene'
import { USUAL_SIZE, wayTo } from './text'

/** A formula that becomes a circle, a polygon that becomes a letter, and so on: outlines of different things turn into each other. */

/** What a film has to know about the frame for this. */
export interface Outlines {
  /** Null while it loads, and for a formula that cannot be shown. */
  outlineOf(latex: string): FormulaOutline | null
  /** From a way in pixels at 100%, with y down, to the coordinates of the frame. Null in space, or when there is no way back. */
  toFrame: ((way: Vec2) => Vec2) | null
}

interface Outline {
  rings: Ring[]
  isFilled: boolean
  color: string
}

/** Larger ones have so many points that nobody sees a shape. */
const MOST_POINTS = 20_000

function ringsOfLines({ points, ends }: Pick<AreaObject, 'points' | 'ends'>, isLine: boolean): Ring[] {
  let from = 0
  return Array.from(ends, end => {
    const ring = Array.from({ length: end - from }, (_, index): Vec2 => [points[2 * (from + index)], points[2 * (from + index) + 1]])
    from = end
    const [first, last] = [ring[0], ring[ring.length - 1]]
    const isClosed = !isLine || (first[0] === last[0] && first[1] === last[1])
    // A line that is open goes there and back, so it is a ring without an area
    return isClosed ? ring : [...ring, ...ring.slice(1, -1).reverse()]
  }).filter(({ length }) => length > 1)
}

function ringsOfText(object: FormulaObject, { outlineOf, toFrame }: Outlines): Ring[] | null {
  const { position, size = USUAL_SIZE, distance = 0, side, turn = 0, fixed, plane } = object
  const outline = outlineOf(latexOf(object))
  // Where one is depends on the rest of the picture, or on the camera
  if (!outline || !toFrame || !position || position.length !== 2 || fixed || plane || !side) return null
  const { width, ascent, descent } = outline
  const angle = -turn * Math.PI / 180
  const [across, high] = [width * size, (ascent + descent) * size]
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const [mx, my] = wayTo(side, [across * Math.abs(c) + high * Math.abs(s), across * Math.abs(s) + high * Math.abs(c)], distance)
  return outline.glyphs.flatMap(glyph => flattened(glyph).map(ring => ring.map(([x, y]): Vec2 => {
    const [u, v] = [(x - width / 2) * size, (y + (ascent - descent) / 2) * size]
    const [right, up] = toFrame([mx + c * u - s * v, my + s * u + c * v])
    return [position[0] + right, position[1] + up]
  })))
}

function outlineOfObject(object: SceneObject, textColour: string, outlines: Outlines | undefined): Outline | null {
  switch (object.type) {
    case 'formula': {
      const rings = outlines && ringsOfText(object, outlines)
      return rings ? { rings, isFilled: true, color: fainter(object.color ?? textColour, object.opacity ?? 1) } : null
    }
    case 'area': return object.points.length > MOST_POINTS ? null : { rings: ringsOfLines(object, false), isFilled: true, color: object.color }
    case 'curve': return object.dimension === 3 || object.points.length > MOST_POINTS || object.endless ? null : { rings: ringsOfLines(object, true), isFilled: false, color: object.color }
    case 'determinant': return object.dimension === 3 ? null : { rings: [cornersOfArea(object) as Vec2[]], isFilled: true, color: fainter(object.color, object.opacity ?? 1) }
    default: return null
  }
}

/** What belongs together, for two objects and one look at the frame. Finding it out takes longer than a picture may. */
const known = new WeakMap<SceneObject, WeakMap<SceneObject, { basis: string; formula: unknown; pairs: RingPair[] | null }>>()

function pairsOf(a: SceneObject, b: SceneObject, from: () => [Outline, Outline] | null, outlines: Outlines | undefined): RingPair[] | null {
  const basis = JSON.stringify(outlines?.toFrame?.([1, 0])) + JSON.stringify(outlines?.toFrame?.([0, 1]))
  const text = a.type === 'formula' ? a : b.type === 'formula' ? b : null
  const formula = text && outlines?.outlineOf(latexOf(text))
  let others = known.get(a)
  if (!others) known.set(a, others = new WeakMap())
  let found = others.get(b)
  if (found?.basis !== basis || found.formula !== formula) {
    const both = from()
    others.set(b, found = { basis, formula, pairs: both && matchRings(both[0].rings, both[1].rings) })
  }
  return found.pairs
}

/** The outline on the way from one object to another one of another kind, or null when one of them has none. */
export function shapeBetween(a: SceneObject, b: SceneObject, part: number, textColour: string, outlines?: Outlines): SceneObject[] | null {
  const [from, to] = [outlineOfObject(a, textColour, outlines), outlineOfObject(b, textColour, outlines)]
  if (!from || !to) return null
  const pairs = pairsOf(a, b, () => [from, to], outlines)
  if (!pairs) return null
  const rings = pairs.map(pair => ringBetween(pair, part))
  const colour = (isIn: (outline: Outline) => boolean) => {
    const [first, last] = [isIn(from), isIn(to)]
    return first && last ? mixedColour(from.color, to.color, part) : first ? fainter(from.color, 1 - part) : last ? fainter(to.color, part) : null
  }
  const origin = { ...(b.line !== undefined && { line: part < 0.5 ? a.line : b.line }) }
  const [fill, line] = [colour(({ isFilled }) => isFilled), colour(({ isFilled }) => !isFilled)]
  const objects: SceneObject[] = []
  if (fill) {
    const { points, ends } = linesOf(rings, 2)
    objects.push({ type: 'area', color: fill, points, ends, ...origin })
  }
  if (line) objects.push({ type: 'curve', source: 'drawn', color: line, ...linesOf(rings.map(ring => [...ring, ring[0]]), 2), ...origin } satisfies CurveObject)
  return objects
}
