import { apply, reverse, type Affine } from '../math/affine'
import { mappingOf, straightMapping, type Mapping } from '../math/coordinates'
import { distance, type Vec2 } from '../math/vec'
import { anglesOf, coordinatesOfPlace, isKnown, namesOf } from './coordinates'
import type { Coordinates } from './schema'

/** The way between the numbers in the code of a frame in the plane and the pixels of the screen, for everything that the pointer moves. */
export interface Ground {
  /** Where the coordinates are on the screen. */
  screenOf(at: readonly number[]): Vec2
  /** Which coordinates are at a point of the screen. Null where there are none. */
  at(point: Vec2): Vec2 | null
  /** The names of the coordinates. Straight axes need none. */
  names: readonly string[]
  /** Which of both coordinates are angles. */
  angles: readonly number[]
  /** The bases of the logarithmic axes, and null for the others. */
  logs: readonly (number | null)[]
}

/** Where a place in the plane lies. */
export function placeOf(coordinates: Coordinates | undefined, at: readonly number[]): Vec2 {
  if (!coordinates) return [at[0], at[1]]
  const map: Mapping | null = coordinates.straight ? straightMapping(coordinates.straight) : isKnown(coordinates) ? mappingOf(coordinates) : null
  if (!map) return [NaN, NaN]
  const [x, y] = map([Float64Array.of(at[0]), Float64Array.of(at[1])])
  return [x[0], y[0]]
}

/** Null for a frame without a way back, and for a mapping that only Python can calculate. */
export function groundOf(coordinates: Coordinates | undefined, toScreen: Affine<Vec2>): Ground | null {
  const back = reverse(toScreen)
  if (!back || (coordinates && !isKnown(coordinates) && !coordinates.straight)) return null
  const isLogarithmic = coordinates?.type === 'logarithmic' && !coordinates.straight
  return {
    screenOf: at => apply(toScreen, placeOf(coordinates, at)),
    at(point) {
      const found = coordinatesOfPlace(coordinates, back.point(point))
      return found && found.every(Number.isFinite) ? [found[0], found[1]] : null
    },
    names: coordinates ? namesOf(coordinates, '2d') : [],
    angles: coordinates ? anglesOf(coordinates) : [],
    logs: isLogarithmic ? [coordinates.x ? coordinates.base : null, coordinates.y ? coordinates.base : null] : [null, null],
  }
}

/** How many pixels one unit of a coordinate is at a place. */
export function pixelsPerUnit({ screenOf }: Ground, at: readonly number[], axis: number): number {
  const by = 1e-4 * Math.max(1e-6, Math.abs(at[axis]) || 1)
  const ends = [by, -by].map(way => screenOf(at.map((value, index) => (index === axis ? value + way : value))))
  return distance(ends[0], ends[1]) / (2 * by)
}
