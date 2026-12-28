import { apply, reverse, type Affine } from '../math/affine'
import type { Camera } from '../math/camera'
import { mappingOf, straightMapping, type Mapping } from '../math/coordinates'
import { rayLine, rayPlane } from '../math/picking'
import { cross, distance, dot, length, type Vec, type Vec2, type Vec3 } from '../math/vec'
import { anglesOf, coordinatesOfPlace, hasGround, isKnown, namesOf } from './coordinates'
import { LIMITS } from './limits'
import type { Coordinates } from './schema'

/** The way between the numbers in the code of a frame and the pixels of the screen, for everything that the pointer moves. */
export interface Ground {
  /** Where the coordinates are on the screen. */
  screenOf(at: readonly number[]): Vec2
  /** Which coordinates are at a point of the screen. Null where there are none. */
  at(point: Vec2): number[] | null
  /** The names of the coordinates. Straight axes need none. */
  names: readonly string[]
  /** Which coordinates are angles. */
  angles: readonly number[]
  /** The bases of the logarithmic axes, and null for the others. */
  logs: readonly (number | null)[]
  /** The coordinates that stay, because in space a point moves in a plane or along a line. */
  fixed: readonly number[]
  /** Those that follow from the others there, so they cannot be round too. */
  loose: readonly number[]
  /** Whether a place is where the point can move to. In space it can look near and be far in front or behind. */
  has(at: readonly number[]): boolean
}

const isSpatial = ({ type, w }: Coordinates & { w?: unknown }) => type === 'cylindrical' || type === 'spherical' || w !== undefined

/** Where a place lies. Two numbers in space lie on its floor, and without other coordinates they are the place. */
export function placeOf(coordinates: Coordinates | undefined, at: readonly number[]): Vec {
  if (!coordinates) return at as unknown as Vec
  const all = isSpatial(coordinates) && at.length === 2 ? [...at, coordinates.type === 'spherical' && !coordinates.straight ? Math.PI / 2 : 0] : at
  const map: Mapping | null = coordinates.straight ? straightMapping(coordinates.straight) : isKnown(coordinates) ? mappingOf(coordinates) : null
  if (!map) return all.map(() => NaN) as unknown as Vec
  return map(all.map(value => Float64Array.of(value))).map(([value]) => value) as unknown as Vec
}

const inSpace = ([x, y, z = 0]: Vec | readonly number[]): Vec3 => [x, y, z]

/** The coordinates of something that is drawn. In space it can have two numbers only. */
export const coordinatesOf = (coordinates: Coordinates | undefined, place: Vec): Vec | null =>
  coordinatesOfPlace(coordinates, coordinates && isSpatial(coordinates) ? inSpace(place) : place)

/** Null for a frame without a way back, and for a mapping that only Python can calculate. */
export function groundOf(coordinates: Coordinates | undefined, toScreen: Affine<Vec2>): Ground | null {
  const back = reverse(toScreen)
  if (!back || !hasGround(coordinates)) return null
  const isLogarithmic = coordinates?.type === 'logarithmic' && !coordinates.straight
  return {
    screenOf: at => apply(toScreen, placeOf(coordinates, at) as Vec2),
    at(point) {
      const found = coordinatesOfPlace(coordinates, back.point(point))
      return found && found.every(Number.isFinite) ? [found[0], found[1]] : null
    },
    names: coordinates ? namesOf(coordinates, '2d') : [],
    angles: coordinates ? anglesOf(coordinates) : [],
    logs: isLogarithmic ? [coordinates.x ? coordinates.base : null, coordinates.y ? coordinates.base : null] : [null, null],
    fixed: [], loose: [], has: () => true,
  }
}

/** How one sees a frame in space. */
export interface Sight {
  toWorld: Affine<Vec3>
  camera: Camera
  /** The place of the picture on the screen. */
  corner: Vec2
}

/** A plane that one sees more from the side than this has no useful places: a pixel would be far. It is the sine of the angle. */
const FLATTEST = 0.03

/**
 * The same for a frame in space. The point moves in the plane through `through` that is parallel to the floor, or up and down.
 * `through` are coordinates.
 */
export function groundInSpace(coordinates: Coordinates | undefined, { toWorld, camera, corner }: Sight, through: readonly number[], isUp: boolean): Ground | null {
  if (!reverse(toWorld) || !hasGround(coordinates)) return null
  const [x, y, z] = inSpace(placeOf(coordinates, through))
  const [i, j, k] = toWorld.basis
  const normal = cross(i, j)
  const system = coordinates && !coordinates.straight ? coordinates.type : null
  const fixed = system === 'spherical' ? (isUp ? [1] : []) : isUp ? [0, 1] : [2]
  return {
    screenOf(at) {
      const seen = camera.project(apply(toWorld, inSpace(placeOf(coordinates, at))))
      return seen ? [seen.x + corner[0], seen.y + corner[1]] : [NaN, NaN]
    },
    at([left, top]) {
      const ray = camera.ray(left - corner[0], top - corner[1])
      let place: Vec3
      if (isUp) {
        const { s } = rayLine(ray, apply(toWorld, [x, y, 0]), k)
        place = [x, y, s]
      } else {
        if (Math.abs(dot(ray.direction, normal)) < FLATTEST * length(ray.direction) * length(normal)) return null
        const hit = rayPlane(ray, apply(toWorld, [0, 0, z]), i, j)
        if (!hit) return null
        place = [hit.u, hit.v, z]
      }
      const found = coordinatesOfPlace(coordinates, place)
      if (!found?.every(value => Math.abs(value) < LIMITS.coordinate)) return null
      return [...found].map((value, axis) => (fixed.includes(axis) ? through[axis] ?? value : value))
    },
    names: coordinates ? namesOf(coordinates, '3d') : [],
    angles: coordinates ? anglesOf(coordinates) : [],
    logs: [null, null, null],
    fixed, loose: system === 'spherical' ? [0, 2] : [],
    has(at) {
      const other = inSpace(placeOf(coordinates, at))
      const isSame = (axis: number) => Math.abs(other[axis] - [x, y, z][axis]) <= 1e-9 * Math.max(1, Math.abs(other[axis]), Math.abs([x, y, z][axis]))
      return isUp ? isSame(0) && isSame(1) : isSame(2)
    },
  }
}

/** How many pixels one unit of a coordinate is at a place. */
export function pixelsPerUnit({ screenOf }: Ground, at: readonly number[], axis: number): number {
  const by = 1e-4 * Math.max(1e-6, Math.abs(at[axis]) || 1)
  const ends = [by, -by].map(way => screenOf(at.map((value, index) => (index === axis ? value + way : value))))
  return distance(ends[0], ends[1]) / (2 * by)
}
