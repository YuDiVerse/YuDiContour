import type { Size } from '../../core/math/camera'

/** The surface of the start page, drawn with lines on a plain canvas, so that it is there before Three.js and Python. */

export interface Shape {
  formula: string
  height(x: number, y: number, time: number): number
}

export const SHAPES: readonly Shape[] = [
  { formula: 'z = sin(r − t) / r', height: (x, y, t) => { const r = Math.hypot(x, y); return 2.6 * Math.sin(2 * r - 2 * t) / (1 + r) } },
  { formula: 'z = sin(x + t) · cos(y)', height: (x, y, t) => 0.95 * Math.sin(1.3 * x + t) * Math.cos(1.3 * y) },
  { formula: 'z = (x² − y²) · cos t', height: (x, y, t) => 0.13 * (x * x - y * y) * Math.cos(t) },
]

/** From the middle to the border, in units. */
const REACH = 4
const LINES = 34
const POINTS = 56
/** The camera looks down by this angle. */
const TILT = 0.52
const DISTANCE = 13

interface Look {
  time: number
  turn: number
  /** From the lowest points to the highest. */
  colours: readonly string[]
}

/** Where a point is on the picture, with the middle at zero. */
export function projected(x: number, y: number, z: number, turn: number): readonly [x: number, y: number] {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const [right, away] = [x * cos - y * sin, x * sin + y * cos]
  const depth = DISTANCE + away * Math.cos(TILT) - z * Math.sin(TILT)
  return [(right * DISTANCE) / depth, -((z * Math.cos(TILT) + away * Math.sin(TILT)) * DISTANCE) / depth]
}

export function drawSurface(ctx: CanvasRenderingContext2D, { width, height }: Size, shape: Shape, { time, turn, colours }: Look): void {
  ctx.clearRect(0, 0, width, height)
  const unit = Math.min(width / (2 * REACH * 1.5), height / (2 * REACH * 1.08))
  // A gradient from the bottom to the top of the picture is cheaper than a colour for each line, and looks like light
  const gradient = ctx.createLinearGradient(0, height * 0.82, 0, height * 0.18)
  const [low, middle, high] = colours
  gradient.addColorStop(0, high)
  gradient.addColorStop(0.5, middle)
  gradient.addColorStop(1, low)
  ctx.strokeStyle = gradient
  ctx.lineWidth = 1.25
  ctx.lineJoin = 'round'
  ctx.globalAlpha = 0.85
  ctx.beginPath()
  for (let line = 0; line <= LINES; line++) {
    const a = REACH * ((2 * line) / LINES - 1)
    for (const isAlongX of [true, false]) {
      for (let point = 0; point <= POINTS; point++) {
        const b = REACH * ((2 * point) / POINTS - 1)
        const [x, y] = isAlongX ? [b, a] : [a, b]
        const [right, down] = projected(x, y, shape.height(x, y, time), turn)
        const [px, py] = [width / 2 + right * unit, height / 2 + down * unit]
        if (point === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
    }
  }
  ctx.stroke()
  ctx.globalAlpha = 1
}
