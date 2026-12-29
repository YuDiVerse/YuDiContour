import type { Box } from '../math/curve'
import type { Vec2 } from '../math/vec'

/**
 * A formula as outlines: numbers of our own, without anything from the program that made them. All lengths are parts of
 * the size of the text, x goes to the right and y goes down. The point (0, 0) is the left end of the base line.
 */

/** What `commands` can have, with the points that each one takes. */
export const COMMAND = { move: 0, line: 1, bend: 2, curve: 3, close: 4 } as const
const POINTS = [1, 1, 2, 3, 0]

/** One or more closed lines, which are filled where they turn. Many glyphs share one shape. */
export interface Shape {
  commands: Uint8Array
  /** Two numbers for each point. */
  points: Float32Array
}

/** A letter, a sign or a line of a formula. */
export interface Glyph {
  shape: Shape
  /** From the points of the shape to the formula: `at + scale * point`, for each axis. */
  scale: Vec2
  at: Vec2
  /** When the formula says it. */
  color?: string
  /** The innermost part that it belongs to, by its index. */
  part: number
  /** What kind of sign it is: the name of its element in MathML, such as `mi` for a letter and `mo` for a plus. */
  role?: string
  /** From 0 to 1, while an animation lets it appear. */
  opacity?: number
}

/** Letters that the font of the formulas does not have, such as Chinese ones. The canvas has them. */
export interface Letters {
  text: string
  at: Vec2
  size: number
  color?: string
  part: number
  opacity?: number
}

/** A piece of a formula that has LaTeX of its own. */
export interface FormulaPart {
  latex: string
  /** The index of the part around it, or -1. */
  parent: number
  /** Around its signs. Null when it has none. */
  box: Box<Vec2> | null
}

/** What a formula means, for a screen reader: the name of an element of MathML, and what is in it. */
export type MathNode = readonly [name: string, ...inside: (MathNode | string)[]]

export interface FormulaOutline {
  width: number
  /** Above the base line, and below it. */
  ascent: number
  descent: number
  glyphs: readonly Glyph[]
  letters: readonly Letters[]
  parts: readonly FormulaPart[]
  meaning: MathNode
}

/** Takes an outline. A canvas and a `Path2D` are ones. */
export interface OutlineSink {
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  quadraticCurveTo(ax: number, ay: number, x: number, y: number): void
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void
  closePath(): void
}

/** Writes a glyph into a path. `(x, y)` is where the formula begins, and `size` the size of its text. */
export function traceGlyph({ shape: { commands, points }, scale, at }: Glyph, x: number, y: number, size: number, path: OutlineSink): void {
  const [sx, sy] = [size * scale[0], size * scale[1]]
  const [ox, oy] = [x + size * at[0], y + size * at[1]]
  let next = 0
  const px = (index: number) => ox + sx * points[next + 2 * index]
  const py = (index: number) => oy + sy * points[next + 2 * index + 1]
  for (const command of commands) {
    if (command === COMMAND.move) path.moveTo(px(0), py(0))
    else if (command === COMMAND.line) path.lineTo(px(0), py(0))
    else if (command === COMMAND.bend) path.quadraticCurveTo(px(0), py(0), px(1), py(1))
    else if (command === COMMAND.curve) path.bezierCurveTo(px(0), py(0), px(1), py(1), px(2), py(2))
    else path.closePath()
    next += 2 * POINTS[command]
  }
}

/** The box around a glyph. The points between which a curve bends count too, so it can be a little too large. */
export function boxOfGlyph({ shape: { points }, scale, at }: Glyph): Box<Vec2> | null {
  if (points.length === 0) return null
  const [min, max]: [Vec2, Vec2] = [[Infinity, Infinity], [-Infinity, -Infinity]]
  for (let index = 0; index < points.length; index++) {
    const axis = index % 2
    const value = at[axis] + scale[axis] * points[index]
    if (value < min[axis]) min[axis] = value
    if (value > max[axis]) max[axis] = value
  }
  return { min, max }
}

/** How far the glyphs stand out of the box of their formula, to a side and up or down. A frame around a part does, and what goes over the others on its way. */
export function reachOf({ width, ascent, descent, glyphs }: FormulaOutline): Vec2 {
  const reach: Vec2 = [0, 0]
  for (const glyph of glyphs) {
    const box = boxOfGlyph(glyph)
    if (!box) continue
    reach[0] = Math.max(reach[0], -box.min[0], box.max[0] - width)
    reach[1] = Math.max(reach[1], -ascent - box.min[1], box.max[1] - descent)
  }
  return reach
}

/** The same shape after a turn around a point, in degrees. As in an SVG, the turn goes from the x axis to the y axis. */
export function turnedShape({ commands, points }: Shape, degrees: number, [x, y]: Vec2): Shape {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
  return {
    commands,
    points: points.map((value, index) => (index % 2 === 0
      ? x + c * (value - x) - s * (points[index + 1] - y)
      : y + s * (points[index - 1] - x) + c * (value - y))),
  }
}

/** Reads the path of an SVG with the commands that fonts use. Null when there is anything else in it. */
export function readShape(path: string): Shape | null {
  const commands: number[] = []
  const points: number[] = []
  let [x, y, startX, startY] = [0, 0, 0, 0]
  /** The last point that a curve bent to, for the short forms T and S. */
  let [bendX, bendY] = [0, 0]
  for (const [, letter, text] of path.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const numbers = (text.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    const take = (count: number, add: (...values: number[]) => void) => {
      if (numbers.length === 0 || numbers.length % count !== 0) return false
      for (let at = 0; at < numbers.length; at += count) add(...numbers.slice(at, at + count))
      return true
    }
    const go = (command: number, ...values: number[]) => {
      commands.push(command)
      points.push(...values)
      ;[x, y] = values.slice(-2)
    }
    const line = (toX: number, toY: number) => {
      go(COMMAND.line, toX, toY)
      ;[bendX, bendY] = [x, y]
    }
    const bend = (ax: number, ay: number, toX: number, toY: number) => {
      go(COMMAND.bend, ax, ay, toX, toY)
      ;[bendX, bendY] = [ax, ay]
    }
    const curve = (ax: number, ay: number, bx: number, by: number, toX: number, toY: number) => {
      go(COMMAND.curve, ax, ay, bx, by, toX, toY)
      ;[bendX, bendY] = [bx, by]
    }
    let isKnown = true
    switch (letter) {
      case 'M': {
        let isFirst = true
        isKnown = take(2, (toX, toY) => {
          if (!isFirst) return line(toX, toY)
          isFirst = false
          go(COMMAND.move, toX, toY)
          ;[startX, startY, bendX, bendY] = [x, y, x, y]
        })
        break
      }
      case 'L': isKnown = take(2, line); break
      case 'l': isKnown = take(2, (right, up) => line(x + right, y + up)); break
      case 'H': isKnown = take(1, toX => line(toX, y)); break
      case 'V': isKnown = take(1, toY => line(x, toY)); break
      case 'Q': isKnown = take(4, bend); break
      case 'T': isKnown = take(2, (toX, toY) => bend(2 * x - bendX, 2 * y - bendY, toX, toY)); break
      case 'C': isKnown = take(6, curve); break
      case 'S': isKnown = take(4, (bx, by, toX, toY) => curve(2 * x - bendX, 2 * y - bendY, bx, by, toX, toY)); break
      case 'Z':
        commands.push(COMMAND.close)
        ;[x, y] = [startX, startY]
        break
      default: isKnown = false
    }
    if (!isKnown) return null
  }
  return { commands: Uint8Array.from(commands), points: Float32Array.from(points) }
}

/** A polygon with straight sides. More than one: the second one is a hole when it goes the other way round. */
export function polygonShape(...rings: readonly (readonly Vec2[])[]): Shape {
  return {
    commands: Uint8Array.from(rings.flatMap(ring => [...ring.map((_, index) => (index === 0 ? COMMAND.move : COMMAND.line)), COMMAND.close])),
    points: Float32Array.from(rings.flat(2)),
  }
}

/** The part of a shape in a box. Only right for shapes with straight sides along the axes, as the pieces of long arrows and brackets. */
export const cutShape = ({ commands, points }: Shape, { min, max }: Box<Vec2>): Shape =>
  ({ commands, points: points.map((value, index) => Math.min(max[index % 2], Math.max(min[index % 2], value))) })
