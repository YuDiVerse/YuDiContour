import { apply, reverse, type Affine } from '../core/math/affine'
import { clipLine, cornersOf, enlarged } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import { logLines, logTicks } from '../core/math/logTicks'
import { angleTicks, multiplesIn, niceAngle, niceStep, stepValue, ticks, type AngleUnit, type Tick, type TickStep } from '../core/math/ticks'
import { length, type Vec2 } from '../core/math/vec'

/** Which grid lines and labels a coordinate system shows. This file only calculates, `paint.ts` draws. */

/** Where a coordinate system is seen, and the step that the user chose for it. */
export interface GridPlace {
  toScreen: Affine<Vec2>
  visible: Box<Vec2>
  gridStep: number
  /** What the axes count when these are not only numbers. */
  units?: readonly [x: Unit | undefined, y: Unit | undefined]
}

/** Angles, whose values stay radians, or the base of a logarithm, whose values are the exponents. */
export type Unit = AngleUnit | number

export interface GridLine {
  from: Vec2
  to: Vec2
  /** 0 is invisible and 1 is as strong as the main lines. */
  strength: number
}

/** Lines nearer than this are not drawn. They get stronger up to ten times this distance, so nothing jumps during a zoom. */
const NEAREST_LINES = 8

/** Numbers cannot tell two lines apart when they are nearer than this part of their distance from zero. */
const FINEST = 2 ** -46

/** The part of the coordinates that is in the box. */
function rangeIn(toScreen: Affine<Vec2>, visible: Box<Vec2>): [min: Vec2, max: Vec2] | null {
  const back = reverse(toScreen)
  if (!back) return null
  const corners = cornersOf(visible).map(corner => back.point(corner))
  const [us, vs] = [corners.map(([u]) => u), corners.map(([, v]) => v)]
  return [[Math.min(...us), Math.min(...vs)], [Math.max(...us), Math.max(...vs)]]
}

const farthest = (min: number, max: number) => Math.max(Math.abs(min), Math.abs(max))

/**
 * The lines at the multiples of the grid step times a power of ten. Every tenth line belongs to the
 * next larger step, so a zoom only makes lines weaker or stronger. The axes are not among them.
 */
export function gridLinesOf({ toScreen, visible, gridStep, units }: GridPlace): GridLine[] {
  const range = rangeIn(toScreen, visible)
  if (!range) return []
  const { basis: [i, j] } = toScreen
  const area = Math.abs(i[0] * j[1] - i[1] * j[0])
  const lines: GridLine[] = []
  for (const axis of [0, 1] as const) {
    const [min, max] = [range[0][axis], range[1][axis]]
    const along = axis === 0 ? j : i
    // The distance between two lines, which is less than the length of the base vector when they are skewed
    const pixels = area / length(along)
    const unit = units?.[axis]
    if (unit) {
      lines.push(...(typeof unit === 'number' ? logLines(min, max, pixels, unit) : angleLines(min, max, pixels, unit)).flatMap(({ value, strength }) => {
        const line = clipLine(apply(toScreen, axis === 0 ? [value, 0] : [0, value]), along, visible)
        return line ? [{ from: line[0], to: line[1], strength }] : []
      }))
      continue
    }
    const finest = Math.max(NEAREST_LINES / pixels, farthest(min, max) * FINEST)
    const size = gridStep * 10 ** Math.ceil(Math.log10(finest / gridStep) - 1e-9)
    const numbers = multiplesIn(min, max, size)
    if (!numbers) continue
    const weak = Math.min(1, Math.max(0, Math.log10((size * pixels) / NEAREST_LINES)))
    for (let index = numbers[0]; index <= numbers[1]; index++) {
      if (index === 0) continue
      const at = index * size
      const line = clipLine(apply(toScreen, axis === 0 ? [at, 0] : [0, at]), along, visible)
      const strength = index % 10 === 0 ? 1 : weak
      if (line && strength > 0.02) lines.push({ from: line[0], to: line[1], strength })
    }
  }
  return lines
}

/** Between two strong lines of an angle in pixels, and between two weak ones. */
const [STRONG_ANGLES, WEAK_ANGLES] = [90, 22]

/** Lines at the angles that people know, because tenths of them would mean nothing. */
export function angleLines(min: number, max: number, pixels: number, unit: AngleUnit): { value: number; strength: number }[] {
  const [strong, weak] = [STRONG_ANGLES, WEAK_ANGLES].map(least => niceAngle(Math.max(least / pixels, farthest(min, max) * FINEST), unit))
  return angleTicks(min, max, weak, unit).flatMap(({ value }) => {
    if (value === 0) return []
    const parts = value / strong
    return [{ value, strength: Math.abs(parts - Math.round(parts)) < 1e-6 ? 1 : 0.4 }]
  })
}

/** The visible part of the axis `v = 0` (0) or `u = 0` (1). */
export const axisLine = ({ toScreen, visible }: GridPlace, axis: 0 | 1) => clipLine(toScreen.origin, toScreen.basis[axis], visible)

export interface Label {
  text: string
  /** The middle of the text. */
  x: number
  y: number
  width: number
  height: number
  /** The axis it belongs to. The zero of all axes has none. */
  axis: 0 | 1 | 2 | null
}

export const LABEL_HEIGHT = 12
/** Between a label and its axis. The head of a base vector fits between them. */
export const GAP = 7
/** Between two labels. */
export const SPACE_X = 14
const SPACE_Y = 12
/** Between two labels along the axis, also when they are short. */
export const LEAST_DISTANCE = 44

/** Two vectors along the borders of the screen, in either order. */
const isUpright = ({ basis: [i, j] }: Affine<Vec2>) => {
  const isFlat = (a: number, b: number) => Math.abs(a) < 1e-9 * Math.abs(b)
  return (isFlat(i[1], i[0]) && isFlat(j[0], j[1])) || (isFlat(i[0], i[1]) && isFlat(j[1], j[0]))
}

/** Between which numbers an axis is near the visible part. With base vectors that are nearly on one line that is far less than the range of the coordinates. */
function numbersAlong({ origin, basis }: Affine<Vec2>, axis: 0 | 1, visible: Box<Vec2>): [min: number, max: number] | null {
  const along = basis[axis]
  const line = clipLine(origin, along, enlarged(visible, 100))
  const numberAt = ([x, y]: Vec2) => ((x - origin[0]) * along[0] + (y - origin[1]) * along[1]) / (along[0] ** 2 + along[1] ** 2)
  return line && [numberAt(line[0]), numberAt(line[1])]
}

/**
 * The numbers on both axes. When an axis is not visible, its numbers stand at the border of the
 * visible part, so that one always sees where one is.
 */
export function labelsOf({ toScreen, visible, gridStep, units }: GridPlace, widthOf: (text: string) => number): Label[] {
  const range = rangeIn(toScreen, visible)
  if (!range) return []
  const back = reverse(toScreen)!
  const result: Label[] = []
  /** There is no place for the zero of a logarithm. */
  const isLogarithmic = ([0, 1] as const).map(axis => typeof units?.[axis] === 'number')
  const axisIsVisible = ([0, 1] as const).map(axis => range[0][1 - axis] <= 0 && range[1][1 - axis] >= 0 && !isLogarithmic[1 - axis])

  for (const axis of [0, 1] as const) {
    const along = toScreen.basis[axis]
    const other = toScreen.basis[1 - axis]
    const size = length(along)
    if (!(size > 0)) continue
    const numbers = isUpright(toScreen) ? [range[0][axis], range[1][axis]] : numbersAlong(toScreen, axis, visible)
    if (!numbers) continue
    const [min, max] = numbers

    // As near as the labels allow. How wide they are depends on the step, and the ends have the longest ones
    let width = 0
    const unit = units?.[axis]
    let step: TickStep = niceStep(gridStep, gridStep)
    let angle = 0
    let apartInPowers = 1
    /** All numbers from one value to another. */
    const ticksIn = (from: number, to: number): Tick[] =>
      (typeof unit === 'number' ? logTicks(from, to, apartInPowers, unit) : unit ? angleTicks(from, to, angle, unit) : ticks(from, to, step))
    for (let round = 0; round < 4; round++) {
      const across = Math.min((width + SPACE_X) / Math.abs(along[0]), (LABEL_HEIGHT + SPACE_Y) / Math.abs(along[1]))
      const least = Math.max(across, LEAST_DISTANCE / size, farthest(min, max) * FINEST)
      if (!Number.isFinite(least)) break
      if (typeof unit === 'number') apartInPowers = least
      else if (unit) angle = niceAngle(least, unit)
      else step = niceStep(least, gridStep)
      const apart = unit ? angle : stepValue(step)
      const widest = Math.max(0, ...(typeof unit === 'number' ? ticksIn(min, max) : [min, max].flatMap(end => ticksIn(Math.floor(end / apart) * apart, Math.floor(end / apart) * apart).slice(0, 1)))
        .map(({ label }) => widthOf(label)))
      if (widest <= width) break
      width = widest
    }

    // Away from the other base vector, so below a horizontal axis and left of a vertical one
    const side: Vec2 = [-along[1] / size, along[0] / size]
    const sign = side[0] * other[0] + side[1] * other[1] > 0 ? -1 : 1
    let normal: Vec2 = [sign * side[0], sign * side[1]]

    // Where the numbers stand when the axis itself is somewhere else
    let start = toScreen.origin
    if (isUpright(toScreen)) {
      const across = Math.abs(normal[0]) > 0.5 ? 0 : 1
      const room = 2 * GAP + (across === 0 ? width : LABEL_HEIGHT)
      // The line at 1 is no axis, so with a logarithm they stand below or on the left of everything
      const isAtBorder = isLogarithmic[1 - axis]
      const at = isAtBorder ? (normal[across] > 0 ? visible.max : visible.min)[across] : start[across]
      const [low, high] = [at - visible.min[across], visible.max[across] - at]
      // An axis at the border has them on its other side. Otherwise they would lie on the axis and on its base vector
      const [here, there] = normal[across] > 0 ? [high, low] : [low, high]
      if (!isAtBorder && here >= 0 && here < room && there >= room) normal = [-normal[0], -normal[1]]
      const [least, most] = normal[across] > 0
        ? [visible.min[across], visible.max[across] - room]
        : [visible.min[across] + room, visible.max[across]]
      if (least > most) continue
      const moved: Vec2 = [...start]
      moved[across] = Math.min(most, Math.max(least, at))
      start = moved
    }

    const offset = back.direction([start[0] - toScreen.origin[0], start[1] - toScreen.origin[1]])[axis]
    for (const { value, label } of ticksIn(min, max)) {
      // Both axes meet here, and one zero is enough
      if (value === 0 && axisIsVisible[0] && axisIsVisible[1]) continue
      const textWidth = widthOf(label)
      const distance = GAP + (Math.abs(normal[0]) * textWidth + Math.abs(normal[1]) * LABEL_HEIGHT) / 2
      result.push({
        text: label, axis, width: textWidth, height: LABEL_HEIGHT,
        x: start[0] + (value - offset) * along[0] + distance * normal[0],
        y: start[1] + (value - offset) * along[1] + distance * normal[1],
      })
    }
  }

  if (axisIsVisible[0] && axisIsVisible[1]) {
    const [i, j] = toScreen.basis
    const width = widthOf('0')
    // Between the two negative directions
    const [ui, uj] = [length(i), length(j)]
    const way: Vec2 = [-i[0] / ui - j[0] / uj, -i[1] / ui - j[1] / uj]
    const size = length(way) || 1
    result.push({
      text: '0', axis: null, width, height: LABEL_HEIGHT,
      x: toScreen.origin[0] + (way[0] / size) * 15, y: toScreen.origin[1] + (way[1] / size) * 15,
    })
  }
  return result
}

/** Remembers where labels are, to find the ones that would lie on another one. */
export class TakenPlaces {
  private readonly cells = new Map<number, Label[]>()

  private cellsOf({ x, y, width, height }: Label): number[] {
    const cells: number[] = []
    for (let row = Math.floor((y - height / 2) / 32); row <= Math.floor((y + height / 2) / 32); row++) {
      for (let column = Math.floor((x - width / 2) / 64); column <= Math.floor((x + width / 2) / 64); column++) cells.push(row * 4096 + column)
    }
    return cells
  }

  /** Takes the place and gives true, or gives false when another label is there. */
  take(label: Label): boolean {
    const cells = this.cellsOf(label)
    const isTaken = cells.some(cell => this.cells.get(cell)?.some(other =>
      Math.abs(other.x - label.x) < (other.width + label.width) / 2 + 3 && Math.abs(other.y - label.y) < (other.height + label.height) / 2 + 1))
    if (isTaken) return false
    for (const cell of cells) {
      const others = this.cells.get(cell)
      if (others) others.push(label)
      else this.cells.set(cell, [label])
    }
    return true
  }
}
