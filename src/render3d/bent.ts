import { gridOf } from '../core/board/bentGrid'
import { bendingOf, isKnown, namesOf, type ShownCoordinates } from '../core/board/coordinates'
import type { GridObject } from '../core/board/scene'
import type { Seen } from '../core/math/bend'
import { niceStep, stepValue, type AngleUnit } from '../core/math/ticks'
import type { Vec3 } from '../core/math/vec'

/** What a 3D frame shows of its coordinates. This file only calculates. */
export type SpaceGrid =
  /** Three axes and a floor of squares. */
  | { kind: 'straight' }
  /** A floor of circles and rays, with θ around. `hasTop`: φ comes down from the third axis. */
  | { kind: 'round'; hasTop: boolean }
  /** The lines of a mapping, or of straight axes that are not those of the base vectors. */
  | { kind: 'lines'; grid: GridObject | undefined; names: readonly string[] }

const STRAIGHT: SpaceGrid = { kind: 'straight' }

/** The lines look the same from every side, so they are as fine as they need to be for a large picture. */
const SEEN: Seen<Vec3> = {
  toScreen: { origin: [0, 0, 0], basis: [[60, 0, 0], [0, 60, 0], [0, 0, 60]] },
  visible: { min: [-1e6, -1e6, -1e6], max: [1e6, 1e6, 1e6] },
}

/** The picture asks for it at each turn of the camera. */
const made = new WeakMap<ShownCoordinates, { angles: AngleUnit; look: SpaceGrid }>()

/** `drawn` is the grid that Python calculated for an own mapping. */
export function spaceGridOf(coordinates: ShownCoordinates | null, drawn: GridObject | undefined, angles: AngleUnit): SpaceGrid {
  if (!coordinates) return STRAIGHT
  const names = namesOf(coordinates, '3d')
  if (!isKnown(coordinates)) return { kind: 'lines', grid: drawn, names }
  if (!coordinates.straight && coordinates.bend === undefined) return { kind: 'round', hasTop: coordinates.type === 'spherical' }
  const old = made.get(coordinates)
  if (old?.angles === angles) return old.look
  const view = { mode: '3d', seen: SEEN } as const
  const look: SpaceGrid = { kind: 'lines', grid: gridOf(bendingOf(coordinates, view), coordinates, view, angles), names }
  made.set(coordinates, { angles, look })
  return look
}

/** The angles stand at a circle of this size, which is a round number. `away` is how far the camera is, in units of the first base vector. */
export const roundRadius = (away: number, gridStep: number): number => stepValue(niceStep(0.25 * away, gridStep))
