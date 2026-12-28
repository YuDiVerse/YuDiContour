import type { SpaceFrame } from '../core/board/space'
import type { Camera, Size } from '../core/math/camera'
import type { Box } from '../core/math/curve'
import { niceStep, stepValue, ticks } from '../core/math/ticks'
import { dot, length, scale, type Vec2, type Vec3 } from '../core/math/vec'
import type { Label } from '../render2d/grid'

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

const NAMES = ['x', 'y', 'z']

/**
 * The numbers and names of all three axes, in pixels from the corner of the frame. `visible` is the part
 * that can be seen. The most important ones are first, for a caller that leaves out what has no room.
 */
export function spaceLabels({ frame, toWorld }: SpaceFrame, camera: Pick<Camera, 'project' | 'pixelsAt'>, size: Size, visible: Box<Vec2>, widthOf: (text: string) => number): Label[] {
  const target = frame.camera.target as Vec3
  const away = length([0, 1, 2].map(axis => frame.camera.position[axis] - target[axis]) as Vec3)
  const { min, max } = visible
  const isIn = (x: number, y: number, margin: number) => x >= min[0] + margin && x <= max[0] - margin && y >= min[1] + margin && y <= max[1] - margin
  const names: Label[] = []
  const numbers: Label[] = []
  const zero = camera.project([0, 0, 0])
  const middle = { x: size.width / 2, y: size.height / 2 }

  toWorld.basis.forEach((vector, index) => {
    const axis = index as 0 | 1 | 2
    const long = length(vector)
    if (!(long > 0)) return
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
      names.push({ text: NAMES[axis], axis, x: point.x - side[0] * AWAY, y: point.y - side[1] * AWAY, width: widthOf(NAMES[axis]), height: HEIGHT })
      break
    }
    if (isPoint) return
    const step = niceStep(Math.max(LEAST_DISTANCE / pixels, Math.abs(nearest) * 2 ** -40), frame.gridStep)
    const unit = stepValue(step)
    const count = Math.min(200, Math.ceil(reach / unit))
    const first = Math.round(nearest / unit)
    let last: { x: number; y: number } | null = null
    for (const { value, label } of ticks((first - count) * unit, (first + count) * unit, step)) {
      if (value === 0) continue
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
  numbers.sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y))
  const origin: Label[] = zero && isIn(zero.x, zero.y + AWAY, 4) ? [{ text: '0', axis: null, x: zero.x, y: zero.y + AWAY + 2, width: widthOf('0'), height: HEIGHT }] : []
  return [...names, ...origin, ...numbers]
}
