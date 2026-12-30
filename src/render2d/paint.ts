import { isVisibleIn, type Layout, type PlacedFrame } from '../core/board/layout'
import type { ShownCoordinates } from '../core/board/coordinates'
import type { Scene, SceneObjectOf, TextObject } from '../core/board/scene'
import type { Frame } from '../core/board/schema'
import { nameOfFrame } from '../core/code/describe'
import { apply, reverse, type Affine } from '../core/math/affine'
import { boxAround, clipLine, clipPolygon, clipSegment, cornersOf, enlarged, isInPolygon, traceLines, type PathSink } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import type { Lines } from '../core/math/lines'
import { length, scale, type Vec2 } from '../core/math/vec'
import type { SpacePictures } from '../render3d/layer'
import type { ScreenSpace } from '../render3d/screen'
import { angleUnit, type Preferences } from '../store/preferences'
import { areNear } from '../core/text/place'
import type { BentGrid, ShownGrid } from './bent'
import { bentGrids as loadedBentGrids } from './bentLoader'
import type { Colours } from './colours'
import { axisLine, gridLinesOf, labelsOf, TakenPlaces, type GridLine, type GridPlace, type Label } from './grid'
import { lineLayer, type Cell, type LineLayer } from './lines'
import { isSame, isSlow, type Builder } from './large'
import { drawLegend, writeAxes } from './legend'
import { ARROW_WIDTH, curveInMotion, drawArrow, drawDots, drawObjects, drawParallelogram, LINE_WIDTH, placeOf, textsBehind, traceArrows, traceCurve, tracePoints, tracePolygon, type Dots } from './objects'
import type { Stamps } from './stamps'
import { drawText, NOTHING, type FrameTexts } from './texts'

export interface Picture {
  layout: Layout
  scenes: Readonly<Record<string, Scene>>
  /** What the numbers of a frame mean in its scene. Null is for straight axes. */
  coordinatesOf: (frame: Frame) => ShownCoordinates | null
  /** Of the board. A frame has its own. */
  gridStep: number
  selectedId: string | null
  /** The 3D frames, and their pictures. */
  spaces: readonly ScreenSpace[]
  pictures: SpacePictures
  /** Where the texts, the legends and the names of the axes are. */
  texts: ReadonlyMap<PlacedFrame, FrameTexts>
  /** What the user prefers to see. */
  look: Pick<Preferences, 'angles' | 'showsGrid' | 'showsNumbers' | 'growsLabels'>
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
  /** Keeps painted formulas for the next picture. */
  stamps?: Stamps
  /** Nothing moves, so every formula has to be sharp. */
  isStill?: boolean
  /** The points of the object in hand that one can take hold of, in the plane of their frame. */
  handles?: { placed: PlacedFrame; at: readonly Vec2[]; isHeld: boolean } | null
}

type Context = CanvasRenderingContext2D

/** Something with a text that is on the board now. `frame` is null for the numbers of the board. */
export interface DrawnText { kind: 'number' | 'name' | 'axis' | 'legend' | 'text'; text: string; frame: string | null; box: Box<Vec2> }

const LABEL_FONT = '500 12px "Geist Variable", system-ui, "Segoe UI", Roboto, sans-serif'
const BORDER_WIDTH = 1.5
/** Of a frame on the board. It gets smaller with the frame. */
const RADIUS = 16
/** What lies behind a frame shines through this weakly. */
const COVER = 0.96
const HANDLE_SIZE = 8
/** The radius of the ring around a point of an object. */
const HANDLE_RING = 8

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
export function measureIn(ctx: Context) {
  return (text: string) => {
    let width = textWidths.get(text)
    if (width === undefined) {
      if (textWidths.size > 5000) textWidths.clear()
      ctx.font = LABEL_FONT
      width = ctx.measureText(text).width
      textWidths.set(text, width)
    }
    return width
  }
}

/** Gives everything with a text that it drew. */
export function paint(ctx: Context, { layout, scenes, coordinatesOf, spaces, pictures, texts, gridStep, selectedId, outline, colours, look, pixelRatio, within, isFixed = false, hasOnlyStrokes = false, slowly, stamps, isStill = true, handles }: Picture): DrawnText[] {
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
  const drawn: DrawnText[] = []
  const textsIn = (placed: PlacedFrame) => texts.get(placed) ?? NOTHING
  stamps?.begin(isStill)
  slowly?.begin(new Set(shown.map(({ frame }) => frame.id)))
  /** Those of the board itself always have their usual size, because they say where one is. */
  const sizeOfLabels = (placed: PlacedFrame) => (look.growsLabels ? placed.paper : 1)
  const drawnGrid = ({ frame }: PlacedFrame) => (scenes[frame.id] ?? []).find(object => object.type === 'grid')
  const grids = new Map<PlacedFrame, ShownGrid>()
  /** The numbers of the board itself are places and no angles. */
  const gridOfFrame = (placed: PlacedFrame): ShownGrid => {
    let shown = grids.get(placed)
    if (!shown) {
      const { frame, toScreen, clip } = placed
      const place = { toScreen, visible: clip!, gridStep: frame.gridStep }
      const coordinates = frame.mode === '2d' ? coordinatesOf(frame) : null
      shown = coordinates ? loadedBentGrids()?.gridFor(place, coordinates, drawnGrid(placed), angleUnit(look)) ?? { place, bent: { groups: [], axes: [], labels: () => [] } }
        : { place: { ...place, ...(look.angles !== 'numbers' && { units: [look.angles, undefined] }) } }
      grids.set(placed, shown)
    }
    return shown
  }
  /** They come together with the pictures of space. */
  const numbersInSpace = (space: ScreenSpace, size: number) => {
    const { numbers } = pictures
    if (!numbers) return []
    return numbers.labelsInSpace(space, numbers.spaceGridOf(coordinatesOf(space.placed.frame), drawnGrid(space.placed), angleUnit(look)), angleUnit(look), size, measureIn(ctx))
  }
  // A space that has moved away has a colour of its own. The usual grid stays where it was, so that one sees both
  const colourOfGrid = (placed: PlacedFrame) => {
    const away = movedAway(placed)
    if (away > 0) return { colour: colours.levels[MOVED_LEVEL], alpha: 0.55 * away }
    return placed.level === 0 ? { colour: colours.grid, alpha: 1 } : { colour: colours.levels[placed.level % colours.levels.length], alpha: 0.4 }
  }
  const { curves, bentGrids } = hasOnlyStrokes ? { curves: new Map<PlacedFrame, Aside>(), bentGrids: new Map<PlacedFrame, Aside>() }
    : drawAside(isStill, shown, scenes, size, pixelRatio, placed => {
      if (!look.showsGrid || placed.frame.mode !== '2d') return null
      const { place, bent } = gridOfFrame(placed)
      if (bent) return { ...bent, ...colourOfGrid(placed), toScreen: placed.toScreen, madeFrom: bent.groups.flatMap(({ lines, strength }) => [lines, strength]) }
      return movedAway(placed) > 0 ? { groups: slantedGroups(place), ...colourOfGrid(placed), toScreen: ON_SCREEN, madeFrom: [placed.frame.gridStep, look.angles] } : null
    })
  const labels = look.showsNumbers
    ? chooseLabels(ctx, board && { toScreen: board, visible: all, gridStep }, shown, sizeOfLabels, gridOfFrame, pictures.canvas ? spaces : [], one => numbersInSpace(one, sizeOfLabels(one.placed)), placed => [...takenIn(placed), ...shown.filter(({ parent }) => parent === placed).map(nameBoxOf)])
    : new Map<PlacedFrame | null, Label[]>()

  if (board) {
    const place = { toScreen: board, visible: all, gridStep }
    if (look.showsGrid) drawGrid(ctx, place, colours.grid, 0.9, pixel)
    drawAxes(ctx, axesIn(place), colours.axis, pixel)
    drawNumbers(null, () => colours.label, colours.background)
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
  if (handles) drawHandles(handles)
  if (outline) {
    ctx.beginPath()
    tracePolygon(ctx, clipPolygon(outline, enlarged(all, 10)))
    ctx.strokeStyle = colours.primary
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.stroke()
    ctx.setLineDash([])
  }

  /** Rings, so that the point itself stays visible. */
  function drawHandles({ placed, at, isHeld }: NonNullable<Picture['handles']>) {
    ctx.lineWidth = 1.5
    for (const [x, y] of at) {
      if (!isVisibleIn(placed, [x, y])) continue
      for (const [radius, colour] of [[HANDLE_RING + 1.5, colours.panel], [HANDLE_RING, colours.primary]] as const) {
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, 2 * Math.PI)
        ctx.strokeStyle = colour
        ctx.globalAlpha = isHeld ? 0.6 : 1
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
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

  function drawNumbers(placed: PlacedFrame | null, colourOf: (axis: Label['axis']) => string, edge: string) {
    const all = labels.get(placed) ?? []
    drawLabels(ctx, all, placed ? sizeOfLabels(placed) : 1, colourOf, edge, pixel)
    drawn.push(...all.map(({ text, x, y, width, height }): DrawnText =>
      ({ kind: 'number', text, frame: placed?.frame.id ?? null, box: { min: [x - width / 2, y - height / 2], max: [x + width / 2, y + height / 2] } })))
  }

  /** What the numbers of a frame keep away from: its texts, and its base vectors with their heads. */
  function takenIn(placed: PlacedFrame | null): Box<Vec2>[] {
    if (!placed) return []
    const { taken } = textsIn(placed)
    const { frame, toScreen } = placed
    if (frame.mode !== '2d' || !hasBase(placed)) return [...taken]
    return [...taken, ...([[1, 0], [0, 1]] as Vec2[]).flatMap(unit => boxesAlong(toScreen.origin, apply(toScreen, unit)))]
  }

  /** In a chart, or on axes that are not those of the base vectors, the vectors would only hide it. */
  function hasBase({ frame }: PlacedFrame) {
    const coordinates = coordinatesOf(frame)
    return frame.showsBasis || ((!coordinates || (coordinates.type === 'polar' && !coordinates.straight)) && !(scenes[frame.id] ?? []).some(({ type }) => type === 'legend'))
  }

  /** The name of a frame, and what it covers of what lies around the frame. */
  function nameOf({ frame, border: [[left, top]], box }: PlacedFrame): { text: string; at: Vec2; box: Box<Vec2> } | null {
    const width = box.max[0] - box.min[0]
    if (width < 60) return null
    let text = nameOfFrame(frame)
    const widthOf = measureIn(ctx)
    while (text.length > 2 && widthOf(text) > width) text = `${text.slice(0, -2)}…`
    const at: Vec2 = [Math.round(left / pixel) * pixel, Math.round((top - 11) / pixel) * pixel]
    return { text, at, box: { min: [at[0], at[1] - 7], max: [at[0] + widthOf(text), at[1] + 7] } }
  }
  function nameBoxOf(placed: PlacedFrame): Box<Vec2> {
    return nameOf(placed)?.box ?? { min: [0, 0], max: [0, 0] }
  }

  /** Above the top left corner, so that the board and the list of objects have the same names. */
  function drawName(placed: PlacedFrame) {
    const { frame, border: [[left, top]], parent } = placed
    const name = nameOf(placed)
    if (!name || (parent?.clip && (top - 18 < parent.clip.min[1] || left < parent.clip.min[0]))) return
    // The parent can be turned, and its clipping has ended
    if (parent && !isRectangle(parent.border) && ![[left + 1, top - 17], [left + 1, top - 1]].every(([x, y]) => isVisibleIn(parent, [x, y]))) return
    ctx.font = LABEL_FONT
    ctx.textAlign = 'left'
    ctx.fillStyle = frame.id === selectedId ? colours.text : colours.label
    ctx.fillText(name.text, ...name.at)
    ctx.textAlign = 'center'
    drawn.push({ kind: 'name', text: name.text, frame: frame.id, box: name.box })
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
    const { frame, level, toScreen, still, clip } = placed
    const colour = colours.levels[level % colours.levels.length]
    const isWhole = isWholeWindow(placed)
    /** What lies behind everything in it. */
    const ground = isWhole ? colours.background : colours.panel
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
      const { place, bent } = gridOfFrame(placed)
      const scene = scenes[frame.id] ?? []
      const lies = { toScreen, still, visible, pixel }
      if (still && look.showsGrid && movedAway(placed) > 0) {
        drawGrid(ctx, { toScreen: still, visible, gridStep: frame.gridStep }, colours.grid, 1, pixel)
      }
      if (reverse(toScreen)) {
        const { colour, alpha } = colourOfGrid(placed)
        const aside = bentGrids.get(placed)
        if (aside) copyAside(ctx, aside, pixelRatio)
        if (look.showsGrid && !bent) drawGrid(ctx, place, colour, alpha, pixel, aside && 'straight')
        else if (look.showsGrid && bent && !aside) drawBentGrid(ctx, bent, placed, colour, alpha, pixel)
        if (frame.showsBasis) drawParentGrid(ctx, placed, colours, pixel)
        drawAxes(ctx, bent ? bent.axes : axesIn(place), colours.axis, pixel)
      } else drawFlat(ctx, toScreen, visible, colours.warning)
      drawNumbers(placed, colourOfAxis, ground)
      if (frame.showsBasis) {
        ctx.globalAlpha = 0.3
        drawParallelogram(ctx, [[0, 0], [1, 0], [1, 1], [0, 1]], colours.primary, { toScreen, visible, pixel })
        ctx.globalAlpha = 1
      }
      const texts = writerFor(placed, scene, ground)
      drawObjects(ctx, scene, 'areas', lies, texts)
      if (hasBase(placed)) {
        drawArrow(ctx, toScreen.origin, apply(toScreen, [1, 0]), colours.baseI, 3, visible)
        drawArrow(ctx, toScreen.origin, apply(toScreen, [0, 1]), colours.baseJ, 3, visible)
      }
      const aside = curves.get(placed)
      if (aside) copyAside(ctx, aside, pixelRatio)
      else if (!slowly || !isSlow(scene) || !slowly.draw(ctx, frame.id, scene, lies, pixelRatio, { text: colours.text, panel: colours.panel, line: colours.primary })) {
        drawObjects(ctx, scene, 'curves', lies)
        drawObjects(ctx, scene, 'arrows', lies)
        drawObjects(ctx, scene, 'points', lies)
      }
      drawObjects(ctx, scene, 'rest', lies, texts)
    } else {
      // The picture lies above them, so no number stands on a surface
      drawNumbers(placed, colourOfAxis, ground)
      copySpace(placed)
      // The others are in the picture
      for (const text of textsIn(placed).texts) if (!text.inSpace) drawText(ctx, text, text.middle, { ...colours, panel: ground }, pixel, stamps)
    }
    const { legends, names } = textsIn(placed)
    ctx.font = LABEL_FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const { legend, box, size } of legends) drawLegend(ctx, legend, box, size, colours, measureIn(ctx))
    writeAxes(ctx, names, { text: colours.text, panel: ground })
    drawn.push(
      ...textsIn(placed).texts.map(({ object, box }): DrawnText => ({ kind: 'text', text: object.type === 'formula' ? object.formula : object.text, frame: frame.id, box })),
      ...legends.map(({ legend, box }): DrawnText => ({ kind: 'legend', text: legend.title, frame: frame.id, box })),
      ...names.map(({ text, x, y, width, size }): DrawnText => ({ kind: 'axis', text, frame: frame.id, box: { min: [x, y - 6 * size], max: [x + width, y + 6 * size] } })),
    )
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

  function writerFor(placed: PlacedFrame, scene: Scene, ground: string) {
    const byObject = new Map(textsIn(placed).texts.map(text => [text.object, text]))
    return {
      behind: textsBehind(scene, placed, object => byObject.get(object)?.box),
      write: (object: TextObject) => {
        const text = byObject.get(object)
        if (text) drawText(ctx, text, text.middle, { ...colours, panel: ground }, pixel, stamps)
      },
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
  return drawn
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

/** The curves of a frame, its points and its many arrows, or its bent grid, on the line layer, and where they belong on the screen. */
interface Aside { layer: HTMLCanvasElement; cell: Cell; left: number; top: number; dots: Dots[] }

/**
 * What the layer has now, and everything that it was made from. While an object is dragged or the pointer goes over the board, the
 * next picture has the same curves at the same places, and bringing them to the graphics card again takes most of its time.
 */
let onLayer: { layer: LineLayer; madeFrom: readonly unknown[]; curves: (Aside | null)[]; bentGrids: (Aside | null)[]; /** Whether its curves have all points that one can see. */ isExact: boolean } | null = null

/** The sides are numbers, and an object that changes is a new one. */
const numbersOf = ({ toScreen: { origin, basis }, still, clip }: PlacedFrame) => [...origin, ...basis.flat(), ...(still?.basis.flat() ?? []), ...clip!.min, ...clip!.max]

/** The lines of a grid for the line layer. `madeFrom` says what they depend on besides the place of the frame. */
interface GridAside extends Pick<BentGrid, 'groups'> { colour: string; alpha: number; toScreen: Affine<Vec2>; madeFrom: readonly unknown[] }

/** Draws the curves, the points, the many arrows and the bent and slanted grids of all frames at once. A frame that is not in a result needs strokes. */
function drawAside(isStill: boolean, shown: readonly PlacedFrame[], scenes: Picture['scenes'], size: Layout['size'], pixelRatio: number, gridOf: (placed: PlacedFrame) => GridAside | null) {
  const isCurve = (object: Scene[number]): object is SceneObjectOf<'curve'> => object.type === 'curve'
  const isArrows = (object: Scene[number]): object is SceneObjectOf<'arrows'> => object.type === 'arrows'
  const isPoints = (object: Scene[number]): object is SceneObjectOf<'points'> => object.type === 'points'
  const withCurves = shown.filter(({ frame }) => frame.mode === '2d' && scenes[frame.id]?.some(object => isCurve(object) || isArrows(object) || isPoints(object)))
  const withGrids = shown.flatMap(placed => {
    const grid = gridOf(placed)
    return grid && grid.groups.length > 0 ? [{ placed, grid }] : []
  })
  const layer = withCurves.length + withGrids.length > 0 ? lineLayer() : null
  const found = (curves: (Aside | null)[], bentGrids: (Aside | null)[]) => {
    const byFrame = (all: readonly PlacedFrame[], asides: (Aside | null)[]) => new Map(all.flatMap((placed, index) => (asides[index] ? [[placed, asides[index]] as const] : [])))
    return { curves: byFrame(withCurves, curves), bentGrids: byFrame(withGrids.map(({ placed }) => placed), bentGrids) }
  }
  if (!layer) return found([], [])
  const madeFrom: unknown[] = [
    size.width, size.height, pixelRatio,
    ...withCurves.flatMap(placed => ['curves', ...numbersOf(placed), ...scenes[placed.frame.id].filter(object => isCurve(object) || isArrows(object) || isPoints(object))]),
    ...withGrids.flatMap(({ placed, grid: { colour, alpha, madeFrom } }) => ['grid', ...numbersOf(placed), colour, alpha, ...madeFrom]),
  ]
  if (onLayer?.layer === layer && (onLayer.isExact || !isStill) && isSame(onLayer.madeFrom, madeFrom)) return found(onLayer.curves, onLayer.bentGrids)
  onLayer = null
  layer.begin(Math.ceil(size.width * pixelRatio), Math.ceil(size.height * pixelRatio))
  const cellFor = ({ clip }: PlacedFrame) => {
    const { min, max } = clip!
    const [left, top] = [Math.floor(min[0] * pixelRatio), Math.floor(min[1] * pixelRatio)]
    return { left, top, cell: layer.cell(Math.ceil(max[0] * pixelRatio) - left, Math.ceil(max[1] * pixelRatio) - top) }
  }
  const curves = withCurves.map((placed): Aside | null => {
    const { left, top, cell } = cellFor(placed)
    if (!cell) return null
    const place = { toScreen: placed.toScreen, still: placed.still, visible: placed.clip!, pixel: 1 / pixelRatio }
    const dots = scenes[placed.frame.id].filter(isCurve).map(curve => {
      layer.buffer.start(curve.color, pixelRatio, cell.x - left, cell.y - top)
      const its = placeOf(place, curve)
      return traceCurve(isStill ? curve : curveInMotion(curve, its), its, layer.buffer)
    })
    for (const arrows of scenes[placed.frame.id].filter(isArrows)) {
      layer.arrows.start(arrows.color, pixelRatio, cell, left, top)
      traceArrows(arrows, placeOf(place, arrows), layer.arrows.add)
    }
    for (const points of scenes[placed.frame.id].filter(isPoints)) {
      layer.points.start(points.color, pixelRatio, cell, left, top)
      tracePoints(points, placeOf(place, points), layer.points.taker(points.size, points.sign, points.colors))
    }
    return { layer: layer.canvas, cell, left, top, dots }
  })
  // After the curves, which need a place more
  const bentGrids = withGrids.map(({ placed, grid: { groups, colour, alpha, toScreen } }): Aside | null => {
    const { left, top, cell } = cellFor(placed)
    if (!cell) return null
    for (const { lines, strength } of groups) {
      layer.grids.start(colour, pixelRatio, cell.x - left, cell.y - top, alpha * strength)
      traceBentGrid(lines, { toScreen, clip: placed.clip }, 1 / pixelRatio, layer.grids)
    }
    return { layer: layer.canvas, cell, left, top, dots: [] }
  })
  layer.draw(LINE_WIDTH * pixelRatio, ARROW_WIDTH * pixelRatio, pixelRatio)
  onLayer = { layer, madeFrom, curves, bentGrids, isExact: isStill }
  return found(curves, bentGrids)
}

function copyAside(ctx: Context, { layer, cell: { x, y, width, height }, left, top, dots }: Aside, pixelRatio: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(layer, x, y, width, height, left, top, width, height)
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  for (const one of dots) drawDots(ctx, one)
}

/** Boxes around an arrow: thin ones along its line, and a wider one around its head. */
function boxesAlong(from: Vec2, to: Vec2): Box<Vec2>[] {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  if (!(long > 1 && long < 1e5)) return []
  const count = Math.min(40, Math.ceil(long / 12))
  const at = (part: number): Vec2 => [from[0] + part * (to[0] - from[0]), from[1] + part * (to[1] - from[1])]
  return Array.from({ length: count }, (_, index) => {
    const wide = index === count - 1 ? 5 : 1.5
    return enlarged(boxAround([at(index / count), at((index + 1) / count)]), wide)
  })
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

/** The colour of a moved space, which is that of a frame so deep inside of others that hardly anybody has one. */
const MOVED_LEVEL = 5
/** From 0, where the space was, to 1. In between the colour comes, so that it does not jump. */
function movedAway({ still, toScreen }: PlacedFrame): number {
  if (!still) return 0
  const [before, now] = [still.basis.flat(), toScreen.basis.flat()]
  return isSame(before, now) ? 0 : Math.min(1, 5 * Math.max(...before.map((value, index) => Math.abs(value - now[index]))) / Math.max(...before.map(Math.abs)))
}

const [isVertical, isHorizontal] = [0, 1].map(axis => ({ from, to }: Pick<GridLine, 'from' | 'to'>) => Math.abs(from[axis] - to[axis]) < 1e-3)

const ON_SCREEN: Affine<Vec2> = { origin: [0, 0], basis: [[1, 0], [0, 1]] }

/** The lines that are neither horizontal nor vertical, on the screen. As strokes over a whole frame they take a fifth of the time of a picture. */
function slantedGroups(place: GridPlace): BentGrid['groups'] {
  const slanted = gridLinesOf(place).filter(line => !isVertical(line) && !isHorizontal(line))
  return [...new Set(slanted.map(({ strength }) => strength))].map(strength => {
    const same = slanted.filter(line => line.strength === strength)
    // `linesOf` would be one more file that the board waits for at its start
    return { strength, lines: { dimension: 2, points: Float64Array.from(same.flatMap(({ from, to }) => [...from, ...to])), ends: Uint32Array.from(same, (_, index) => 2 * index + 2) } }
  })
}

/** `only` leaves out the others, which are on the line layer. */
function drawGrid(ctx: Context, place: GridPlace, colour: string, alpha: number, pixel: number, only?: 'straight' | 'dashed') {
  ctx.strokeStyle = ctx.fillStyle = colour
  ctx.lineWidth = 1
  const byStrength = new Map<number, { from: Vec2; to: Vec2 }[]>()
  const width = Math.max(1, Math.round(1 / pixel)) * pixel
  for (const line of gridLinesOf(place)) {
    const { from: [x, y], to: [endX, endY], strength } = line
    // A rectangle on whole pixels is the same picture as a line, and much faster
    if ((isVertical(line) || isHorizontal(line)) && only !== 'dashed') {
      ctx.globalAlpha = alpha * strength
      if (isVertical(line)) ctx.fillRect(crisp(x, 1, pixel) - width / 2, Math.min(y, endY), width, Math.abs(endY - y))
      else ctx.fillRect(Math.min(x, endX), crisp(y, 1, pixel) - width / 2, Math.abs(endX - x), width)
      continue
    }
    if (only === 'straight') continue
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

const traceBentGrid = (lines: Lines, { toScreen, clip }: Pick<PlacedFrame, 'toScreen' | 'clip'>, pixel: number, path: PathSink) =>
  traceLines(lines, toScreen, enlarged(clip!, 2), 0.5 * pixel, path, () => {})

/** The lines of a bent grid without the line layer. These strokes take most of the time of a picture. */
function drawBentGrid(ctx: Context, { groups }: BentGrid, placed: PlacedFrame, colour: string, alpha: number, pixel: number) {
  ctx.strokeStyle = colour
  ctx.lineWidth = 1
  for (const { lines, strength } of groups) {
    ctx.globalAlpha = alpha * strength
    ctx.beginPath()
    traceBentGrid(lines, placed, pixel, ctx)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

/** A logarithm has no zero, so there is no axis across it. */
const axesIn = (place: GridPlace) => ([0, 1] as const).flatMap(axis => {
  const line = typeof place.units?.[1 - axis] === 'number' ? null : axisLine(place, axis)
  return line ? [line] : []
})

function drawAxes(ctx: Context, lines: readonly [Vec2, Vec2][], colour: string, pixel: number) {
  ctx.strokeStyle = colour
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (const line of lines) traceLine(ctx, ...line, 1.5, pixel)
  ctx.stroke()
}

/** Every number has a thin edge in the colour of the background, so that no line goes through it. */
function drawLabels(ctx: Context, labels: readonly Label[], size: number, colourOf: (axis: Label['axis']) => string, edge: string, pixel: number) {
  const whole = (value: number) => (Math.round(value / pixel) * pixel) / size
  ctx.save()
  ctx.scale(size, size)
  ctx.font = LABEL_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = edge
  for (const { text, x, y } of labels) ctx.strokeText(text, whole(x), whole(y))
  for (const { text, axis, x, y } of labels) {
    ctx.fillStyle = colourOf(axis)
    ctx.fillText(text, whole(x), whole(y))
  }
  ctx.restore()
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
  drawGrid(ctx, place, colours.label, 0.6, pixel, 'dashed')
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
function chooseLabels(ctx: Context, board: GridPlace | null, shown: readonly PlacedFrame[], sizeIn: (placed: PlacedFrame) => number, gridOfFrame: (placed: PlacedFrame) => ShownGrid, spaces: readonly ScreenSpace[], numbersInSpace: (space: ScreenSpace, size: number) => Label[], takenIn: (placed: PlacedFrame | null) => readonly Box<Vec2>[]): Map<PlacedFrame | null, Label[]> {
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
    const grid = placed ? gridOfFrame(placed) : board && { place: board }
    if (!grid) continue
    const { place } = grid
    const above = shown.slice(index + 1).map(({ border }) => border)
    // Its own border, those around it, and those drawn on top of it
    const own = cornersOf(place.visible)
    const borders = [own, ...(placed && !isRectangle(placed.border) ? [placed.border] : []), ...above]
    // Found as if they had their usual size, in a picture that is so much smaller or larger
    const labelSize = placed ? sizeIn(placed) : 1
    if (labelSize < LEAST_LABELS) continue
    const labels = space ? numbersInSpace(space, labelSize).map(label => larger(label, labelSize))
      : grid.bent ? grid.bent.labels(text => labelSize * widthOf(text)).map(label => ({ ...label, height: label.height * labelSize }))
        : labelsOf(smaller(place, labelSize), widthOf).map(label => larger(label, labelSize))
    const others = takenIn(placed)
    chosen.set(placed, labels.filter(label =>
      !others.some(other => areNear(boxOf(label), other, 1)) &&
      !borders.some(border => isCut(label, border)) && !above.some(border => isInPolygon([label.x, label.y], border)) && isIn(label, place.visible) && taken.take(label)))
  }
  if (!board) chosen.set(null, [])
  return chosen
}

/** Numbers that are smaller than this part of their usual size say nothing any more. */
const LEAST_LABELS = 0.2

const smaller = (place: GridPlace, by: number): GridPlace => {
  const { toScreen: { origin, basis: [i, j] }, visible: { min, max } } = place
  const divided = (vector: Vec2) => scale(vector, 1 / by)
  return by === 1 ? place : { ...place, toScreen: { origin: divided(origin), basis: [divided(i), divided(j)] }, visible: { min: divided(min), max: divided(max) } }
}
const larger = ({ x, y, width, height, ...label }: Label, by: number): Label => ({ ...label, x: x * by, y: y * by, width: width * by, height: height * by })

const boxOf = ({ x, y, width, height }: Label): Box<Vec2> => ({ min: [x - width / 2, y - height / 2], max: [x + width / 2, y + height / 2] })
const sizeOf = ({ min, max }: Box<Vec2>): Vec2 => [max[0] - min[0], max[1] - min[1]]
const isIn = ({ x, y }: Label, { min, max }: Box<Vec2>) => x > min[0] && x < max[0] && y > min[1] && y < max[1]
