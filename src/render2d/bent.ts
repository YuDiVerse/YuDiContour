import { anglesOf, bendingOf, isKnown, type ShownCoordinates } from '../core/board/coordinates'
import { gridOf } from '../core/board/bentGrid'
import type { GridObject } from '../core/board/scene'
import { apply, applyToDirection, compose, reverse } from '../core/math/affine'
import { clipSegment, cornersOf, enlarged, isInPolygon } from '../core/math/clip'
import { angleOf } from '../core/math/coordinates'
import { linesOf, type Lines } from '../core/math/lines'
import { angleTicks, multiplesIn, niceAngle, niceStep, stepValue, ticks, type AngleUnit } from '../core/math/ticks'
import { length, type Vec2 } from '../core/math/vec'
import { angleLines, GAP, LABEL_HEIGHT, LEAST_DISTANCE, SPACE_X, type GridPlace, type Label } from './grid'

/** The grid of a frame whose coordinates mean something else than its base vectors say. This file only calculates, like `grid.ts`. */

/** Lines and numbers that lie on no straight axes. */
export interface BentGrid {
  /** In the coordinates of the drawing. */
  groups: { lines: Lines; strength: number }[]
  /** Pieces of straight lines in pixels, with the colour of an axis. */
  axes: [Vec2, Vec2][]
  labels: (widthOf: (text: string) => number) => Label[]
}

/** Either straight axes with their units, or a grid that is bent. */
export type ShownGrid = { place: GridPlace; bent?: undefined } | { place: GridPlace; bent: BentGrid }

/** `grid` is the one that Python calculated for an own mapping. */
export function gridFor(place: GridPlace, coordinates: ShownCoordinates | null, grid: GridObject | undefined, angles: AngleUnit): ShownGrid {
  if (!coordinates) return { place }
  const { straight, bend } = coordinates
  if (straight && bend === undefined) {
    const [shift, [x, y]] = [straight.shift as Vec2, straight.scale]
    const unitOf = (axis: number) => (anglesOf(coordinates).includes(axis) ? angles : undefined)
    const toScreen = compose(place.toScreen, { origin: shift, basis: [[x, 0], [0, y]] })
    return { place: { ...place, toScreen, units: [unitOf(0), unitOf(1)] } }
  }
  if (coordinates.type === 'logarithmic' && bend === undefined) {
    const { base } = coordinates
    return { place: { ...place, units: [coordinates.x ? base : undefined, coordinates.y ? base : undefined] } }
  }
  if (coordinates.type === 'polar' && bend === undefined) return { place, bent: polarGrid(place, angles) }
  const { toScreen, visible } = place
  const view = { mode: '2d', seen: { toScreen, visible } } as const
  const found = isKnown(coordinates) && reverse(toScreen) ? gridOf(bendingOf(coordinates, view), coordinates, view, angles) : grid
  return { place, bent: objectGrid(place, found) }
}

/** A grid that was calculated line by line. */
function objectGrid({ toScreen }: GridPlace, grid: GridObject | undefined): BentGrid {
  if (!grid) return { groups: [], axes: [], labels: () => [] }
  return {
    groups: [{ lines: grid, strength: 0.8 }], axes: [],
    labels: widthOf => grid.labels.map(({ text, at, axis }): Label => {
      const [x, y] = apply(toScreen, at as unknown as Vec2)
      return { text, x, y, width: widthOf(text), height: LABEL_HEIGHT, axis: axis as 0 | 1 }
    }),
  }
}

// Polar

const TURN = 2 * Math.PI
/** Circles nearer than this many pixels are not drawn. */
const NEAREST_CIRCLES = 10
/** Rays begin where their neighbours are this far away, so there are few in the middle. */
const NEAREST_RAYS = 30
/** Each of these angles is a part of the one before. */
const RAYS: Record<AngleUnit, readonly number[]> = {
  pi: [Math.PI / 2, Math.PI / 6, Math.PI / 12, Math.PI / 24],
  degrees: [Math.PI / 2, Math.PI / 6, Math.PI / 12, Math.PI / 36, Math.PI / 180],
}
/** How far a circle may be from its many short lines, in pixels. */
const ROUND = 0.1

/** The part of the plane that is seen from the middle: how near, how far and in which directions. */
function seenFromMiddle({ toScreen, visible }: GridPlace) {
  const back = reverse(toScreen)
  if (!back) return null
  const corners = cornersOf(visible).map(back.point)
  const far = Math.max(...corners.map(length))
  if (isInPolygon([0, 0], corners)) return { near: 0, far, from: 0, to: TURN, isAround: true }
  const near = Math.min(...corners.map(([ax, ay], index) => {
    const [bx, by] = corners[(index + 1) % 4]
    const [dx, dy] = [bx - ax, by - ay]
    const part = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return Math.hypot(ax + part * dx, ay + part * dy)
  }))
  const middle = angleOf(corners[0][0] + corners[2][0], corners[0][1] + corners[2][1])
  const ways = corners.map(([x, y]) => {
    const way = Math.atan2(y, x) - middle
    return way - TURN * Math.round(way / TURN)
  })
  return { near, far, from: middle + Math.min(...ways), to: middle + Math.max(...ways), isAround: false }
}

const onRay = (angle: number, r: number): Vec2 => [r * Math.cos(angle), r * Math.sin(angle)]

function polarGrid(place: GridPlace, unit: AngleUnit): BentGrid {
  const { toScreen, visible, gridStep } = place
  const seen = seenFromMiddle(place)
  if (!seen) return { groups: [], axes: [], labels: () => [] }
  const { near, far, from, to, isAround } = seen
  const { basis: [i, j] } = toScreen
  // Pixels for a step of 1, in the middle between both when the base vectors are different
  const pixels = Math.sqrt(Math.abs(i[0] * j[1] - i[1] * j[0]))
  const byStrength = new Map<number, Vec2[][]>()
  const add = (strength: number, line: Vec2[]) => { byStrength.set(strength, [...byStrength.get(strength) ?? [], line]) }

  const size = gridStep * 10 ** Math.ceil(Math.log10(NEAREST_CIRCLES / pixels / gridStep) - 1e-9)
  const weak = Math.min(1, Math.max(0, Math.log10((size * pixels) / NEAREST_CIRCLES)))
  const numbers = multiplesIn(near, far, size)
  if (numbers) {
    for (let index = Math.max(1, numbers[0]); index <= numbers[1]; index++) {
      const strength = index % 10 === 0 ? 1 : weak
      if (strength <= 0.02) continue
      const r = index * size
      const count = Math.max(2, Math.ceil((to - from) / Math.sqrt((8 * ROUND) / (r * Math.max(length(i), length(j))))))
      add(strength, Array.from({ length: count + 1 }, (_, step) => onRay(from + (step / count) * (to - from), r)))
    }
  }

  const finest = RAYS[unit][RAYS[unit].length - 1]
  if (near * pixels * finest > 2 * NEAREST_RAYS) {
    for (const { value, strength } of angleLines(from, to, near * pixels, unit)) add(strength, [onRay(value, near), onRay(value, far)])
  } else {
    RAYS[unit].forEach((angle, level) => {
      // At a circle, so that they do not end at different places
      const start = level === 0 ? 0 : Math.ceil(NEAREST_RAYS / angle / pixels / size) * size
      if (start >= far) return
      const all = multiplesIn(from, isAround ? to - angle / 2 : to, angle)
      for (let index = all?.[0] ?? 0; index <= (all?.[1] ?? -1); index++) {
        const isStronger = level > 0 && Math.abs(index % Math.round(RAYS[unit][level - 1] / angle)) === 0
        // The first one is the axis
        if (!isStronger && !(level === 0 && index % 4 === 0)) add(level === 0 ? 1 : 0.6, [onRay(index * angle, Math.max(start, near)), onRay(index * angle, far)])
      }
    })
  }
  const axis = clipSegment(toScreen.origin, apply(toScreen, [far, 0]), visible)
  return {
    groups: [...byStrength].map(([strength, lines]) => ({ strength, lines: linesOf(lines, 2) })),
    axes: axis ? [axis] : [],
    labels: widthOf => [...anglesAtBorder(place, seen, unit, widthOf), ...numbersOnRay(place, seen, unit, widthOf)],
  }
}

type Seen = NonNullable<ReturnType<typeof seenFromMiddle>>

/** The angles, where their rays leave what one sees. */
function anglesAtBorder({ toScreen, visible }: GridPlace, { near, far, from, to, isAround }: Seen, unit: AngleUnit, widthOf: (text: string) => number): Label[] {
  const [x, y] = toScreen.origin
  const { min, max } = visible
  // Around the middle the nearest border has the least room
  const reach = isAround ? Math.max(30, Math.min(x - min[0], max[0] - x, y - min[1], max[1] - y)) : length(applyToDirection(toScreen, onRay((from + to) / 2, (near + far) / 2)))
  const step = niceAngle((1.2 * LEAST_DISTANCE) / reach, unit)
  return angleTicks(from, isAround ? to - step / 2 : to, step, unit).flatMap(({ value }): Label[] => {
    const text = angleTicks(value - TURN * Math.floor(value / TURN + 1e-9), value - TURN * Math.floor(value / TURN + 1e-9) + step / 4, step, unit)[0]?.label ?? '0'
    const width = widthOf(text)
    const room = { min: [min[0] + width / 2 + 6, min[1] + LABEL_HEIGHT] as Vec2, max: [max[0] - width / 2 - 6, max[1] - LABEL_HEIGHT] as Vec2 }
    const line = clipSegment(toScreen.origin, apply(toScreen, onRay(value, far)), room)
    if (!line || length([line[1][0] - x, line[1][1] - y]) < 1.5 * GAP + 20) return []
    return [{ text, x: line[1][0], y: line[1][1], width, height: LABEL_HEIGHT, axis: 1 }]
  })
}

/** The numbers of the circles, below the axis, or beside a ray in the middle when the axis cannot be seen. */
function numbersOnRay({ toScreen, visible, gridStep }: GridPlace, { far, from, to }: Seen, unit: AngleUnit, widthOf: (text: string) => number): Label[] {
  const room = enlarged(visible, -GAP)
  const along = (angle: number) => clipSegment(toScreen.origin, apply(toScreen, onRay(angle, far)), room)
  const isLong = (line: [Vec2, Vec2] | null) => line !== null && length([line[1][0] - line[0][0], line[1][1] - line[0][1]]) > 1.5 * LEAST_DISTANCE
  const middle = (from + to) / 2
  const step = niceAngle((to - from) / 4, unit)
  const angle = isLong(along(0)) ? 0 : [Math.round(middle / step) * step, middle].find(one => isLong(along(one)))
  if (angle === undefined) return []
  const line = along(angle)!
  const [dx, dy] = applyToDirection(toScreen, onRay(angle, 1))
  const pixels = Math.hypot(dx, dy)
  const [start, end] = line.map(([x, y]) => ((x - toScreen.origin[0]) * dx + (y - toScreen.origin[1]) * dy) / pixels ** 2)
  const widest = Math.max(...[start, end].map(value => widthOf(String(Number(value.toPrecision(3))))))
  const apart = niceStep(Math.max(LEAST_DISTANCE, (widest + SPACE_X) * Math.abs(dx / pixels)) / pixels, gridStep)
  // Below the ray, and left of one that goes up
  const side: Vec2 = dx > 0 || (dx === 0 && dy < 0) ? [-dy / pixels, dx / pixels] : [dy / pixels, -dx / pixels]
  const labels = ticks(Math.max(start, stepValue(apart) / 2), end, apart).map(({ value, label }): Label => {
    const width = widthOf(label)
    const distance = GAP + (Math.abs(side[0]) * width + Math.abs(side[1]) * LABEL_HEIGHT) / 2
    const [x, y] = apply(toScreen, onRay(angle, value))
    return { text: label, x: x + distance * side[0], y: y + distance * side[1], width, height: LABEL_HEIGHT, axis: 0 }
  })
  const [x, y] = toScreen.origin
  return start === 0 ? [{ text: '0', x: x - 9, y: y + 12, width: widthOf('0'), height: LABEL_HEIGHT, axis: null }, ...labels] : labels
}
