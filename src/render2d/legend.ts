import type { LegendObject, Scene } from '../core/board/scene'
import { apply, type Affine } from '../core/math/affine'
import type { Box } from '../core/math/curve'
import type { Corners } from '../core/text/place'
import type { Vec2 } from '../core/math/vec'
import type { Colours } from './colours'
import { traceSign } from './objects'

/** What the colours and signs of a frame mean, and the names of its axes. `texts.ts` finds their places. The texts can come from a stranger, and a canvas only draws them. */

const [PADDING, ROW, SIGN] = [10, 18, 18]
/** The bar with the colours of a scale, and the steps that it is drawn in. */
const [BAR_WIDTH, BAR_HEIGHT, STEPS] = [132, 10, 48]

const mixed = (from: string, to: string, part: number) =>
  `#${[1, 3, 5].map(at => Math.round(parseInt(from.slice(at, at + 2), 16) * (1 - part) + parseInt(to.slice(at, at + 2), 16) * part).toString(16).padStart(2, '0')).join('')}`

/** The colour of a scale at a part of its way. */
function colourOn(colors: readonly string[], part: number): string {
  if (colors.length < 2) return colors[0] ?? '#808080'
  const at = part * (colors.length - 1)
  const low = Math.min(colors.length - 2, Math.floor(at))
  return mixed(colors[low], colors[low + 1], at - low)
}

export type WidthOf = (text: string) => number

export function sizeOfLegend({ title, entries, scale }: LegendObject, widthOf: WidthOf): { width: number; height: number } {
  const texts = scale?.texts.map(widthOf) ?? []
  const widest = Math.max(widthOf(title), ...entries.map(({ text }) => SIGN + widthOf(text)), ...(scale ? [BAR_WIDTH, texts.reduce((sum, one) => sum + one + 8, 0)] : []))
  return { width: Math.ceil(widest) + 2 * PADDING, height: (title ? ROW : 0) + ROW * entries.length + (scale ? BAR_HEIGHT + ROW : 0) + 2 * PADDING - 4 }
}

/** So many points of an object say where it is. */
const SAMPLES = 100

/** How much of the drawing lies in a rectangle, from a few points of each object. */
export function coveredIn(scene: Scene, toScreen: Affine<Vec2>, { min: [left, top], max: [right, bottom] }: Box<Vec2>): number {
  let count = 0
  for (const object of scene) {
    if (object.type !== 'points' && object.type !== 'curve' && object.type !== 'area') continue
    const { points } = object
    const size = object.type === 'area' ? 2 : object.dimension
    const step = size * Math.max(1, Math.floor(points.length / size / SAMPLES))
    for (let at = 0; at < points.length; at += step) {
      const [x, y] = apply(toScreen, [points[at], points[at + 1]])
      if (x >= left && x <= right && y >= top && y <= bottom) count++
    }
  }
  return count
}

/** The name of an axis. `x` is its left end and `y` its middle. */
export interface AxisName {
  text: string
  x: number
  y: number
  width: number
  /** 1 for the usual one. */
  size: number
}

/** On both sides of the name of an axis. */
const SIDE = 4

/** In 2D the first one is at the right end of its axis and the second one at the top. In space the axes turn, so all stand in a corner. */
export function axisNamesOf(scene: Scene, { min, max }: Box<Vec2>, corners: Corners, usualWidthOf: WidthOf, size = 1): AxisName[] {
  const widthOf = (text: string) => size * usualWidthOf(text)
  const [side, row] = [size * SIDE, size * ROW]
  if (max[0] - min[0] < 160 * size || max[1] - min[1] < 100 * size) return []
  const shorten = (name: string, write: (name: string) => string) => {
    let short = name
    while (short.length > 2 && widthOf(write(short)) > corners.widthFor(size) - 2 * side) short = `${short.slice(0, -2)}…`
    return { text: write(short), width: widthOf(write(short)), size }
  }
  return scene.flatMap(object => {
    const axes = (object.type === 'legend' && object.axes) || []
    if (axes.length === 3) {
      const names = axes.map((name, axis) => shorten(name, one => `${'xyz'[axis]}: ${one}`))
      const box = corners.put('bottom left', [Math.max(...names.map(({ width }) => width)) + 2 * side, 3 * row], size)
      return names.map((name, axis) => ({ ...name, x: box.min[0] + side, y: box.min[1] + row * (axis + 0.5) }))
    }
    return axes.map((name, axis): AxisName => {
      const short = shorten(name, one => (axis === 0 ? `${one} →` : `↑ ${one}`))
      const box = corners.put(axis === 0 ? 'bottom right' : 'top left', [short.width + 2 * side, row], size)
      return { ...short, x: box.min[0] + side, y: box.min[1] + row / 2 }
    })
  })
}

export function writeAxes(ctx: CanvasRenderingContext2D, names: readonly AxisName[], colours: Pick<Colours, 'text' | 'panel'>) {
  for (const { text, x, y, width, size } of names) {
    ctx.save()
    ctx.textAlign = 'left'
    ctx.translate(x, y)
    ctx.scale(size, size)
    ctx.globalAlpha = 0.85
    ctx.fillStyle = colours.panel
    ctx.fillRect(-SIDE, -ROW / 2, width / size + 2 * SIDE, ROW)
    ctx.globalAlpha = 1
    ctx.fillStyle = colours.text
    ctx.fillText(text, 0, 0)
    ctx.restore()
  }
}

export function drawLegend(ctx: CanvasRenderingContext2D, { title, entries, scale }: LegendObject, { min, max }: Box<Vec2>, size: number, colours: Colours, widthOf: WidthOf) {
  const [left, top] = [0, 0]
  const [width, height] = [(max[0] - min[0]) / size, (max[1] - min[1]) / size]
  ctx.save()
  ctx.translate(Math.round(min[0]), Math.round(min[1]))
  ctx.scale(size, size)
  ctx.beginPath()
  ctx.roundRect(left, top, width, height, 8)
  ctx.globalAlpha = 0.9
  ctx.fillStyle = colours.panel
  ctx.fill()
  ctx.globalAlpha = 0.6
  ctx.strokeStyle = colours.border
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.textAlign = 'left'
  const x = left + PADDING
  let y = top + PADDING - 2 + ROW / 2
  if (title) {
    ctx.fillStyle = colours.text
    ctx.fillText(title, x, y)
    y += ROW
  }
  for (const { text, color, sign } of entries) {
    ctx.fillStyle = color
    ctx.beginPath()
    traceSign(ctx, x + 5, y, 5, sign)
    ctx.fill()
    ctx.fillStyle = colours.text
    ctx.fillText(text, x + SIGN, y)
    y += ROW
  }
  if (scale) {
    const along = width - 2 * PADDING
    for (let step = 0; step < STEPS; step++) {
      ctx.fillStyle = colourOn(scale.colors, step / (STEPS - 1))
      // A little wider, so that nothing shines through between two steps
      ctx.fillRect(x + (along * step) / STEPS, y - ROW / 2 + 2, along / STEPS + (step < STEPS - 1 ? 0.5 : 0), BAR_HEIGHT)
    }
    y += BAR_HEIGHT + 2
    ctx.fillStyle = colours.label
    scale.texts.forEach((text, index) => {
      const part = scale.texts.length > 1 ? index / (scale.texts.length - 1) : 0
      ctx.fillText(text, x + part * (along - widthOf(text)), y)
    })
  }
  ctx.restore()
}
