import type { Corner, Side } from '../board/text'
import { wayTo } from '../board/text'
import { clipSegment } from '../math/clip'
import type { Box } from '../math/curve'
import type { Vec2 } from '../math/vec'

/** Finds places for texts where nothing else is. Everything is in pixels, and y goes down. */

export const boxAt = ([x, y]: Vec2, [width, height]: Vec2): Box<Vec2> => ({ min: [x - width / 2, y - height / 2], max: [x + width / 2, y + height / 2] })

/** Whether two boxes are nearer to each other than `gap`. */
export const areNear = (a: Box<Vec2>, b: Box<Vec2>, gap = 0): boolean =>
  a.min[0] < b.max[0] + gap && b.min[0] < a.max[0] + gap && a.min[1] < b.max[1] + gap && b.min[1] < a.max[1] + gap

/** All pairs of boxes that lie on each other, as their places in the list. */
export function overlaps(boxes: readonly Box<Vec2>[]): [number, number][] {
  const order = boxes.map((_, index) => index).sort((a, b) => boxes[a].min[0] - boxes[b].min[0])
  return order.flatMap((one, at) => {
    const found: [number, number][] = []
    for (let next = at + 1; next < order.length && boxes[order[next]].min[0] < boxes[one].max[0]; next++) {
      if (areNear(boxes[one], boxes[order[next]])) found.push([one, order[next]])
    }
    return found
  })
}

/** Which of them stay when each one that lies on an earlier one goes. */
export function withoutOverlaps(boxes: readonly Box<Vec2>[]): boolean[] {
  const stays = boxes.map(() => true)
  for (const [low, high] of overlaps(boxes).map(pair => pair.sort((a, b) => a - b)).sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    if (stays[low]) stays[high] = false
  }
  return stays
}

/** The part of a box that lies in another one, from 0 to 1. */
function partIn(box: Box<Vec2>, other: Box<Vec2>): number {
  const long = (axis: 0 | 1) => Math.max(0, Math.min(box.max[axis], other.max[axis]) - Math.max(box.min[axis], other.min[axis]))
  const area = (box.max[0] - box.min[0]) * (box.max[1] - box.min[1])
  return area > 0 ? (long(0) * long(1)) / area : 0
}

/** What is near a point. */
export interface Around {
  visible: Box<Vec2>
  /** Other texts, legends and names. */
  taken: readonly Box<Vec2>[]
  /** What the frame draws, as far as a text should not cover it. */
  lines: readonly (readonly [Vec2, Vec2])[]
  points: readonly Vec2[]
}

/** The first one is the best when all are free. */
const FREE_SIDES: readonly Side[] = ['above right', 'above left', 'below right', 'below left', 'above', 'right', 'left', 'below']
/** Lying on another text is worse than everything else, and being cut off is worse than covering lines. */
const [ON_TEXT, CUT_OFF, ON_LINE, MOST_ON_LINES] = [1000, 300, 10, 60]
/** Another side must be better by this much, so that a text does not change it for nothing. One line less is enough, and an earlier place in the list is not. */
const WORTH_MOVING = 8

/** The side of a point where a text covers least. `now` is where it is, if it has a place already. */
export function freeSide(point: Vec2, size: Vec2, distance: number, { visible, taken, lines, points }: Around, now?: Side): Side {
  const costOf = (side: Side) => {
    const [x, y] = wayTo(side, size, distance)
    const box = boxAt([point[0] + x, point[1] + y], size)
    const inBox = ([px, py]: Vec2) => px > box.min[0] && px < box.max[0] && py > box.min[1] && py < box.max[1]
    const covered = lines.filter(([from, to]) => clipSegment(from, to, box) !== null).length + points.filter(inBox).length
    const outside = 1 - partIn(box, visible)
    return FREE_SIDES.indexOf(side) + taken.filter(other => areNear(box, other, 2)).length * ON_TEXT +
      (outside > 0.001 ? CUT_OFF * (1 + outside) : 0) + Math.min(MOST_ON_LINES, ON_LINE * covered)
  }
  const costs = FREE_SIDES.map(costOf)
  const best = costs.indexOf(Math.min(...costs))
  const isGood = now !== undefined && FREE_SIDES.includes(now) && costs[FREE_SIDES.indexOf(now)] < costs[best] + WORTH_MOVING
  return isGood ? now : FREE_SIDES[best]
}

/** Between a corner and what stands in it, and between two things in a corner. */
const CORNER_GAP = 10
const NEXT_GAP = 6

/** The corners of a frame. What comes first is nearest to the corner, and the next one stands below it, or above it in a lower corner. */
export class Corners {
  readonly boxes: Box<Vec2>[] = []
  private readonly area: Box<Vec2>
  private readonly covers: readonly Box<Vec2>[]
  /** `covers` are the buttons that lie over the frame. */
  constructor(area: Box<Vec2>, covers: readonly Box<Vec2>[] = []) {
    this.area = area
    this.covers = covers
  }

  /** The room between both sides. */
  get width() { return this.area.max[0] - this.area.min[0] - 2 * CORNER_GAP }

  /** Where something of this size would stand. */
  placeFor(corner: Corner, [width, height]: Vec2): Box<Vec2> {
    const { min, max } = this.area
    const isLeft = corner.endsWith('left')
    let left = isLeft ? min[0] + CORNER_GAP : max[0] - CORNER_GAP - width
    const isTop = corner.startsWith('top')
    let top = isTop ? min[1] + CORNER_GAP : max[1] - CORNER_GAP - height
    const others = [...this.boxes, ...this.covers]
    for (let round = 0; round <= others.length; round++) {
      const box: Box<Vec2> = { min: [left, top], max: [left + width, top + height] }
      const other = others.find(one => areNear(one, box, NEXT_GAP - 0.01))
      if (!other) return box
      const nextTop = isTop ? other.max[1] + NEXT_GAP : other.min[1] - NEXT_GAP - height
      const nextLeft = isLeft ? other.max[0] + NEXT_GAP : other.min[0] - NEXT_GAP - width
      // Buttons can be high and narrow, and then the way beside them is shorter
      const hasRoom = nextLeft >= min[0] + CORNER_GAP && nextLeft + width <= max[0] - CORNER_GAP
      if (this.covers.includes(other) && hasRoom && Math.abs(nextLeft - left) < Math.abs(nextTop - top)) left = nextLeft
      else top = nextTop
    }
    return { min: [left, top], max: [left + width, top + height] }
  }

  put(corner: Corner, size: Vec2): Box<Vec2> {
    const box = this.placeFor(corner, size)
    this.boxes.push(box)
    return box
  }
}
