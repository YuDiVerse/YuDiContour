import { renamedInFormula } from '../code/formulaName'
import { reverse } from '../math/affine'
import type { Bending, Seen } from '../math/bend'
import { boxAround, cornersOf } from '../math/clip'
import { ANGLES, bentPartly, between, CODE_NAMES, coordinatesAt, GRAPH_ORDER, mappingOf, SHOWN_NAMES, straightCoordinatesAt, straightFor, straightMapping, type KnownSystem, type Mapping, type Straight } from '../math/coordinates'
import type { Range } from '../math/evaluate'
import type { Vec, Vec2, Vec3 } from '../math/vec'
import type { Coordinates, Mode } from './schema'

/** What a frame does with its coordinates, see `core/math/coordinates.ts` for what each of them means. */

/**
 * The coordinates as a run gets them. `bend` is only there on the way from straight axes, which is 0,
 * to the shape of the coordinates, which is 1.
 */
export type ShownCoordinates = Coordinates & { bend?: number }

export type SystemName = Coordinates['type']

export const systemsIn = (mode: Mode): readonly SystemName[] => (mode === '2d' ? ['polar', 'logarithmic', 'own'] : ['cylindrical', 'spherical', 'own'])

export const isKnown = (coordinates: Coordinates): coordinates is Coordinates & KnownSystem => coordinates.type !== 'own'

/** Its axes are neither straight nor have their shape, so nobody knows the way back from a place. */
export const isBending = ({ bend }: ShownCoordinates): boolean => bend !== undefined && bend > 0 && bend < 1

/** Whether the app knows the way back from a place. For the other mappings only Python can calculate places. */
export const hasGround = (coordinates: ShownCoordinates | undefined): boolean => !coordinates || (!isBending(coordinates) && (isKnown(coordinates) || Boolean(coordinates.straight)))

/** From 0 for straight axes to 1. */
const bendOf = ({ bend, straight }: ShownCoordinates): number => bend ?? (straight ? 0 : 1)

/** From 0 to 2π, for example. Nobody would choose such a range for something else than an angle. */
const isPartOfTurn = ([low, high]: Range) => [low, high].every(end => Math.abs(end / (Math.PI / 12) - Math.round(end / (Math.PI / 12))) < 1e-9)

/** Which coordinates are written as angles. */
export function anglesOf(coordinates: Coordinates): readonly number[] {
  if (coordinates.type !== 'own') return ANGLES[coordinates.type]
  return [coordinates.u, coordinates.v, coordinates.w].flatMap((range, axis) => (range && isPartOfTurn(range) ? [axis] : []))
}

/** The names of the coordinates as people write them. */
export const namesOf = ({ type }: Coordinates, mode: Mode): readonly string[] => SHOWN_NAMES[type].slice(0, mode === '2d' ? 2 : 3)

const TURN = 2 * Math.PI

/** Coordinates to begin with. */
export function newCoordinates(type: SystemName, mode: Mode): Coordinates {
  if (type === 'logarithmic') return { type, x: false, y: true, base: 10 }
  if (type !== 'own') return { type }
  // A turn that gets larger from the middle, which everybody knows, and in 3D a pipe that is bent to a ring
  return mode === '2d'
    ? { type, x: 'u*cos(v)', y: 'u*sin(v)', u: [0, 4], v: [0, TURN] }
    : { type, x: '(3 + u*cos(v))*cos(w)', y: '(3 + u*cos(v))*sin(w)', z: 'u*sin(v)', u: [0, 1], v: [0, TURN], w: [0, TURN] }
}

/** What stays of the coordinates when a frame changes between 2D and 3D. */
export function coordinatesInMode(coordinates: Coordinates, mode: Mode): Coordinates | undefined {
  const { straight: _, ...rest } = coordinates
  switch (rest.type) {
    case 'polar': case 'cylindrical': return { ...rest, type: mode === '2d' ? 'polar' : 'cylindrical' }
    case 'own': {
      if (mode === '3d') return { ...rest, z: 'w', w: [-5, 5] }
      const { z: _z, w: _w, ...flat } = rest
      // In 2D there is no w, so formulas with it could never run
      return [flat.x, flat.y].some(formula => /\bw\b/.test(formula)) ? newCoordinates('own', mode) : flat
    }
    default: return undefined
  }
}

/** The coordinates with another name for a slider, which the formulas of an own mapping can use. */
export function withSliderName<T extends Coordinates | undefined>(coordinates: T, name: string, to: string): T {
  if (coordinates?.type !== 'own' || isOfMapping(name)) return coordinates
  const { x, y, z } = coordinates
  const renamed = (formula: string) => renamedInFormula(formula, name, to)
  return { ...coordinates, x: renamed(x), y: renamed(y), ...(z !== undefined && { z: renamed(z) }) }
}

/** A formula of an own mapping means its coordinate with this name, also when there is such a slider. */
export const isOfMapping = (name: string): boolean => (CODE_NAMES.own as readonly string[]).includes(name)

/** The coordinates that a frame shows when nothing says how far they go: those of a drawing of a usual size. */
export function usualRanges(coordinates: Coordinates, mode: Mode): Range[] {
  switch (coordinates.type) {
    case 'polar': return [[0, 5], [0, TURN]]
    case 'cylindrical': return [[0, 5], [0, TURN], [-5, 5]]
    case 'spherical': return [[0, 5], [0, TURN], [0, Math.PI]]
    case 'logarithmic': return [coordinates.x, coordinates.y].map((isLog): Range => (isLog ? [coordinates.base ** -5, coordinates.base ** 5] : [-5, 5]))
    case 'own': return mode === '2d' ? [coordinates.u, coordinates.v] : [coordinates.u, coordinates.v, coordinates.w ?? [-5, 5]]
  }
}

/** The part of the plane that is seen, in its own numbers. Null when the frame is flat. */
export function planeSeen({ toScreen, visible }: Seen<Vec2>): { min: Vec2; max: Vec2 } | null {
  const back = reverse(toScreen)
  return back && boxAround(cornersOf(visible).map(back.point))
}

/** Straight axes on which one sees in the same place what one sees of the bent ones. */
export function straightAxes(coordinates: Coordinates, mode: Mode, seen: { min: readonly number[]; max: readonly number[] } | null): Straight {
  const box = seen ?? { min: [-5, -5, -5], max: [5, 5, 5] }
  const ranges = usualRanges(coordinates, mode)
  // Not up to the border, so that one sees where they end
  const inner = { min: box.min.map((low, axis) => low + 0.1 * (box.max[axis] - low)), max: box.max.map((high, axis) => high - 0.1 * (high - box.min[axis])) }
  if (seen && mode === '2d') {
    const [min, max] = [seen.min, seen.max]
    if (coordinates.type === 'polar') ranges[0] = [0, Math.min(Math.max(Math.abs(min[0]), Math.abs(max[0])), Math.max(Math.abs(min[1]), Math.abs(max[1])))]
    if (coordinates.type === 'logarithmic') {
      // Large numbers would leave no room for the small ones, so it shows what one sees up to 100 times the smallest whole power
      ranges.forEach((_, axis) => {
        const isLog = axis === 0 ? coordinates.x : coordinates.y
        ranges[axis] = isLog ? [0, coordinates.base ** Math.max(1, Math.min(max[axis], 2))] : [min[axis], max[axis]]
      })
    }
  }
  const straight = straightFor(ranges, inner)
  // φ comes down from the top, as it does on a sphere
  if (coordinates.type === 'spherical') [straight.shift[2], straight.scale[2]] = [inner.max[2], -straight.scale[2]]
  return straight
}

const widened = ([low, high]: Range, part: number): Range => [low - part * (high - low), high + part * (high - low)]

/** How far around the visible part a drawing goes, so that a small pan does not show its end. */
const MARGIN = 0.25

/** How a frame bends what is drawn in it. `own` gives the places of a mapping that Python calculates. */
export function bendingOf(coordinates: ShownCoordinates, view: { mode: '2d'; seen: Seen<Vec2> } | { mode: '3d'; seen: Seen<Vec3> }, own?: Mapping): Bending {
  const { mode } = view
  const { type, straight } = coordinates
  const part = straight ? bendOf(coordinates) : 1
  const map = isKnown(coordinates) ? (straight ? bentPartly(coordinates, straight, part) : mappingOf(coordinates)) : straight ? between(straightMapping(straight), own!, part) : own!
  const isStraight = part <= 0
  const seen = mode === '2d' ? planeSeen(view.seen) : null

  const window = usualRanges(coordinates, mode).map((range, axis): Range => {
    if (straight && part < 1 && seen) {
      const ends = [seen.min, seen.max].map(corner => straightCoordinatesAt(straight, corner)[axis])
      return widened([Math.min(...ends), Math.max(...ends)], MARGIN)
    }
    if (type === 'own' || anglesOf(coordinates).includes(axis)) return range
    if (!seen) return [-10, 10]
    if (type === 'polar') {
      const reach = (1 + MARGIN) * Math.max(...cornersOf(seen).map(([x, y]) => Math.hypot(x, y)))
      return [-reach, reach]
    }
    return widened([seen.min[axis as 0 | 1], seen.max[axis as 0 | 1]], MARGIN)
  })
  const logs = window.map((_, axis) => (coordinates.type === 'logarithmic' && part >= 1 && (axis === 0 ? coordinates.x : coordinates.y) ? coordinates.base : null))
  return {
    dimension: mode === '2d' ? 2 : 3, map, logs, isStraight,
    hasOpposite: type === 'polar' && !isStraight, isFree: type === 'own' && !isStraight,
    window: window.map(([low, high], axis): Range => (logs[axis] === null ? [low, high] : [logs[axis] ** Math.max(low, -300 / Math.log10(logs[axis])), logs[axis] ** Math.min(high, 300 / Math.log10(logs[axis]))])),
    angles: ANGLES[type], graphOrder: GRAPH_ORDER[type].slice(0, mode === '2d' ? 2 : 3),
    // What is drawn with two numbers lies in the plane z = 0, which φ = 90° is
    third: type === 'spherical' ? Math.PI / 2 : 0,
  }
}

/** The coordinates of a place in a frame, or null when only Python knows them, or nobody. */
export function coordinatesOfPlace(coordinates: ShownCoordinates | undefined, place: Vec): Vec | null {
  if (!coordinates) return place
  if (isBending(coordinates)) return null
  if (coordinates.straight) return straightCoordinatesAt(coordinates.straight, place) as Vec
  return isKnown(coordinates) ? coordinatesAt(coordinates, place) : null
}

/** The formulas of a mapping, which are code of whoever made the board. */
export const formulasOf = (coordinates: Coordinates | undefined): string =>
  (coordinates?.type === 'own' ? JSON.stringify([coordinates.x, coordinates.y, coordinates.z]) : '')
