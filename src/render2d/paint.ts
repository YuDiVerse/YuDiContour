import { isVisibleIn, type Layout, type PlacedFrame } from '../core/board/layout'
import type { Scene, SceneObjectOf } from '../core/board/scene'
import { nameOfFrame } from '../core/code/describe'
import { apply, reverse, type Affine } from '../core/math/affine'
import { clipLine, clipPolygon, clipSegment, cornersOf, enlarged, isInPolygon } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import { length, scale, type Vec2 } from '../core/math/vec'
import { spaceLabels } from '../render3d/labels'
import type { SpacePictures } from '../render3d/layer'
import type { ScreenSpace } from '../render3d/screen'
import type { Preferences } from '../store/preferences'
import type { Colours } from './colours'
import { axisLine, gridLinesOf, labelsOf, TakenPlaces, type GridPlace, type Label } from './grid'
import { lineLayer, type Cell } from './lines'
import { isSlow, type Builder } from './large'
import { axisNamesOf, besideNames, drawLegends } from './legend'
import { ARROW_WIDTH, drawArrow, drawDots, drawObjects, drawParallelogram, LINE_WIDTH, traceArrows, traceCurve, tracePoints, tracePolygon, type Dots } from './objects'

export interface Picture {
  layout: Layout
  scenes: Readonly<Record<string, Scene>>
  /** Of the board. A frame has its own. */
  gridStep: number
  selectedId: string | null
  /** The 3D frames, and their pictures. */
  spaces: readonly ScreenSpace[]
  pictures: SpacePictures
  /** What the user prefers to see. */
  look: Pick<Preferences, 'angles' | 'showsGrid' | 'showsNumbers'>
  /** The border of a frame that the user is drawing. */
  outline: readonly Vec2[] | null
  colours: Colours
  /** Pixels of the screen for one pixel of the page. */
  pixelRatio: number
  /** Where the canvas lies in the window, for the light from below that both share. Without it the background is even. */
  within?: { left: number; top: number; width: number; height: number }
  /** Nobody can move or resize the frames, so the selected one has no handles. */
  isFixed?: boolean
  /** Draws the curves with strokes, for a picture that is no canvas. */
  hasOnlyStrokes?: boolean
  /** Builds the frames with many points one part after the other, when there is no graphics card. Without it they are ready at once. */
  slowly?: Builder
}

type Context = CanvasRenderingContext2D

const LABEL_FONT = '500 12px "Geist Variable", system-ui, "Segoe UI", Roboto, sans-serif'
const BORDER_WIDTH = 1.5
/** Of a frame on the board. It gets smaller with the frame. */
const RADIUS = 16
/** What lies behind a frame shines through this weakly. */
const COVER = 0.96
const HANDLE_SIZE = 8

/** Where the frame can be made larger or smaller: the corners and the middle of each side. */
export function handlesOf({ border: [topLeft, topRight, bottomRight, bottomLeft] }: PlacedFrame): { x: -1 | 0 | 1; y: -1 | 0 | 1; at: Vec2 }[] {
  const middle = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return [
    { x: -1, y: 1, at: topLeft }, { x: 0, y: 1, at: middle(topLeft, topRight) }, { x: 1, y: 1, at: topRight },
    { x: 1, y: 0, at: middle(topRight, bottomRight) }, { x: 1, y: -1, at: bottomRight },
    { x: 0, y: -1, at: middle(bottomRight, bottomLeft) }, { x: -1, y: -1, at: bottomLeft }, { x: -1, y: 0, at: middle(bottomLeft, topLeft) },
  ]
}

const textWidths = new Map<string, number>()
export const forgetTextWidths = () => textWidths.clear()

/** Measuring is slow, and the same numbers come again and again. */
function measureIn(ctx: Context) {
  return (text: string) => {
    let width = textWidths.get(text)
    if (width === undefined) {
      if (textWidths.size > 5000) textWidths.clear()
      width = ctx.measureText(text).width
      textWidths.set(text, width)
    }
    return width
  }
}

export function paint(ctx: Context, { layout, scenes, spaces, pictures, gridStep, selectedId, outline, colours, look, pixelRatio, within, isFixed = false, hasOnlyStrokes = false, slowly }: Picture): void {
  const { size, board, frames } = layout
  const pixel = 1 / pixelRatio
  const all: Box<Vec2> = { min: [0, 0], max: [size.width, size.height] }
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  ctx.globalAlpha = 1
  ctx.beginPath()
  ctx.rect(0, 0, size.width, size.height)
  fillBackground()
  ctx.font = LABEL_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineCap = 'butt'

  const shown = frames.filter(({ clip }) => clip !== null)
  slowly?.begin(new Set(shown.map(({ frame }) => frame.id)))
  const curves = hasOnlyStrokes ? new Map<PlacedFrame, Aside>() : drawCurvesAside(shown, scenes, size, pixelRatio)
  /** The numbers of the board itself are places and no angles. */
  const placeOf = ({ frame, toScreen, clip }: PlacedFrame): GridPlace =>
    ({ toScreen, visible: clip!, gridStep: frame.gridStep, ...(look.angles !== 'numbers' && { angles: look.angles }) })
  const labels = look.showsNumbers
    ? chooseLabels(ctx, board && { toScreen: board, visible: all, gridStep }, shown, placeOf, pictures.canvas ? spaces : [])
    : new Map<PlacedFrame | null, Label[]>()

  if (board) {
    const place = { toScreen: board, visible: all, gridStep }
    if (look.showsGrid) drawGrid(ctx, place, colours.grid, 0.9, pixel)
    drawAxes(ctx, place, colours.axis, pixel)
    drawLabels(ctx, labels.get(null) ?? [], () => colours.label, pixel)
  }

  // A frame cuts off the ones inside it, so its clipping stays until the last of them is drawn
  const open: PlacedFrame[] = []
  const closeDownTo = (parent: PlacedFrame | null) => {
    while (open.length > 0 && open[open.length - 1] !== parent) {
      ctx.restore()
      open.pop()
    }
  }
  for (const placed of shown) {
    closeDownTo(placed.parent)
    drawFrame(placed)
    open.push(placed)
  }
  closeDownTo(null)

  for (const placed of shown) if (!isWholeWindow(placed)) drawName(placed)

  const selected = shown.find(({ frame }) => frame.id === selectedId)
  if (selected && !isFixed && !isWholeWindow(selected)) drawSelection(selected)
  if (outline) {
    ctx.beginPath()
    tracePolygon(ctx, clipPolygon(outline, enlarged(all, 10)))
    ctx.strokeStyle = colours.primary
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.stroke()
    ctx.setLineDash([])
  }

  /** Fills the path. The light goes over the whole window, so a small path has the same colours as everything around it. */
  function fillBackground() {
    ctx.fillStyle = colours.background
    ctx.fill()
    if (within && colours.glow !== colours.background) fillWithGlow(ctx, within, colours)
  }

  function isWholeWindow({ parent }: PlacedFrame) {
    return board === null && parent === null
  }

  /** Above the top left corner, so that the board and the list of objects have the same names. */
  function drawName({ frame, border: [[left, top]], box, parent }: PlacedFrame) {
    if (box.max[0] - box.min[0] < 60 || (parent?.clip && (top - 18 < parent.clip.min[1] || left < parent.clip.min[0]))) return
    // The parent can be turned, and its clipping has ended
    if (parent && !isRectangle(parent.border) && ![[left + 1, top - 17], [left + 1, top - 1]].every(([x, y]) => isVisibleIn(parent, [x, y]))) return
    const width = box.max[0] - box.min[0]
    let text = nameOfFrame(frame)
    const widthOf = measureIn(ctx)
    while (text.length > 2 && widthOf(text) > width) text = `${text.slice(0, -2)}…`
    ctx.textAlign = 'left'
    ctx.fillStyle = frame.id === selectedId ? colours.text : colours.label
    ctx.fillText(text, Math.round(left / pixel) * pixel, Math.round((top - 11) / pixel) * pixel)
    ctx.textAlign = 'center'
  }

  /** The border when it has round corners. */
  function roundOf({ border, parent }: PlacedFrame) {
    if (parent || !isRectangle(border)) return null
    const [[left, top], , [right, bottom]] = clampBorder(border)
    const radius = Math.min(RADIUS, (right - left) / 8, (bottom - top) / 8)
    return radius > 1 ? { left, top, right, bottom, radius } : null
  }

  function traceBorder(placed: PlacedFrame, inset = 0) {
    ctx.beginPath()
    const round = roundOf(placed)
    if (round) {
      const { left, top, right, bottom, radius } = round
      ctx.roundRect(left + inset, top + inset, right - left - 2 * inset, bottom - top - 2 * inset, radius - inset)
    } else if (isRectangle(placed.border)) {
      const [[left, top], , [right, bottom]] = clampBorder(placed.border)
      ctx.rect(left, top, right - left, bottom - top)
    } else tracePolygon(ctx, clipPolygon(placed.border, enlarged(all, 10)))
  }

  /**
   * Clipping to round corners takes a third of the time of a picture with 20 frames. A frame with only the board behind it is
   * clipped to a rectangle, and what is too much in its corners gets the background again.
   */
  function canCover(placed: PlacedFrame) {
    return board !== null && !hasOnlyStrokes && roundOf(placed) !== null && !shown.some(other => other.parent === placed) &&
      !shown.slice(0, shown.indexOf(placed)).some(({ box: { min, max } }) =>
        min[0] < placed.box.max[0] && max[0] > placed.box.min[0] && min[1] < placed.box.max[1] && max[1] > placed.box.min[1])
  }

  function coverCorners({ left, top, right, bottom, radius }: NonNullable<ReturnType<typeof roundOf>>) {
    ctx.beginPath()
    for (const [x, y, toX, toY] of [[left, top, 1, 1], [right, top, -1, 1], [right, bottom, -1, -1], [left, bottom, 1, -1]]) {
      ctx.moveTo(x, y)
      ctx.lineTo(x + toX * radius, y)
      ctx.arcTo(x, y, x, y + toY * radius, radius)
      ctx.closePath()
    }
    fillBackground()
  }

  /** On whole pixels, and not far outside the window. */
  function clampBorder(border: PlacedFrame['border']): Vec2[] {
    const near = (value: number, most: number) => Math.round(Math.min(most + 10, Math.max(-10, value)) / pixel) * pixel
    return border.map(([x, y]) => [near(x, size.width), near(y, size.height)])
  }

  /** Leaves the clipping of the frame open. */
  function drawFrame(placed: PlacedFrame) {
    const { frame, level, toScreen, clip } = placed
    const colour = colours.levels[level % colours.levels.length]
    const isWhole = isWholeWindow(placed)
    const covered = !isWhole && canCover(placed) ? roundOf(placed) : null
    /** What the drawing is clipped to. */
    const traceArea = () => {
      if (!covered) return traceBorder(placed)
      ctx.beginPath()
      ctx.rect(covered.left, covered.top, covered.right - covered.left, covered.bottom - covered.top)
    }
    if (!isWhole) {
      traceArea()
      // The space behind a 3D picture has a depth of its own, and the grid of the board would disturb it
      ctx.globalAlpha = frame.mode === '3d' ? 1 : COVER
      ctx.fillStyle = colours.panel
      ctx.fill()
      if (level > 0) {
        ctx.globalAlpha = 0.07
        ctx.fillStyle = colour
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
    ctx.save()
    if (!isWhole) ctx.clip()
    if (frame.mode === '2d') {
      const visible = clip!
      const place = placeOf(placed)
      const scene = scenes[frame.id] ?? []
      if (reverse(toScreen)) {
        if (look.showsGrid) drawGrid(ctx, place, level === 0 ? colours.grid : colour, level === 0 ? 1 : 0.4, pixel)
        if (frame.showsBasis) drawParentGrid(ctx, placed, colours, pixel)
        drawAxes(ctx, place, colours.axis, pixel)
      } else drawFlat(ctx, toScreen, visible, colours.warning)
      drawLabels(ctx, besideNames(labels.get(placed) ?? [], axisNamesOf(scene, visible, measureIn(ctx))), colourOfAxis, pixel)
      if (frame.showsBasis) {
        ctx.globalAlpha = 0.3
        drawParallelogram(ctx, [[1, 0], [0, 1]], colours.primary, { toScreen, visible, pixel })
        ctx.globalAlpha = 1
      }
      drawObjects(ctx, scene, 'areas', { toScreen, visible, pixel })
      // In a chart the axes have other units, and the base vectors would only hide it
      if (frame.showsBasis || !scene.some(({ type }) => type === 'legend')) {
        drawArrow(ctx, toScreen.origin, apply(toScreen, [1, 0]), colours.baseI, 3, visible)
        drawArrow(ctx, toScreen.origin, apply(toScreen, [0, 1]), colours.baseJ, 3, visible)
      }
      const aside = curves.get(placed)
      if (aside) copyCurves(ctx, aside, pixelRatio)
      else if (!slowly || !isSlow(scene) || !slowly.draw(ctx, frame.id, scene, { toScreen, visible, pixel }, pixelRatio, { text: colours.text, panel: colours.panel, line: colours.primary })) {
        drawObjects(ctx, scene, 'curves', { toScreen, visible, pixel })
        drawObjects(ctx, scene, 'arrows', { toScreen, visible, pixel })
        drawObjects(ctx, scene, 'points', { toScreen, visible, pixel })
      }
      drawObjects(ctx, scene, 'rest', { toScreen, visible, pixel })
    } else {
      // The picture lies above them, so no number stands on a surface
      drawLabels(ctx, labels.get(placed) ?? [], colourOfAxis, pixel)
      copySpace(placed)
    }
    drawLegends(ctx, scenes[frame.id] ?? [], clip!, frame.mode === '2d' ? toScreen : null, colours, measureIn(ctx))
    if (!isWhole) {
      if (covered) coverCorners(covered)
      // Inside its own clipping only the inner half would be there, so the border is wider and drawn in it
      traceBorder(placed, covered ? BORDER_WIDTH / 2 : 0)
      ctx.strokeStyle = frame.id === selectedId ? colours.primary : level === 0 ? colours.border : colour
      ctx.lineWidth = covered ? BORDER_WIDTH : 2 * BORDER_WIDTH
      ctx.globalAlpha = frame.id === selectedId ? 1 : 0.5
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }

  function colourOfAxis(axis: Label['axis']) {
    return axis === null ? colours.label : [colours.baseI, colours.baseJ, colours.baseK][axis]
  }

  /** The picture of a 3D frame, or why there is none. */
  function copySpace({ frame, box, clip }: PlacedFrame) {
    const cell = pictures.cells.get(frame.id)
    const space = spaces.find(({ placed }) => placed.frame.id === frame.id)
    if (pictures.canvas && cell && space) {
      const { left, top, width, height } = visiblePart(space, pixelRatio)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(pictures.canvas, cell.x, cell.y, cell.width, cell.height, Math.round(space.corner[0] * pixelRatio) + left, Math.round(space.corner[1] * pixelRatio) + top, width, height)
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    } else if (pictures.message && clip) {
      ctx.fillStyle = colours.label
      writeLines(ctx, pictures.message, [(clip.min[0] + clip.max[0]) / 2, (clip.min[1] + clip.max[1]) / 2], 0.85 * (box.max[0] - box.min[0]))
    }
  }

  function drawSelection(placed: PlacedFrame) {
    ctx.save()
    if (placed.parent?.clip) {
      const { min, max } = enlarged(placed.parent.clip, HANDLE_SIZE / 2)
      ctx.beginPath()
      ctx.rect(min[0], min[1], max[0] - min[0], max[1] - min[1])
      ctx.clip()
    }
    traceBorder(placed)
    ctx.strokeStyle = colours.primary
    ctx.lineWidth = BORDER_WIDTH
    ctx.stroke()
    ctx.fillStyle = colours.background
    for (const { at: [x, y] } of handlesOf(placed)) {
      if (x < -HANDLE_SIZE || y < -HANDLE_SIZE || x > size.width + HANDLE_SIZE || y > size.height + HANDLE_SIZE) continue
      ctx.beginPath()
      ctx.arc(x, y, HANDLE_SIZE / 2, 0, 2 * Math.PI)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }
}

/** The same as `.glow` in `src/styles/index.css`: an ellipse of light from below the window. */
function fillWithGlow(ctx: Context, within: NonNullable<Picture['within']>, colours: Colours) {
  const [x, y] = [0.45 * within.width - within.left, 1.08 * within.height - within.top]
  const [across, up] = [0.9 * within.width, 0.7 * within.height]
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(across, up)
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  light.addColorStop(0, colours.glow)
  light.addColorStop(0.72, colours.background)
  ctx.fillStyle = light
  // The path stays where it is, and only the light is moved
  ctx.fill()
  ctx.restore()
}

/** The visible part of the picture of a 3D frame, in pixels of the screen from its corner. */
export function visiblePart({ placed: { clip }, corner, size }: ScreenSpace, pixelRatio: number): { left: number; top: number; width: number; height: number } {
  const range = (axis: 0 | 1, most: number): [number, number] => {
    const [from, to] = [clip!.min[axis], clip!.max[axis]].map(value => (value - corner[axis]) * pixelRatio)
    const low = Math.min(most - 1, Math.max(0, Math.floor(from + 1e-6)))
    return [low, Math.max(1, Math.min(most, Math.ceil(to - 1e-6)) - low)]
  }
  const [left, width] = range(0, Math.round(size.width * pixelRatio))
  const [top, height] = range(1, Math.round(size.height * pixelRatio))
  return { left, top, width, height }
}

const LINE_HEIGHT = 18

/** A text around a point, in as many lines as it needs. */
function writeLines(ctx: Context, text: string, [x, y]: Vec2, width: number) {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const longer = lines.length > 0 ? `${lines[lines.length - 1]} ${word}` : word
    if (lines.length > 0 && ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  lines.forEach((line, index) => ctx.fillText(line, x, y + (index - (lines.length - 1) / 2) * LINE_HEIGHT))
}

/** The curves of a frame, its points and its many arrows on the line layer, and where they belong on the screen. */
interface Aside { layer: HTMLCanvasElement; cell: Cell; left: number; top: number; dots: Dots[] }

/** Draws the curves, the points and the many arrows of all frames at once. A frame that is not in the result needs strokes. */
function drawCurvesAside(shown: readonly PlacedFrame[], scenes: Picture['scenes'], size: Layout['size'], pixelRatio: number): Map<PlacedFrame, Aside> {
  const result = new Map<PlacedFrame, Aside>()
  const isCurve = (object: Scene[number]): object is SceneObjectOf<'curve'> => object.type === 'curve'
  const isArrows = (object: Scene[number]): object is SceneObjectOf<'arrows'> => object.type === 'arrows'
  const isPoints = (object: Scene[number]): object is SceneObjectOf<'points'> => object.type === 'points'
  const withCurves = shown.filter(({ frame }) => frame.mode === '2d' && scenes[frame.id]?.some(object => isCurve(object) || isArrows(object) || isPoints(object)))
  const layer = withCurves.length > 0 ? lineLayer() : null
  if (!layer) return result
  layer.begin(Math.ceil(size.width * pixelRatio), Math.ceil(size.height * pixelRatio))
  for (const placed of withCurves) {
    const { min, max } = placed.clip!
    const [left, top] = [Math.floor(min[0] * pixelRatio), Math.floor(min[1] * pixelRatio)]
    const cell = layer.cell(Math.ceil(max[0] * pixelRatio) - left, Math.ceil(max[1] * pixelRatio) - top)
    if (!cell) continue
    const place = { toScreen: placed.toScreen, visible: placed.clip!, pixel: 1 / pixelRatio }
    const dots = scenes[placed.frame.id].filter(isCurve).map(curve => {
      layer.buffer.start(curve.color, pixelRatio, cell.x - left, cell.y - top)
      return traceCurve(curve, place, layer.buffer)
    })
    for (const arrows of scenes[placed.frame.id].filter(isArrows)) {
      layer.arrows.start(arrows.color, pixelRatio, cell, left, top)
      traceArrows(arrows, place, layer.arrows.add)
    }
    for (const points of scenes[placed.frame.id].filter(isPoints)) {
      layer.points.start(points.color, pixelRatio, cell, left, top)
      tracePoints(points, place, layer.points.taker(points.size, points.sign, points.colors))
    }
    result.set(placed, { layer: layer.canvas, cell, left, top, dots })
  }
  layer.draw(LINE_WIDTH * pixelRatio, ARROW_WIDTH * pixelRatio)
  return result
}

function copyCurves(ctx: Context, { layer, cell: { x, y, width, height }, left, top, dots }: Aside, pixelRatio: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(layer, x, y, width, height, left, top, width, height)
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  for (const one of dots) drawDots(ctx, one)
}

const isRectangle = ([a, b, c, d]: PlacedFrame['border']) => a[1] === b[1] && b[0] === c[0] && c[1] === d[1] && d[0] === a[0]

/** The nearest place where a line of this width covers whole pixels of the screen. */
function crisp(value: number, width: number, pixel: number): number {
  const half = Math.max(1, Math.round(width / pixel)) / 2
  return (Math.round(value / pixel - half) + half) * pixel
}

/** A horizontal or vertical line on whole pixels, and every other line as it is. */
function traceLine(ctx: Context, from: Vec2, to: Vec2, width: number, pixel: number) {
  const isVertical = Math.abs(from[0] - to[0]) < 1e-3
  const isHorizontal = Math.abs(from[1] - to[1]) < 1e-3
  const [x, y] = [crisp(from[0], width, pixel), crisp(from[1], width, pixel)]
  ctx.moveTo(isVertical ? x : from[0], isHorizontal ? y : from[1])
  ctx.lineTo(isVertical ? x : to[0], isHorizontal ? y : to[1])
}

function drawGrid(ctx: Context, place: GridPlace, colour: string, alpha: number, pixel: number, isDashed = false) {
  ctx.strokeStyle = ctx.fillStyle = colour
  ctx.lineWidth = 1
  const byStrength = new Map<number, { from: Vec2; to: Vec2 }[]>()
  const width = Math.max(1, Math.round(1 / pixel)) * pixel
  for (const line of gridLinesOf(place)) {
    const { from: [x, y], to: [endX, endY], strength } = line
    const [isVertical, isHorizontal] = [Math.abs(x - endX) < 1e-3, Math.abs(y - endY) < 1e-3]
    // A rectangle on whole pixels is the same picture as a line, and much faster
    if ((isVertical || isHorizontal) && !isDashed) {
      ctx.globalAlpha = alpha * strength
      if (isVertical) ctx.fillRect(crisp(x, 1, pixel) - width / 2, Math.min(y, endY), width, Math.abs(endY - y))
      else ctx.fillRect(Math.min(x, endX), crisp(y, 1, pixel) - width / 2, Math.abs(endX - x), width)
      continue
    }
    const others = byStrength.get(line.strength)
    if (others) others.push(line)
    else byStrength.set(line.strength, [line])
  }
  for (const [strength, lines] of byStrength) {
    ctx.globalAlpha = alpha * strength
    ctx.beginPath()
    for (const { from, to } of lines) traceLine(ctx, from, to, 1, pixel)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

function drawAxes(ctx: Context, place: GridPlace, colour: string, pixel: number) {
  ctx.strokeStyle = colour
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (const axis of [0, 1] as const) {
    const line = axisLine(place, axis)
    if (line) traceLine(ctx, ...line, 1.5, pixel)
  }
  ctx.stroke()
}

function drawLabels(ctx: Context, labels: readonly Label[], colourOf: (axis: Label['axis']) => string, pixel: number) {
  const whole = (value: number) => Math.round(value / pixel) * pixel
  for (const { text, axis, x, y } of labels) {
    ctx.fillStyle = colourOf(axis)
    ctx.fillText(text, whole(x), whole(y))
  }
}

/** Base vectors on one line, or without a length: all points of the frame are on this line. */
function drawFlat(ctx: Context, { origin, basis }: Affine<Vec2>, visible: Box<Vec2>, colour: string) {
  ctx.strokeStyle = ctx.fillStyle = colour
  const longest = length(basis[0]) >= length(basis[1]) ? basis[0] : basis[1]
  const line = clipLine(origin, longest, visible)
  if (line) {
    ctx.lineWidth = 2
    ctx.setLineDash([6, 5])
    ctx.beginPath()
    ctx.moveTo(...line[0])
    ctx.lineTo(...line[1])
    ctx.stroke()
    ctx.setLineDash([])
  }
  ctx.beginPath()
  ctx.arc(origin[0], origin[1], 4, 0, 2 * Math.PI)
  ctx.fill()
}

/** The grid and the unit square as they would be without the base vectors of the frame. */
function drawParentGrid(ctx: Context, { frame, outer, toScreen, clip }: PlacedFrame, colours: Colours, pixel: number) {
  const plain: Affine<Vec2> = { origin: toScreen.origin, basis: outer.basis.map(vector => scale(vector, frame.view.zoom)) }
  if (!reverse(plain)) return
  const place = { toScreen: plain, visible: clip!, gridStep: frame.gridStep }
  ctx.setLineDash([2, 4])
  drawGrid(ctx, place, colours.label, 0.6, pixel, true)
  ctx.setLineDash([5, 4])
  ctx.strokeStyle = colours.label
  ctx.lineWidth = 1.5
  ctx.beginPath()
  const square = ([[0, 0], [1, 0], [1, 1], [0, 1]] as Vec2[]).map(corner => apply(plain, corner))
  tracePolygon(ctx, clipPolygon(square, enlarged(clip!, 10)))
  ctx.stroke()
  ctx.setLineDash([])
}

/**
 * The labels that are drawn. The frame on top chooses first. A label is left out when it would lie on
 * another one, under a frame, or when a border would cut it.
 */
function chooseLabels(ctx: Context, board: GridPlace | null, shown: readonly PlacedFrame[], placeOf: (placed: PlacedFrame) => GridPlace, spaces: readonly ScreenSpace[]): Map<PlacedFrame | null, Label[]> {
  const widthOf = measureIn(ctx)
  const taken = new TakenPlaces()
  const chosen = new Map<PlacedFrame | null, Label[]>()

  const isCut = ({ x, y, width, height }: Label, border: readonly Vec2[]) => {
    const box: Box<Vec2> = { min: [x - width / 2 - 1, y - height / 2], max: [x + width / 2 + 1, y + height / 2] }
    return border.some((corner, index) => clipSegment(corner, border[(index + 1) % border.length], box) !== null)
  }

  for (let index = shown.length - 1; index >= -1; index--) {
    const placed = index < 0 ? null : shown[index]
    if (placed && Math.min(...sizeOf(placed.clip!)) < 40) continue
    const space = spaces.find(one => one.placed === placed)
    if (placed?.frame.mode === '3d' && !space) continue
    const place = placed ? placeOf(placed) : board
    if (!place) continue
    const above = shown.slice(index + 1).map(({ border }) => border)
    // Its own border, those around it, and those drawn on top of it
    const own = cornersOf(place.visible)
    const borders = [own, ...(placed && !isRectangle(placed.border) ? [placed.border] : []), ...above]
    const labels = space ? labelsInSpace(space, widthOf) : labelsOf(place, widthOf)
    chosen.set(placed, labels.filter(label =>
      !borders.some(border => isCut(label, border)) && !above.some(border => isInPolygon([label.x, label.y], border)) && isIn(label, place.visible) && taken.take(label)))
  }
  if (!board) chosen.set(null, [])
  return chosen
}

function labelsInSpace({ frames: [root], camera, corner: [left, top], size, placed }: ScreenSpace, widthOf: (text: string) => number): Label[] {
  const { min, max } = placed.clip!
  const visible: Box<Vec2> = { min: [min[0] - left, min[1] - top], max: [max[0] - left, max[1] - top] }
  return spaceLabels(root, camera, size, visible, widthOf).map(label => ({ ...label, x: label.x + left, y: label.y + top }))
}

const sizeOf = ({ min, max }: Box<Vec2>): Vec2 => [max[0] - min[0], max[1] - min[1]]
const isIn = ({ x, y }: Label, { min, max }: Box<Vec2>) => x > min[0] && x < max[0] && y > min[1] && y < max[1]
