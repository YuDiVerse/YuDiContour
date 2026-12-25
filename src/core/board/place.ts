import { boxAround } from '../math/clip'
import type { Box } from '../math/curve'
import type { Size } from '../math/camera'
import type { Vec2 } from '../math/vec'
import { niceStep, snapToStep, stepValue } from '../math/ticks'
import { newFrame } from './create'
import { allowedView } from './history'
import { LIMITS } from './limits'
import type { Frame, Mode, View } from './schema'

/** Where a new frame goes that the user did not draw, and how the board shows some frames. */

/** The largest size of a new frame in pixels. On a small screen it takes this part of the board. */
const LARGEST: Vec2 = [560, 440]
const PART: Vec2 = [0.86, 0.74]
/** How much a new frame shows: from -6 to 6 across, so that a usual range ends inside. */
const UNITS = 12
/** Between two frames, in pixels. */
const GAP = 40
/** What a view of frames leaves free on each side: this part of the board, and at least room for the name above a frame. */
const MARGIN = 0.06
const LEAST_MARGIN = 24
const freeLength = (length: number) => length - 2 * Math.min(length / 4, Math.max(LEAST_MARGIN, MARGIN * length))

export const boxOf = ({ bounds: { x, y, width, height } }: Pick<Frame, 'bounds'>): Box<Vec2> => ({ min: [x, y], max: [x + width, y + height] })

const overlaps = (a: Box<Vec2>, b: Box<Vec2>) => [0, 1].every(axis => a.min[axis] < b.max[axis] && b.min[axis] < a.max[axis])

/** A frame in the middle of what the user sees, or beside the frames that are there. */
export function placedNewFrame(frames: readonly Frame[], view: View, area: Size, { id, mode }: { id: string; mode: Mode }): Frame {
  const step = niceStep(20 / view.zoom)
  const unit = stepValue(step)
  // Half of it is a number of steps, so the origin lies on a corner of the grid
  const [width, height] = [area.width, area.height].map((length, axis) =>
    2 * Math.max(unit, snapToStep(Math.min(LARGEST[axis], PART[axis] * length) / view.zoom / 2, step)))
  const gap = Math.max(unit, snapToStep(GAP / view.zoom, step))
  const others = frames.filter(({ parentId }) => parentId === null).map(boxOf)
  const at = (x: number, y: number): Box<Vec2> => {
    const min: Vec2 = [snapToStep(x, step), snapToStep(y, step)]
    return { min, max: [min[0] + width, min[1] + height] }
  }
  const [left, bottom] = [view.x - width / 2, view.y - height / 2]
  const places = [at(left, bottom), ...others.flatMap(({ min, max }) => [
    // First to the right, as one reads
    at(max[0] + gap, max[1] - height), at(min[0], min[1] - gap - height), at(min[0] - gap - width, max[1] - height), at(min[0], max[1] + gap),
  ])]
  const away = ({ min }: Box<Vec2>) => Math.hypot(min[0] - left, min[1] - bottom)
  const free = places.filter(place => !others.some(other => overlaps(place, other))).sort((a, b) => away(a) - away(b))
  const { min } = free[0] ?? places[0]
  // Far out, a frame is so large that its content would need more zoom than a frame may have
  const content = allowedView({ x: 0, y: 0, zoom: Math.min(width / UNITS, height / (UNITS * 0.7)) }, LIMITS.frameZoom)!
  return newFrame({
    id, mode, parentId: null,
    origin: [min[0] + width / 2, min[1] + height / 2, 0],
    bounds: { x: min[0], y: min[1], width, height },
    view: content,
  })
}

export type Range = readonly [least: number, most: number]

/** The frame with a scale of its own for each axis, so that exactly these ranges fill it. Years and grams never fit on the same scale. */
export function withRanges(frame: Frame, x: Range, y: Range): Frame {
  const { width, height } = frame.bounds
  return {
    ...frame,
    basis: [[width / (x[1] - x[0]), 0, 0], [0, height / (y[1] - y[0]), 0], [0, 0, 1]],
    view: { x: (x[0] + x[1]) / 2, y: (y[0] + y[1]) / 2, zoom: 1 },
  }
}

/** The view that shows all of the boxes, at most this much larger than now. */
export function viewOfBoxes(boxes: readonly Box<Vec2>[], { width, height }: Size, mostZoom: number): View | null {
  if (boxes.length === 0 || !(width > 0 && height > 0)) return null
  const { min, max } = boxAround(boxes.flatMap(box => [box.min, box.max]))
  const zoom = Math.min(mostZoom, freeLength(width) / (max[0] - min[0]), freeLength(height) / (max[1] - min[1]))
  return allowedView({ x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, zoom }, LIMITS.boardZoom)
}

/** Moves the view as little as possible, so that the box is on the board. */
export function viewWithBox(view: View, box: Box<Vec2>, { width, height }: Size): View {
  const fitting = viewOfBoxes([box], { width, height }, view.zoom)
  if (!fitting) return view
  const { zoom } = fitting
  const moved = ([[view.x, width], [view.y, height]] as const).map(([middle, length], axis) => {
    const half = freeLength(length) / 2 / zoom
    const [least, most] = [box.max[axis] - half, box.min[axis] + half]
    return Math.min(Math.max(middle, least), Math.max(least, most))
  })
  return { x: moved[0], y: moved[1], zoom }
}
