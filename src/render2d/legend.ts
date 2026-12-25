import type { LegendObject, Scene } from '../core/board/scene'
import { apply, type Affine } from '../core/math/affine'
import type { Box } from '../core/math/curve'
import type { Vec2 } from '../core/math/vec'
import type { Colours } from './colours'
import type { Label } from './grid'
import { traceSign } from './objects'

/** What the colours and signs of a frame mean, in one of its upper corners. The texts can come from a stranger, and a canvas only draws them. */

const [PADDING, ROW, SIGN, GAP] = [10, 18, 18, 10]
/** The bar with the colours of a scale, and the steps that it is drawn in. */
const [BAR_WIDTH, BAR_HEIGHT, STEPS] = [132, 10, 48]
/** A legend may take these parts of the frame. In a smaller one it would hide what it explains. */
const [MOST_WIDTH, MOST_HEIGHT] = [0.6, 0.6]

const mixed = (from: string, to: string, part: number) =>
  `#${[1, 3, 5].map(at => Math.round(parseInt(from.slice(at, at + 2), 16) * (1 - part) + parseInt(to.slice(at, at + 2), 16) * part).toString(16).padStart(2, '0')).join('')}`

/** The colour of a scale at a part of its way. */
function colourOn(colors: readonly string[], part: number): string {
  if (colors.length < 2) return colors[0] ?? '#808080'
  const at = part * (colors.length - 1)
  const low = Math.min(colors.length - 2, Math.floor(at))
  return mixed(colors[low], colors[low + 1], at - low)
}

type WidthOf = (text: string) => number

function sizeOf({ title, entries, scale }: LegendObject, widthOf: WidthOf): { width: number; height: number } {
  const texts = scale?.texts.map(widthOf) ?? []
  const widest = Math.max(widthOf(title), ...entries.map(({ text }) => SIGN + widthOf(text)), ...(scale ? [BAR_WIDTH, texts.reduce((sum, one) => sum + one + 8, 0)] : []))
  return { width: Math.ceil(widest) + 2 * PADDING, height: (title ? ROW : 0) + ROW * entries.length + (scale ? BAR_HEIGHT + ROW : 0) + 2 * PADDING - 4 }
}

/** For each legend, whether it stands on the left. Once decided it stays, so that it does not jump while the view moves. */
const sides = new WeakMap<LegendObject, boolean>()
/** So many points of an object say where it is. */
const SAMPLES = 100

/** How much of the drawing lies in a rectangle, from a few points of each object. */
function coveredIn(scene: Scene, toScreen: Affine<Vec2>, [left, top]: Vec2, [right, bottom]: Vec2): number {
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

/** `toScreen` is null for a frame in space, whose view turns. */
export function drawLegends(ctx: CanvasRenderingContext2D, scene: Scene, { min, max }: Box<Vec2>, toScreen: Affine<Vec2> | null, colours: Colours, widthOf: WidthOf): void {
  // On the left the name of the upward axis comes first
  const hasUpward = scene.some(object => object.type === 'legend' && object.axes?.length === 2)
  const tops = { left: min[1] + GAP + (hasUpward ? ROW + 4 : 0), right: min[1] + GAP }
  for (const legend of scene) {
    if (legend.type !== 'legend') continue
    if (legend.axes) continue
    const { width, height } = sizeOf(legend, widthOf)
    if (width > MOST_WIDTH * (max[0] - min[0])) continue
    let isLeft = sides.get(legend)
    if (isLeft === undefined) {
      const covered = (left: number) => coveredIn(scene, toScreen!, [left, min[1]], [left + width + GAP, min[1] + GAP + height])
      // On the right, unless it would hide clearly more there
      isLeft = toScreen !== null && covered(max[0] - GAP - width) > 1.5 * covered(min[0]) + 10
      sides.set(legend, isLeft)
    }
    const side = isLeft ? 'left' : 'right'
    if (tops[side] + height - min[1] > MOST_HEIGHT * (max[1] - min[1])) continue
    drawLegend(ctx, legend, Math.round(isLeft ? min[0] + GAP : max[0] - GAP - width), Math.round(tops[side]), width, height, colours, widthOf)
    tops[side] += height + 6
  }
  writeAxes(ctx, axisNamesOf(scene, { min, max }, widthOf), colours)
}

/** The name of an axis. `x` is its left end and `y` its middle. */
export interface AxisName {
  text: string
  x: number
  y: number
  width: number
}

/** In 2D the first one is at the right end of its axis and the second one at the top. In space the axes turn, so all stand in a corner. */
export function axisNamesOf(scene: Scene, { min, max }: Box<Vec2>, widthOf: WidthOf): AxisName[] {
  if (max[0] - min[0] < 160 || max[1] - min[1] < 100) return []
  return scene.flatMap(object => {
    const axes = (object.type === 'legend' && object.axes) || []
    return axes.map((name, axis): AxisName => {
      const text = axes.length === 3 ? `${'xyz'[axis]}: ${name}` : axis === 0 ? `${name} →` : `↑ ${name}`
      const width = widthOf(text)
      if (axes.length === 3) return { text, width, x: min[0] + GAP, y: max[1] - GAP - 4 - ROW * (2 - axis) }
      return axis === 0 ? { text, width, x: max[0] - GAP - width, y: max[1] - GAP - 4 } : { text, width, x: min[0] + GAP, y: min[1] + GAP + 6 }
    })
  })
}

/** The numbers of the axes that no name covers. Half a number would look like another one. */
export const besideNames = (labels: readonly Label[], names: readonly AxisName[]): Label[] => labels.filter(label => !names.some(({ x, y, width }) =>
  label.x + label.width / 2 > x - 4 && label.x - label.width / 2 < x + width + 4 && Math.abs(label.y - y) < 9 + label.height / 2))

function writeAxes(ctx: CanvasRenderingContext2D, names: readonly AxisName[], colours: Colours) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.lineWidth = 1
  for (const { text, x, y, width } of names) {
    ctx.globalAlpha = 0.85
    ctx.fillStyle = colours.panel
    ctx.fillRect(x - 4, y - 9, width + 8, 18)
    ctx.globalAlpha = 1
    ctx.fillStyle = colours.text
    ctx.fillText(text, x, y)
  }
  ctx.restore()
}

function drawLegend(ctx: CanvasRenderingContext2D, { title, entries, scale }: LegendObject, left: number, top: number, width: number, height: number, colours: Colours, widthOf: WidthOf) {
  ctx.save()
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
