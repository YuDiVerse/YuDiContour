import { boxAround, clipPolygon, isInPolygon } from './clip'
import { alignRings } from './morph'
import type { Box } from './curve'
import { mix, type Vec2 } from './vec'

/**
 * How one filled outline turns into another. An outline is closed lines, and those that go the other way round inside of
 * another one are its holes. A hole stays a hole at every moment: it turns into another one, grows from a point, or falls
 * into several. Two outlines have different numbers of islands, such as a minus and an equals sign, so an island can fall
 * into parts too.
 */

export type Ring = readonly Vec2[]

/** The points of both outlines, ring by ring. The same place in both belongs together, so every moment is only the points between them. */
export interface RingPair { from: readonly Vec2[]; to: readonly Vec2[] }

interface Island { outer: Ring; holes: Ring[] }

/** More islands than these belong to no sign, and finding out what belongs together would take too long. */
const MOST_ISLANDS = 300
/** The moments at which the holes are looked at. */
const CHECKS = 8

/** Positive against the clock, when y goes up. */
export function areaOf(ring: Ring): number {
  let sum = 0
  for (let index = 0, before = ring.length - 1; index < ring.length; before = index++) sum += ring[before][0] * ring[index][1] - ring[index][0] * ring[before][1]
  return sum / 2
}

const middleOf = ({ min, max }: Box<Vec2>): Vec2 => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]
const isIn = (inside: Box<Vec2>, box: Box<Vec2>) => [0, 1].every(axis => inside.min[axis] >= box.min[axis] && inside.max[axis] <= box.max[axis])
const turnedAs = (ring: Ring, sign: number): Ring => (areaOf(ring) * sign < 0 ? [...ring].reverse() : ring)

/** Every hole with the ring around it. */
function islandsOf(rings: readonly Ring[]): Island[] {
  const all = rings.filter(({ length }) => length > 0).map(ring => ({ ring, area: areaOf(ring), box: boxAround(ring) })).sort((a, b) => Math.abs(b.area) - Math.abs(a.area))
  const islands: (Island & { area: number; box: Box<Vec2> })[] = []
  for (const { ring, area, box } of all) {
    // The smallest one around it. One that goes the same way round is not a hole
    const around = islands.filter(island => isIn(box, island.box) && isInPolygon(ring[0], island.outer)).at(-1)
    if (around && area * around.area < 0) around.holes.push(turnedAs(ring, -1))
    else islands.push({ outer: ring, holes: [], area, box })
  }
  return islands.map(({ outer, holes }) => ({ outer: turnedAs(outer, 1), holes }))
}

/** The axis along which they lie beside each other. */
function axisOf(rings: readonly Ring[]): 0 | 1 {
  const { min, max } = boxAround(rings.map(ring => middleOf(boxAround(ring))))
  return max[0] - min[0] >= max[1] - min[1] ? 0 : 1
}

const placeOn = (axis: 0 | 1, ring: Ring) => middleOf(boxAround(ring))[axis]

/** Divides an island along an axis into as many parts as there are others, each as long as its part of all of them. */
function divided({ outer, holes }: Island, others: readonly Ring[], axis: 0 | 1): Island[] {
  const { min, max } = boxAround(outer)
  const sizes = others.map(ring => { const box = boxAround(ring); return Math.max(1e-9, box.max[axis] - box.min[axis]) })
  const all = sizes.reduce((sum, size) => sum + size, 0)
  let start = min[axis]
  return sizes.map(size => {
    const end = start + size / all * (max[axis] - min[axis])
    const strip: Box<Vec2> = axis === 0 ? { min: [start, min[1]], max: [end, max[1]] } : { min: [min[0], start], max: [max[0], end] }
    start = end
    const cut = (ring: Ring) => clipPolygon(ring, strip)
    return { outer: orPoint(cut(outer), middleOf(strip)), holes: holes.map(cut).filter(({ length }) => length > 2) }
  })
}

const orPoint = (ring: Ring, point: Vec2): Ring => (ring.length > 0 ? ring : [point])

/** Brings two lists to the same length. The shorter one falls into parts, and what lies beside each other stays so. */
function matched(a: readonly Island[], b: readonly Island[]): [Island, Island][] {
  const isTurned = a.length > b.length
  const [few, many] = isTurned ? [b, a] : [a, b]
  const axis = axisOf((many.length > 1 ? many : few).map(({ outer }) => outer))
  const sorted = (list: readonly Island[]) => [...list].sort((one, other) => placeOn(axis, one.outer) - placeOn(axis, other.outer))
  const [ones, others] = [sorted(few), sorted(many)]
  return ones.flatMap((one, index) => {
    const group = others.slice(Math.floor(index * others.length / ones.length), Math.floor((index + 1) * others.length / ones.length))
    const parts = group.length === 1 ? [one] : divided(one, group.map(({ outer }) => outer), axis)
    return parts.map((part, at): [Island, Island] => (isTurned ? [group[at], part] : [part, group[at]]))
  })
}

/** So many places are tried for a hole that begins or ends as a point. */
const MOST_TRIES = 24

/** Where a hole can begin that the island does not have: at the same place in its box, or as near to that as there is something. The best one is the first. */
function beginningsIn({ outer }: Island, hole: Ring, other: Island): Vec2[] {
  const [own, there] = [boxAround(outer), boxAround(other.outer)]
  const middle = middleOf(boxAround(hole))
  const at = (part: Vec2): Vec2 => [0, 1].map(axis => own.min[axis] + part[axis] * (own.max[axis] - own.min[axis])) as unknown as Vec2
  const wanted = at([0, 1].map(axis => (middle[axis] - there.min[axis]) / Math.max(1e-12, there.max[axis] - there.min[axis])) as unknown as Vec2)
  const grid = Array.from({ length: 144 }, (_, index) => at([(index % 12 + 0.5) / 12, (Math.floor(index / 12) + 0.5) / 12]))
  const far = ([x, y]: Vec2) => (x - wanted[0]) ** 2 + (y - wanted[1]) ** 2
  return [wanted, ...grid.sort((a, b) => far(a) - far(b))].filter(point => isInPolygon(point, outer)).slice(0, MOST_TRIES)
}

const pairOf = (a: Ring, b: Ring): RingPair => (a.length === 1 ? { from: b.map(() => a[0]), to: b } : b.length === 1 ? { from: a, to: a.map(() => b[0]) } : alignRings(a, b))

export const ringBetween = ({ from, to }: RingPair, part: number): Vec2[] => from.map((point, index) => mix(point, to[index], part))

/** A hole that left its island would be filled itself. */
function staysInside(hole: RingPair, outer: RingPair): boolean {
  for (let step = 1; step < CHECKS; step++) {
    const [inner, around] = [ringBetween(hole, step / CHECKS), ringBetween(outer, step / CHECKS)]
    const middle = middleOf(boxAround(inner))
    // Beside a cut both have the same border
    if (!inner.every((point, index) => index % 3 !== 0 || isInPolygon(mix(point, middle, 0.05), around))) return false
  }
  return true
}

/** The rings of two outlines that belong together. Null when they are too different, and then one has to fade while the other appears. */
export function matchRings(a: readonly Ring[], b: readonly Ring[]): RingPair[] | null {
  const [from, to] = [islandsOf(a), islandsOf(b)]
  if (from.length === 0 || to.length === 0 || Math.max(from.length, to.length) > MOST_ISLANDS) return null
  const pairs: RingPair[] = []
  for (const [one, other] of matched(from, to)) {
    const outer = pairOf(one.outer, other.outer)
    pairs.push(outer)
    /** A hole that only one side has. */
    const alone = (hole: Ring, isFirst: boolean) => {
      const [island, without] = isFirst ? [one, other] : [other, one]
      const all = beginningsIn(without, hole, island).map(point => (isFirst ? pairOf(hole, [point]) : pairOf([point], hole)))
      return all.find(pair => staysInside(pair, outer)) ?? null
    }
    if (one.holes.length > 0 && other.holes.length > 0) {
      const both = matched(one.holes.map(asIsland), other.holes.map(asIsland)).map(([first, last]) => pairOf(turnedAs(first.outer, -1), turnedAs(last.outer, -1)))
      if (both.every(hole => staysInside(hole, outer))) {
        pairs.push(...both)
        continue
      }
    }
    // The way from one to the other would leave the island, so the one closes and the other opens
    const holes = [...one.holes.map(hole => alone(hole, true)), ...other.holes.map(hole => alone(hole, false))]
    for (const hole of holes) if (hole) pairs.push(hole)
    if (holes.includes(null)) return null
  }
  return pairs
}

const asIsland = (outer: Ring): Island => ({ outer, holes: [] })
