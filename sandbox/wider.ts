import { placesOf } from '../src/core/board/frameFilm'
import type { Timeline } from '../src/core/board/timeline'
import { apply, compose, reverse, type Affine } from '../src/core/math/affine'
import { boxAround, cornersOf } from '../src/core/math/clip'
import type { Range } from '../src/core/math/evaluate'
import { placeBetween, STAYS, type Place } from '../src/core/math/place'
import { length, scale, type Vec2 } from '../src/core/math/vec'
import type { Seen, SeenIn } from '../src/runtime/protocol'
import type { PlotOrder } from './plots'

/**
 * A curve is only sampled where one sees it. When an animation moves it, one sees other parts of it later. And when it
 * turns into another curve, a part beside a pole must start far outside of the picture, or its end would come into it.
 */
export interface Wider {
  /** Where an animation brings it. */
  places: readonly Place[]
  /** It turns into another curve, or comes from one. */
  isMixed: boolean
}

/** For the pictures of a `change`. */
export const CHANGES: Wider = { places: [], isMixed: true }

/** So many moments of a turn or of a growth are looked at. */
const MOMENTS = 8

/** More places than these are not looked at together. */
const MOST_PLACES = 500

/** By the place of the object in the scene. `count` is how many there are, and `center` is what the user has in the middle. */
export function widerOf({ tracks, frame }: Timeline, count = 0, center: readonly number[] = [0, 0]): ReadonlyMap<number, Wider> {
  const all = new Map<number, { places: Place[]; isMixed: boolean }>()
  for (const track of tracks) {
    const isMixed = track.some(({ object }) => object !== track[0].object)
    track.forEach(({ object, place, way }, index) => {
      const found = all.get(object) ?? { places: [], isMixed }
      all.set(object, found)
      const before = index > 0 && way && track[index - 1].object === object ? track[index - 1].place : undefined
      if (!place && !before) return
      for (let moment = before || way ? 1 : MOMENTS; moment <= MOMENTS; moment++) found.places.push(placeBetween(before ?? STAYS, place ?? STAYS, moment / MOMENTS, way?.turn))
    })
  }
  if (frame) {
    const middle = [center[0], center[1], center[2] ?? 0] as const
    const [moving, still] = [placesOf(frame, [...middle]), placesOf({ ...frame, space: undefined }, [...middle])]
    const kept = new Set(frame.kept)
    for (let index = 0; index < count; index++) {
      const { places, isMixed } = all.get(index) ?? { places: [], isMixed: false }
      const ways = kept.has(index) ? still : moving
      const both = places.length * ways.length > MOST_PLACES ? [...places, ...ways] : [...ways, ...places, ...ways.flatMap(way => places.map(place => compose(way, place)))]
      all.set(index, { places: both, isMixed })
    }
  }
  return new Map([...all].filter(([, { places, isMixed }]) => places.length > 0 || isMixed))
}

/** How much higher than the screen a graph is sampled that turns into another one. So its end beside a pole comes into the picture only in the last thousandth. */
const HIGHER = 1000
/** The same for other curves, whose length would else be mostly outside. */
const LARGER = 1
/** Around the visible part. The same as in `curve.ts`. */
const MARGIN = 0.25
/** A thing can become so many times larger, or be seen from so far, before it is no longer sampled for that. */
const MOST = 50

/** The order and the view for a plot of which more can be seen. In space nothing is cut, so nothing changes. */
export function widened(order: PlotOrder, view: SeenIn, { places, isMixed }: Wider, isBent: boolean): { order: PlotOrder; view: SeenIn } {
  if (view.mode !== '2d') return { order, view }
  const { toScreen, visible } = view.seen
  const back = reverse(toScreen)
  if (!back) return { order, view }
  const corners = cornersOf(visible)
  const size = Math.max(visible.max[0] - visible.min[0], visible.max[1] - visible.min[1])
  let growth = 1
  // The corners of the screen, as the thing sees them from its places. It was once where it was drawn
  const all = places.reduce((points, place) => {
    const flat: Affine<Vec2> = { origin: [place.origin[0], place.origin[1]], basis: place.basis.slice(0, 2).map(([x, y]): Vec2 => [x, y]) }
    growth = Math.max(growth, Math.min(MOST, Math.max(length(flat.basis[0]), length(flat.basis[1]))))
    const there = reverse(flat)
    if (!there) return points
    const seen = corners.map(corner => apply(toScreen, there.point(back.point(corner))))
    return seen.every(([x, y]) => Math.abs(x - visible.min[0]) < MOST * size && Math.abs(y - visible.min[1]) < MOST * size) ? [...points, ...seen] : points
  }, corners as Vec2[])
  const { min, max } = boxAround(all)
  const [wide, high] = [max[0] - min[0], max[1] - min[1]]

  const isGraph = order.type === 'graph' && !isBent
  const more = !isMixed ? 0 : isGraph ? HIGHER : LARGER
  const seen: Seen<Vec2> = {
    toScreen: { origin: scale(toScreen.origin, growth), basis: toScreen.basis.map(vector => scale(vector, growth)) },
    visible: { min: scale([min[0] - more * wide, min[1] - more * high], growth), max: scale([max[0] + more * wide, max[1] + more * high], growth) },
  }
  if (!isGraph || !isMixed) return { order, view: { mode: '2d', seen } }
  // Only as wide as before, because the box is much wider now too
  const xs = cornersOf({ min: [min[0] - MARGIN * wide, min[1] - MARGIN * high], max: [max[0] + MARGIN * wide, max[1] + MARGIN * high] }).map(corner => back.point(corner)[0])
  const x: Range = [Math.max(order.x[0], Math.min(...xs)), Math.min(order.x[1], Math.max(...xs))]
  return { order: x[0] < x[1] ? { ...order, x } : order, view: { mode: '2d', seen } }
}
