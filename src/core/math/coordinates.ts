import type { Vec2, Vec3 } from './vec'

/**
 * What the numbers of a frame mean. The coordinates of a point go through a mapping, which gives its
 * place in the plane or in space, and then the base vectors of the frame bring it onto the board.
 *
 * - Polar: `(r, θ)`, with θ from the first base vector. A negative r lies on the opposite side.
 * - Cylindrical: `(r, θ, z)`.
 * - Spherical: `(r, θ, φ)`, as in calculus: θ goes around, and φ comes down from the z axis, from 0 to π.
 * - Logarithmic: the place of x is its logarithm, so equal steps multiply. Only positive numbers have a place.
 */
export type KnownSystem =
  | { readonly type: 'polar' }
  | { readonly type: 'logarithmic'; readonly x: boolean; readonly y: boolean; readonly base: number }
  | { readonly type: 'cylindrical' }
  | { readonly type: 'spherical' }

/** Places for many points at once: an array for each coordinate gives an array for each number of the place. NaN has no place. */
export type Mapping = (coordinates: readonly Float64Array[]) => Float64Array[]

/** Straight axes instead: the place along each base vector is `shift + scale · coordinate`. */
export interface Straight {
  shift: number[]
  scale: number[]
}

export const dimensionOf = ({ type }: KnownSystem): 2 | 3 => (type === 'polar' || type === 'logarithmic' ? 2 : 3)

/** Which coordinates are angles. */
export const ANGLES = { polar: [1], logarithmic: [], cylindrical: [1], spherical: [1, 2], own: [] } as const satisfies Record<string, readonly number[]>

/** As people write them. */
export const SHOWN_NAMES = {
  polar: ['r', 'θ'], logarithmic: ['x', 'y'], cylindrical: ['r', 'θ', 'z'], spherical: ['r', 'θ', 'φ'], own: ['u', 'v', 'w'],
} as const satisfies Record<string, readonly string[]>

/** As formulas in Python write them. */
export const CODE_NAMES = {
  polar: ['r', 'theta'], logarithmic: ['x', 'y'], cylindrical: ['r', 'theta', 'z'], spherical: ['r', 'theta', 'phi'], own: ['u', 'v', 'w'],
} as const satisfies Record<string, readonly string[]>

/**
 * The coordinates that a graph goes over, and last the one that is its height. A graph in polar
 * coordinates is `r = f(θ)`, and a surface in spherical ones `r = f(θ, φ)`.
 */
export const GRAPH_ORDER = {
  polar: [1, 0], logarithmic: [0, 1], cylindrical: [0, 1, 2], spherical: [1, 2, 0], own: [0, 1, 2],
} as const satisfies Record<string, readonly number[]>

/** The logarithm for a base. Those of 2 and 10 are exact for their powers. */
export function logarithm(value: number, base: number): number {
  if (!(value > 0)) return NaN
  return base === 10 ? Math.log10(value) : base === 2 ? Math.log2(value) : Math.log(value) / Math.log(base)
}

const isLogarithmic = (system: KnownSystem, axis: number) => system.type === 'logarithmic' && (axis === 0 ? system.x : system.y)

export function mappingOf(system: KnownSystem): Mapping {
  if (system.type === 'logarithmic') {
    return coordinates => coordinates.map((values, axis) => (isLogarithmic(system, axis) ? values.map(value => logarithm(value, system.base)) : values))
  }
  return ([r, theta, third]) => {
    const count = r.length
    const [x, y] = [new Float64Array(count), new Float64Array(count)]
    const isSpherical = system.type === 'spherical'
    const z = isSpherical ? new Float64Array(count) : third
    for (let index = 0; index < count; index++) {
      const across = isSpherical ? r[index] * Math.sin(third[index]) : r[index]
      x[index] = across * Math.cos(theta[index])
      y[index] = across * Math.sin(theta[index])
      if (isSpherical) z[index] = r[index] * Math.cos(third[index])
    }
    return dimensionOf(system) === 2 ? [x, y] : [x, y, z]
  }
}

const TURN = 2 * Math.PI

/** The angle of a direction, from 0 to less than a whole turn. */
export function angleOf(x: number, y: number): number {
  const angle = Math.atan2(y, x)
  // A tiny negative angle would round to a whole turn
  return angle >= 0 ? angle + 0 : Math.min(angle + TURN, TURN * (1 - Number.EPSILON / 2))
}

/** The coordinates of a place. In the middle every angle is right, and it gives 0. */
export function coordinatesAt(system: KnownSystem, place: Vec2): Vec2
export function coordinatesAt(system: KnownSystem, place: Vec3): Vec3
export function coordinatesAt(system: KnownSystem, place: Vec2 | Vec3): Vec2 | Vec3
export function coordinatesAt(system: KnownSystem, place: Vec2 | Vec3): Vec2 | Vec3 {
  const [x, y, z = 0] = place
  switch (system.type) {
    case 'logarithmic': return [system.x ? system.base ** x : x, system.y ? system.base ** y : y]
    case 'polar': return [Math.hypot(x, y), angleOf(x, y)]
    case 'cylindrical': return [Math.hypot(x, y), angleOf(x, y), z]
    case 'spherical': return [Math.hypot(x, y, z), angleOf(x, y), Math.atan2(Math.hypot(x, y), z)]
  }
}

export const straightMapping = ({ shift, scale }: Straight): Mapping => coordinates =>
  coordinates.map((values, axis) => values.map(value => shift[axis] + scale[axis] * value))

/** The coordinates of a place when the axes are straight. */
export const straightCoordinatesAt = ({ shift, scale }: Straight, place: readonly number[]): number[] =>
  place.map((value, axis) => (value - shift[axis]) / scale[axis])

/** On the way between two mappings: 0 is the first one and 1 the second one. A point needs a place in both, except at the ends. */
export function between(first: Mapping, second: Mapping, part: number): Mapping {
  if (part <= 0) return first
  if (part >= 1) return second
  return coordinates => {
    const [from, to] = [first(coordinates), second(coordinates)]
    return from.map((values, axis) => values.map((value, index) => value + part * (to[axis][index] - value)))
  }
}

/**
 * On the way from straight axes to those of a system, which are 0 and 1. Angles around an axis close like a fan: the lines of
 * one distance are arcs whose centre comes from far away. So nothing folds and no line crosses another one. That needs straight
 * axes on which φ comes down, as it does on a sphere. Everything else goes straight.
 */
export function bentPartly(system: KnownSystem, straight: Straight, part: number): Mapping {
  const [wide, high, up] = straight.scale
  const isFan = system.type !== 'logarithmic' && wide > 0 && high > 0 && (system.type !== 'spherical' || up < 0)
  if (part <= 0 || part >= 1 || !isFan) return between(straightMapping(straight), mappingOf(system), part)
  const isSpherical = system.type === 'spherical'
  const shift = straight.shift.map(value => (1 - part) * value)
  const size = wide ** (1 - part)
  return ([r, theta, third]) => {
    const [x, y] = [new Float64Array(r.length), new Float64Array(r.length)]
    const z = third && new Float64Array(r.length)
    for (let index = 0; index < r.length; index++) {
      let distance = size * r[index]
      if (isSpherical) {
        // First in the half plane of one θ, where φ = 90° stays in the middle
        const [across, along] = inFan(distance, Math.PI / 2 - third[index], -up, part)
        distance = across
        z[index] = shift[2] + (1 - part) * up * Math.PI / 2 + along
      } else if (third) z[index] = shift[2] + ((1 - part) * up + part) * third[index]
      const [across, along] = inFan(distance, theta[index], high, part)
      x[index] = shift[0] + across
      y[index] = shift[1] + along
    }
    return z ? [x, y, z] : [x, y]
  }
}

/** Where a point is when straight axes have closed to a part of their angle. `size`: how long an angle of 1 is on the straight axis. */
function inFan(distance: number, angle: number, size: number, part: number): [across: number, along: number] {
  const far = size * (1 / part - 1)
  // The centre is far away at first, so its distance is never in a difference
  return [distance * Math.cos(part * angle) - 2 * far * Math.sin(part * angle / 2) ** 2, (distance + far) * Math.sin(part * angle)]
}

/** Straight axes on which these ranges fill the box. */
export function straightFor(ranges: readonly (readonly [number, number])[], box: { min: readonly number[]; max: readonly number[] }): Straight {
  const scale = ranges.map(([low, high], axis) => (box.max[axis] - box.min[axis]) / (high - low))
  return { scale, shift: ranges.map(([low], axis) => box.min[axis] - scale[axis] * low) }
}

/**
 * How the frame stretches at a point: the length of a small step along each coordinate, for a step of 1. Their product is
 * the determinant of the derivative without its sign: r for polar coordinates, and r² sin φ for spherical ones.
 */
export function stretchAt(system: KnownSystem, coordinates: readonly number[]): number[] {
  switch (system.type) {
    case 'logarithmic': return coordinates.map((value, axis) => (isLogarithmic(system, axis) ? 1 / (value * Math.log(system.base)) : 1))
    case 'polar': return [1, Math.abs(coordinates[0])]
    case 'cylindrical': return [1, Math.abs(coordinates[0]), 1]
    case 'spherical': return [1, Math.abs(coordinates[0] * Math.sin(coordinates[2])), Math.abs(coordinates[0])]
  }
}
