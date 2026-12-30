import type { SpaceFrame } from '../core/board/space'
import type { Camera, Size } from '../core/math/camera'
import type { Box } from '../core/math/curve'
import { angleTicks, niceAngle, niceStep, stepValue, ticks, type AngleUnit } from '../core/math/ticks'
import { apply } from '../core/math/affine'
import { dot, length, scale, type Vec2, type Vec3 } from '../core/math/vec'
import type { Label } from '../render2d/grid'
import type { ScreenSpace } from './screen'
import { roundRadius, type SpaceGrid } from './bent'

/** The numbers on the axes of a 3D frame. This file only calculates, `render2d/paint.ts` writes them. */

const HEIGHT = 12
/** Between two numbers, in pixels along the axis as it is at the target. */
const LEAST_DISTANCE = 42
/** Numbers go this far from the target, in distances to the camera. Behind that they are too small to say anything. */
const REACH = 0.75
/** From the axis to the middle of a number. */
const AWAY = 13
/** The names stay this far from the border. */
const MARGIN = 14
/** Where the name of an axis can stand is looked for in this many steps. */
const NAME_STEPS = 60

/** The straight axes of each kind, by the vector that they lie along. */
const NAMES = { straight: ['x', 'y', 'z'], round: ['r', null, 'z'], top: ['r', null, null] } as const
const TURN = 2 * Math.PI

/**
 * The numbers and names of all three axes, in pixels from the corner of the frame. `visible` is the part
 * that can be seen. The most important ones are first, for a caller that leaves out what has no room.
 */
export function spaceLabels({ frame, toWorld }: SpaceFrame, camera: Pick<Camera, 'project' | 'pixelsAt'>, size: Size, visible: Box<Vec2>, widthOf: (text: string) => number, grid: SpaceGrid = { kind: 'straight' }, angles: AngleUnit = 'pi'): Label[] {
  const target = frame.camera.target as Vec3
  const away = length([0, 1, 2].map(axis => frame.camera.position[axis] - target[axis]) as Vec3)
  const { min, max } = visible
  const isIn = (x: number, y: number, margin: number) => x >= min[0] + margin && x <= max[0] - margin && y >= min[1] + margin && y <= max[1] - margin
  const names: Label[] = []
  const numbers: Label[] = []
  const zero = camera.project([0, 0, 0])
  const middle = { x: size.width / 2, y: size.height / 2 }
  /** Beside a point, on the side that is away from the zero of the frame. */
  const outside = (text: string, axis: 0 | 1 | 2, place: Vec3, from: { x: number; y: number }, distance = AWAY): Label | null => {
    const point = camera.project(apply(toWorld, place))
    if (!point) return null
    const width = widthOf(text)
    const [dx, dy] = [point.x - from.x, point.y - from.y]
    const far = Math.hypot(dx, dy) || 1
    const [x, y] = [point.x + (dx / far) * (distance + 0.3 * width), point.y + (dy / far) * distance]
    return isIn(x, y, 4) ? { text, axis, x, y, width, height: HEIGHT } : null
  }
  const isThere = (label: Label | null) => label !== null
  if (grid.kind === 'lines') {
    const center = zero ?? middle
    return (grid.grid?.labels ?? []).map(({ text, at, axis }, index, all) =>
      // The last number of each coordinate says which one it is
      outside(all[index + 1]?.axis === axis ? text : `${grid.names[axis]} = ${text}`, axis as 0 | 1 | 2, at as Vec3, center)).filter(isThere)
  }
  const axisNames = grid.kind === 'straight' ? NAMES.straight : grid.hasTop ? NAMES.top : NAMES.round

  toWorld.basis.forEach((vector, index) => {
    const axis = index as 0 | 1 | 2
    const long = length(vector)
    const name = axisNames[axis]
    if (!(long > 0) || name === null) return
    const at = (value: number) => camera.project(scale(vector, value))
    const nearest = dot(target, vector) / (long * long)
    const reach = (REACH * away) / long
    const pixels = camera.pixelsAt(target) * long
    if (!(pixels > 0 && Number.isFinite(pixels))) return

    // The direction of the axis on the screen, to stand beside it
    const [low, high] = [at(nearest - 0.01 * reach), at(nearest + 0.01 * reach)]
    if (!low || !high) return
    const way: Vec2 = [high.x - low.x, high.y - low.y]
    const seen = length(way)
    // The axis points at the viewer, so all its numbers are at one place
    const isPoint = seen < 0.02 * reach * pixels * 0.15
    let side: Vec2 = seen > 0 ? [-way[1] / seen, way[0] / seen] : [0, 1]
    // Below an axis that lies and left of one that stands
    if (Math.abs(side[1]) > 0.35 ? side[1] < 0 : side[0] > 0) side = [-side[0], -side[1]]

    for (let step = NAME_STEPS; step > 0 && !isPoint; step--) {
      const value = Math.max(0, nearest) + (step / NAME_STEPS) * reach
      const point = at(value)
      if (!point || !isIn(point.x, point.y, MARGIN)) continue
      names.push({ text: name, axis, x: point.x - side[0] * AWAY, y: point.y - side[1] * AWAY, width: widthOf(name), height: HEIGHT })
      break
    }
    if (isPoint) return
    const step = niceStep(Math.max(LEAST_DISTANCE / pixels, Math.abs(nearest) * 2 ** -40), frame.gridStep)
    const unit = stepValue(step)
    const count = Math.min(200, Math.ceil(reach / unit))
    const first = Math.round(nearest / unit)
    let last: { x: number; y: number } | null = null
    for (const { value, label } of ticks((first - count) * unit, (first + count) * unit, step)) {
      if (value === 0 || (value < 0 && name === 'r')) continue
      const point = at(value)
      if (!point) continue
      const width = widthOf(label)
      const [x, y] = [point.x + side[0] * (AWAY + 0.3 * width), point.y + side[1] * AWAY]
      if (!isIn(x, y, 4)) continue
      // With perspective the numbers get nearer to each other in the distance
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.55 * LEAST_DISTANCE) continue
      last = point
      numbers.push({ text: label, axis, x, y, width, height: HEIGHT })
    }
  })
  if (grid.kind === 'round' && zero && length(toWorld.basis[0]) > 0) {
    const long = length(toWorld.basis[0])
    const radius = roundRadius(away / long, frame.gridStep)
    const step = Math.max(niceAngle((1.3 * LEAST_DISTANCE) / (radius * long * camera.pixelsAt([0, 0, 0])), angles), Math.PI / 6)
    const around = (angle: number): Vec3 => [radius * Math.cos(angle), radius * Math.sin(angle), 0]
    const down = (angle: number): Vec3 => [radius * Math.sin(angle), 0, radius * Math.cos(angle)]
    /** Not where the line begins, because an axis is there. */
    const read = (axis: 1 | 2, name: string, end: number, at: (angle: number) => Vec3) => {
      const inside = angleTicks(step / 2, end - step / 2, step, angles)
      numbers.push(...inside.map(({ value, label }) => outside(label, axis, at(value), zero)).filter(isThere))
      names.push(...[outside(name, axis, at(1.5 * step), zero, 1.3 * AWAY)].filter(isThere))
    }
    read(1, 'θ', TURN, around)
    if (grid.hasTop) read(2, 'φ', Math.PI, down)
  }
  numbers.sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y))
  const origin: Label[] = zero && isIn(zero.x, zero.y + AWAY, 4) ? [{ text: '0', axis: null, x: zero.x, y: zero.y + AWAY + 2, width: widthOf('0'), height: HEIGHT }] : []
  return [...names, ...origin, ...numbers]
}

/** The same for a frame on the board, whose numbers are `by` times as large as usual. */
export function labelsInSpace({ frames: [root], camera, corner, size, placed }: ScreenSpace, grid: SpaceGrid, angles: AngleUnit, by: number, widthOf: (text: string) => number): Label[] {
  const { min, max } = placed.clip!
  const [left, top] = scale(corner, 1 / by)
  const visible: Box<Vec2> = { min: [min[0] / by - left, min[1] / by - top], max: [max[0] / by - left, max[1] / by - top] }
  const seen = {
    project: (point: Vec3) => {
      const found = camera.project(point)
      return found && { ...found, x: found.x / by, y: found.y / by }
    },
    pixelsAt: (point: Vec3) => camera.pixelsAt(point) / by,
  }
  return spaceLabels(root, seen, { width: size.width / by, height: size.height / by }, visible, widthOf, grid, angles).map(label => ({ ...label, x: label.x + left, y: label.y + top }))
}
