import type { Vec, Vec2 } from '../math/vec'
import { LIMITS } from './limits'

/** What formulas and plain texts of a scene have in common: where they are, and how they look. */

/** Where a text is, seen from its point. */
export const SIDES = ['center', 'above', 'below', 'left', 'right', 'above left', 'above right', 'below left', 'below right'] as const
export type Side = typeof SIDES[number]

export const CORNERS = ['top left', 'top right', 'bottom left', 'bottom right'] as const
export type Corner = typeof CORNERS[number]

export interface TextLook {
  /** Without a colour it is the colour of text, which depends on the theme. */
  color?: string
  /** The point that it belongs to. A text without one stays in a corner of the frame. */
  position?: Vec
  corner?: Corner
  /** The height of the text at 100%, in pixels. It belongs to the drawing, so it grows and shrinks with every zoom. */
  size?: number
  /** It keeps its size on the screen instead, like the numbers of the axes. */
  fixed?: true
  /** Without it, the app looks for a free side near the point. */
  side?: Side
  /** From the point to the text. It counts like the size. */
  distance?: number
  /** In degrees, against the clock. */
  turn?: number
  bold?: true
  /** A colour, or how much of the colour of the frame: from 0 to 1, and true for the usual part. */
  background?: string | number | true
  border?: string | true
  /** From 0 to 1. */
  opacity?: number
  /** In 3D: the directions to the right and up of a plane that the text lies in. Without it, it turns to the viewer. */
  plane?: Vec[]
  /** How much of it an animation has written, from 0 to 1. Only `film.ts` writes this. */
  written?: number
}

/** In pixels at 100%. */
export const USUAL_SIZE = 20
/** From a point to a text of the usual size that found its own side. */
export const FREE_DISTANCE = 6
/** How much of what is behind a text its background hides. Lines still shine through a little, so one sees that they go on. */
export const USUAL_BACKGROUND = 0.8

/** For words. The one with serifs is that of the formulas, and `mono` that of code. */
export const FONTS = ['sans', 'serif', 'mono'] as const
export type FontName = typeof FONTS[number]

/** The way from a point to the middle of a text on this side of it. `size` is the size of the box around the text, and y goes down. */
export function wayTo(side: Side, [width, height]: Vec2, distance: number): Vec2 {
  const x = side.includes('left') ? -1 : side.includes('right') ? 1 : 0
  const y = side.includes('above') ? -1 : side.includes('below') ? 1 : 0
  const part = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1
  return [x * (width / 2 + part * distance), y * (height / 2 + part * distance)]
}

/** On which side its lines begin, when it has more than one. */
export function linesOn({ corner, side }: Pick<TextLook, 'corner' | 'side'>): 'left' | 'center' | 'right' {
  if (corner) return corner.endsWith('left') ? 'left' : 'right'
  if (side === undefined || side.endsWith('right')) return 'left'
  return side.endsWith('left') ? 'right' : 'center'
}

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isPart = (value: unknown) => isAmount(value) && value >= 0 && value <= 1
const isNothingOr = (value: unknown, isOne: (one: unknown) => boolean) => value === undefined || isOne(value)

/** Whether the parts of a look are right that no other object of a scene has. */
export function isLook(value: Record<string, unknown>, isPoint: (value: unknown, sizes?: number[]) => boolean, isColour: (value: unknown) => boolean): boolean {
  const { position, corner, size, fixed, side, distance, turn, bold, background, border, opacity, plane } = value
  return (corner === undefined ? isPoint(position) : position === undefined && (CORNERS as readonly unknown[]).includes(corner)) &&
    isNothingOr(size, one => isAmount(one) && one > 0) && [fixed, bold].every(one => one === undefined || one === true) &&
    isNothingOr(side, one => (SIDES as readonly unknown[]).includes(one)) &&
    isNothingOr(distance, one => isAmount(one) && Math.abs(one) <= LIMITS.textDistance) && isNothingOr(turn, one => isAmount(one) && Math.abs(one) <= 360) &&
    (background === true || isPart(background) || isNothingOr(background, isColour)) && (border === true || isNothingOr(border, isColour)) && isNothingOr(opacity, isPart) &&
    isNothingOr(plane, one => Array.isArray(one) && one.length === 2 && isPoint(one[0], [3]) && isPoint(one[1], [3]))
}
