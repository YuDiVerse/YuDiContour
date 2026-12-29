import { cornersOfArea } from '../core/board/bounds'
import { isText, type CellsObject, type Scene, type SceneObject, type SceneObjectOf, type TextObject } from '../core/board/scene'
import { outlineOfSign, SIGN_REACH, type Sign } from '../core/board/sign'
import { apply, reverse, type Affine } from '../core/math/affine'
import { boxAround, clipPolygon, clipSegment, cornersOf, enlarged, thinned, traceLines, type PathSink } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import type { Lines } from '../core/math/lines'
import { length, subtract, type Vec, type Vec2 } from '../core/math/vec'
import { areNear } from '../core/text/place'
import { placeFor } from '../core/board/layout'

/** Draws what the code of a frame made: one renderer for each type, in one table. */

export interface Place {
  toScreen: Affine<Vec2>
  /** Where the objects lie that an animation of the space leaves where they are. */
  still?: Affine<Vec2> | null
  visible: Box<Vec2>
  /** The size of a pixel of the screen, in the pixels of the page. */
  pixel: number
}

type Context = CanvasRenderingContext2D

export const LINE_WIDTH = 2

export function tracePolygon(ctx: Context, points: readonly Vec2[]): void {
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.closePath()
}

function drawDot(ctx: Context, x: number, y: number, radius: number) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2 * Math.PI)
  ctx.fill()
}

/** An arrow whose tip is exactly at `end`. A vector without a length is a dot. */
export function drawArrow(ctx: Context, start: Vec2, end: Vec2, colour: string, width: number, visible: Box<Vec2>): void {
  ctx.strokeStyle = ctx.fillStyle = colour
  const [dx, dy] = subtract(end, start)
  const size = length([dx, dy])
  if (!Number.isFinite(size)) return
  if (size < 0.5) return drawDot(ctx, ...start, 1.25 * width)
  const [ux, uy] = [dx / size, dy / size]
  const head = Math.min(4 + 3 * width, 0.6 * size)
  // The line ends inside the head, so its end does not show beside the tip
  const line = clipSegment(start, [end[0] - 0.8 * head * ux, end[1] - 0.8 * head * uy], enlarged(visible, 4 * width))
  if (line) {
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(...line[0])
    ctx.lineTo(...line[1])
    ctx.stroke()
  }
  if (!clipSegment(end, end, enlarged(visible, head))) return
  const [baseX, baseY] = [end[0] - head * ux, end[1] - head * uy]
  const half = 0.42 * head
  ctx.beginPath()
  tracePolygon(ctx, [end, [baseX - half * uy, baseY + half * ux], [baseX + half * uy, baseY - half * ux]])
  ctx.fill()
}

/** Half the width of the head of an arrow, for its length. */
export const HEAD_WIDTH = 0.42
/** The line ends inside the head, so its end does not show beside the tip. */
export const HEAD_OVERLAP = 0.8
/** One arrow of many has a thinner line than a vector. */
export const ARROW_WIDTH = 0.75 * LINE_WIDTH

/** The visible part of an arrow. `head` is the length of its head: 0 when the tip is cut off, and `DOT` when it is too short to have a direction. */
type TakeArrow = (fromX: number, fromY: number, toX: number, toY: number, head: number) => void
export const DOT = -1

export function traceArrows({ points, dimension }: SceneObjectOf<'arrows'>, { toScreen: { origin, basis: [i, j] }, visible }: Place, take: TakeArrow): void {
  const near = enlarged(visible, 4 * LINE_WIDTH)
  const [[left, top], [right, bottom]] = [near.min, near.max]
  const x = (at: number) => origin[0] + points[at] * i[0] + points[at + 1] * j[0]
  const y = (at: number) => origin[1] + points[at] * i[1] + points[at + 1] * j[1]
  const isNear = (px: number, py: number) => px >= left && px <= right && py >= top && py <= bottom
  for (let at = 0; at < points.length; at += 2 * dimension) {
    const fromX = x(at)
    const fromY = y(at)
    const toX = x(at + dimension)
    const toY = y(at + dimension)
    const size = Math.sqrt((toX - fromX) ** 2 + (toY - fromY) ** 2)
    if (!Number.isFinite(size)) continue
    const head = Math.min(3 + 2 * LINE_WIDTH, 0.5 * size)
    const shown = head < 0.75 ? DOT : head
    if (isNear(fromX, fromY) && isNear(toX, toY)) {
      take(fromX, fromY, toX, toY, shown)
      continue
    }
    const line = clipSegment([fromX, fromY], [toX, toY], near)
    if (!line) continue
    const [start, end] = line
    take(start[0], start[1], end[0], end[1], end[0] === toX && end[1] === toY ? shown : 0)
  }
}

/** Many arrows as two paths, because a path for each one takes most of the time. */
function drawArrows(ctx: Context, object: SceneObjectOf<'arrows'>, place: Place): void {
  const heads: [tip: Vec2, along: Vec2][] = []
  ctx.strokeStyle = ctx.fillStyle = object.color
  ctx.lineWidth = ARROW_WIDTH
  ctx.beginPath()
  traceArrows(object, place, (fromX, fromY, toX, toY, head) => {
    if (head === DOT) return heads.push([[toX, toY], [0, 0]])
    const part = head / Math.hypot(toX - fromX, toY - fromY)
    const [hx, hy] = [part * (toX - fromX), part * (toY - fromY)]
    if (head > 0) heads.push([[toX, toY], [hx, hy]])
    ctx.moveTo(fromX, fromY)
    ctx.lineTo(toX - HEAD_OVERLAP * hx, toY - HEAD_OVERLAP * hy)
  })
  ctx.stroke()
  ctx.beginPath()
  for (const [[x, y], [hx, hy]] of heads) {
    if (hx === 0 && hy === 0) {
      ctx.moveTo(x + 1, y)
      ctx.arc(x, y, 1, 0, 2 * Math.PI)
      continue
    }
    tracePolygon(ctx, [[x, y], [x - hx - HEAD_WIDTH * hy, y - hy + HEAD_WIDTH * hx], [x - hx + HEAD_WIDTH * hy, y - hy - HEAD_WIDTH * hx]])
  }
  ctx.fill()
}

export function drawParallelogram(ctx: Context, corners: readonly Vec2[], colour: string, { toScreen, visible }: Place): void {
  const shown = clipPolygon(corners.map(corner => apply(toScreen, corner)), enlarged(visible, 4))
  if (shown.length < 2) return
  ctx.beginPath()
  tracePolygon(ctx, shown)
  ctx.fillStyle = ctx.strokeStyle = colour
  ctx.fill()
  ctx.lineWidth = 1
  ctx.stroke()
}

/** Adds the sign of a point to the path. */
export function traceSign(ctx: Context, x: number, y: number, radius: number, sign: Sign = 'circle'): void {
  if (sign === 'circle') {
    ctx.moveTo(x + radius, y)
    ctx.arc(x, y, radius, 0, 2 * Math.PI)
  } else for (const corners of outlineOfSign(sign)) tracePolygon(ctx, corners.map(([across, down]) => [x + radius * across, y + radius * down]))
}

/** Gives every point that can be seen, with its place on the screen. */
export function tracePoints({ points, dimension, size }: SceneObjectOf<'points'>, { toScreen: { origin, basis: [i, j] }, visible }: Place, take: (x: number, y: number, index: number) => void): void {
  const { min: [left, top], max: [right, bottom] } = enlarged(visible, (SIGN_REACH * size) / 2 + 1)
  for (let at = 0, index = 0; at < points.length; at += dimension, index++) {
    const x = origin[0] + points[at] * i[0] + points[at + 1] * j[0]
    const y = origin[1] + points[at] * i[1] + points[at + 1] * j[1]
    if (x >= left && x <= right && y >= top && y <= bottom) take(x, y, index)
  }
}

const twoDigits = (value: number) => value.toString(16).padStart(2, '0')
const colourAt = (colors: Uint8Array, index: number) => `#${Array.from(colors.subarray(4 * index, 4 * index + 4), twoDigits).join('')}`

/**
 * One after another, so that many on each other are darker when something shines through them. Without a graphics card that is also
 * eight times as fast as one path. Only a picture that is no canvas gets one path when it can, because its file is smaller.
 */
function drawPoints(ctx: Context | (Context & PixelContext), object: SceneObjectOf<'points'>, place: Place): void {
  const { colors, color, sign, size } = object
  const isOnePath = 'drawPixels' in ctx && !colors && color.length === 7
  ctx.fillStyle = color
  if (isOnePath) ctx.beginPath()
  tracePoints(object, place, (x, y, index) => {
    if (!isOnePath) ctx.beginPath()
    if (colors) ctx.fillStyle = colourAt(colors, index)
    traceSign(ctx, x, y, size / 2, sign)
    if (!isOnePath) ctx.fill()
  })
  if (isOnePath) ctx.fill()
}

const cellPictures = new WeakMap<CellsObject, HTMLCanvasElement>()

/** One pixel for each cell. It stays in the usual memory, because a graphics card that starts again has lost everything. */
function pictureOfCells(object: CellsObject): HTMLCanvasElement {
  let canvas = cellPictures.get(object)
  if (!canvas) {
    const { columns: width, rows: height, colors } = object
    canvas = Object.assign(document.createElement('canvas'), { width, height })
    canvas.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(new Uint8ClampedArray(colors), width, height), 0, 0)
    cellPictures.set(object, canvas)
  }
  return canvas
}

/** For a picture that is no canvas, such as SVG. */
export interface PixelContext { drawPixels(image: HTMLCanvasElement, matrix: readonly [number, number, number, number, number, number]): void }

function drawCells(ctx: Context | (Context & PixelContext), object: CellsObject, { toScreen, visible }: Place): void {
  const { corner, size, columns, rows } = object
  const [x, y] = apply(toScreen, [corner[0], corner[1]])
  const [across, up] = [toScreen.basis[0].map(value => (value * size[0]) / columns), toScreen.basis[1].map(value => (value * size[1]) / rows)]
  // Null when the cells are so thin that nothing of them is to be seen
  const back = reverse<Vec2>({ origin: [x, y], basis: [[across[0], across[1]], [up[0], up[1]]] })
  if (!back) return
  if ('drawPixels' in ctx) return ctx.drawPixels(pictureOfCells(object), [across[0], across[1], up[0], up[1], x, y])
  // Only the visible cells: the graphics card has too few digits for a picture that is a million pixels wide
  const { min, max } = boxAround(cornersOf(visible).map(back.point))
  const [left, low] = [Math.max(0, Math.floor(min[0])), Math.max(0, Math.floor(min[1]))]
  const [width, height] = [Math.min(columns, Math.ceil(max[0])) - left, Math.min(rows, Math.ceil(max[1])) - low]
  if (!(width > 0 && height > 0)) return
  ctx.save()
  ctx.transform(across[0], across[1], up[0], up[1], x + left * across[0] + low * up[0], y + left * across[1] + low * up[1])
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(pictureOfCells(object), left, low, width, height, 0, 0, width, height)
  ctx.restore()
}

/** What lies under what. Within one of these, the order of the code decides. */
export type Stage = 'areas' | 'curves' | 'arrows' | 'points' | 'rest'

interface Renderer<T extends SceneObject['type']> {
  stage: Stage
  draw(ctx: Context, object: SceneObjectOf<T>, place: Place): void
}

/** The parts of a curve that are only a point. */
export interface Dots { colour: string; at: Vec2[] }

/** Writes a curve into a path, and gives what a path cannot show. */
export function traceCurve(curve: SceneObjectOf<'curve'>, { toScreen, visible, pixel }: Place, path: PathSink): Dots {
  const at: Vec2[] = []
  traceLines(curve, toScreen, enlarged(visible, 2 * LINE_WIDTH), 0.5 * pixel, path, (x, y) => at.push([x, y]))
  return { colour: curve.color, at }
}

/** For the arrays of points that a picture had: the lines without what nobody sees, and for how many pixels a unit they are good. */
const thin = new WeakMap<Float64Array, { lines: Lines; scale: number } | null>()
/** Shorter curves cost less than looking for their copy. */
const LEAST_POINTS = 100

/**
 * The curve for a picture in which something moves. The same points come again in the next picture then, at another place. So those that
 * nobody sees are left out once and not in every picture. What changes in every picture has new points, and stays as it is.
 */
export function curveInMotion(curve: SceneObjectOf<'curve'>, { toScreen: { basis: [i, j] }, pixel }: Place): SceneObjectOf<'curve'> {
  const { points } = curve
  if (points.length < 2 * LEAST_POINTS) return curve
  const known = thin.get(points)
  if (known === undefined) {
    thin.set(points, null)
    return curve
  }
  // No direction has more pixels of the screen for a unit
  const scale = Math.hypot(...i, ...j) / pixel
  if (known && scale <= known.scale && known.scale <= 4 * scale) return { ...curve, ...known.lines }
  if (!(scale > 0 && scale < Infinity)) return curve
  const next = 2 ** Math.ceil(Math.log2(scale))
  const lines = thinned(curve, 0.25 / next)
  thin.set(points, { lines, scale: next })
  return { ...curve, ...lines }
}

export function drawDots(ctx: Context, { colour, at }: Dots): void {
  ctx.fillStyle = colour
  for (const [x, y] of at) drawDot(ctx, x, y, 1.5 * LINE_WIDTH)
}

/** Null: this type is drawn in another way. */
const RENDERERS: { [T in SceneObject['type']]: Renderer<T> | null } = {
  vector: {
    stage: 'rest',
    // A 3D vector is seen from above
    draw: (ctx, { start, end, color }, { toScreen, visible }) =>
      drawArrow(ctx, apply(toScreen, [start[0], start[1]]), apply(toScreen, [end[0], end[1]]), color, LINE_WIDTH, visible),
  },
  determinant: {
    stage: 'areas',
    draw(ctx, area, place) {
      if (area.dimension !== 2) return
      ctx.globalAlpha = area.opacity ?? 1
      drawParallelogram(ctx, cornersOfArea(area), area.color, place)
      ctx.globalAlpha = 1
    },
  },
  area: {
    stage: 'areas',
    draw(ctx, { points, ends, color }, { toScreen, visible }) {
      const near = enlarged(visible, 4)
      ctx.beginPath()
      let from = 0
      for (const end of ends) {
        const corners: Vec2[] = []
        for (; from < end; from++) corners.push(apply(toScreen, [points[2 * from], points[2 * from + 1]]))
        const shown = clipPolygon(corners, near)
        if (shown.length > 2) tracePolygon(ctx, shown)
      }
      ctx.fillStyle = color
      ctx.fill()
    },
  },
  arrows: { stage: 'arrows', draw: drawArrows },
  curve: {
    stage: 'curves',
    draw(ctx, curve, place) {
      ctx.strokeStyle = curve.color
      ctx.lineWidth = LINE_WIDTH
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const dots = traceCurve(curve, place, ctx)
      ctx.stroke()
      drawDots(ctx, dots)
    },
  },
  points: { stage: 'points', draw: drawPoints },
  cells: { stage: 'areas', draw: drawCells },
  // They need the colours of the theme and a place where nothing else is, see `texts.ts`
  legend: null,
  formula: null,
  text: null,
  // Python refuses surfaces in a 2D frame
  mesh: null,
  // `grid.ts` draws it, below everything else
  grid: null,
}

const rendererOf = <T extends SceneObject['type']>({ type }: { type: T }) => RENDERERS[type] as Renderer<T> | null

/** What an area covers, as polygons on the screen. */
function polygonsOf(object: SceneObject, toScreen: Affine<Vec2>): Vec2[][] {
  const spanned = ([x, y]: Vec, [a, b]: Vec, [c, d]: Vec) => [[x, y], [x + a, y + b], [x + a + c, y + b + d], [x + c, y + d]].map(([u, v]) => apply(toScreen, [u, v]))
  if (object.type === 'determinant') return object.dimension === 2 ? [cornersOfArea(object).map(corner => apply(toScreen, corner))] : []
  if (object.type === 'cells') return [spanned([object.corner[0], object.corner[1]], [object.size[0], 0], [0, object.size[1]])]
  if (object.type !== 'area') return []
  const { points, ends } = object
  return Array.from(ends, (end, index) => {
    const from = index === 0 ? 0 : ends[index - 1]
    return Array.from({ length: end - from }, (_, at) => apply(toScreen, [points[2 * (from + at)], points[2 * (from + at) + 1]]))
  })
}

/** The texts that an area of the code after them covers, also when it covers only a part. `boxOf` gives the place of a text on the screen. */
export function textsBehind(scene: Scene, place: Pick<Place, 'toScreen' | 'still'>, boxOf: (text: TextObject) => Box<Vec2> | undefined): ReadonlySet<TextObject> {
  const behind = new Set<TextObject>()
  const after: { polygon: Vec2[]; around: Box<Vec2> }[] = []
  const first = scene.findIndex(isText)
  for (let index = scene.length - 1; first >= 0 && index >= first; index--) {
    const object = scene[index]
    if (isText(object)) {
      const box = boxOf(object)
      if (box && after.some(({ polygon, around }) => areNear(around, box) && clipPolygon(polygon, box).length > 2)) behind.add(object)
    } else if (rendererOf(object)?.stage === 'areas') {
      for (const polygon of polygonsOf(object, placeFor(place, object))) if (polygon.length > 2) after.push({ polygon, around: boxAround(polygon) })
    }
  }
  return behind
}

interface Texts { behind: ReadonlySet<TextObject>; write: (text: TextObject) => void }

/** The place of one object of a frame. */
export const placeOf = (place: Place, object: SceneObject): Place => (place.still ? { ...place, toScreen: placeFor(place, object) } : place)

/** A text lies on everything, except on the areas that `textsBehind` found. */
export function drawObjects(ctx: Context, scene: Scene, stage: Stage, place: Place, texts?: Texts): void {
  for (const object of scene) {
    if (isText(object)) {
      if (texts && stage === (texts.behind.has(object) ? 'areas' : 'rest')) texts.write(object)
      continue
    }
    const renderer = rendererOf(object)
    if (renderer?.stage === stage) renderer.draw(ctx, object, placeOf(place, object))
  }
}
