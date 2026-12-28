import { cornersOfArea } from '../core/board/bounds'
import type { Layout, PlacedFrame } from '../core/board/layout'
import { isKept } from '../core/board/moved'
import { isText, latexOf, type LegendObject, type Scene, type TextObject } from '../core/board/scene'
import { FREE_DISTANCE, linesOn, USUAL_BACKGROUND, USUAL_SIZE, wayTo, type Side } from '../core/board/text'
import { UNIT_PIXELS } from '../core/board/limits'
import type { SpaceFrame } from '../core/board/space'
import { apply, applyToDirection, type Affine } from '../core/math/affine'
import { boxAround, intersection } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import { add, length, mix, scale, type Vec, type Vec2, type Vec3 } from '../core/math/vec'
import { areNear, boxAt, Corners, freeSide, overlaps, withoutOverlaps, type Around } from '../core/text/place'
import type { ScreenSpace } from '../render3d/screen'
import { formulaBlock, wordsBlock, type Block } from '../text/blocks'
import { formulaNow, momentsNow } from '../text/formulas'
import type { Colours } from './colours'
import type { Stamps } from './stamps'
import { axisNamesOf, coveredIn, sizeOfLegend, type AxisName, type WidthOf } from './legend'

/**
 * Finds the place of every text, legend and name before anything is drawn, so that numbers of the axes can keep away from
 * them, and so that the 3D pictures know their texts. A text at a point has its size in the drawing, so it grows with every
 * zoom. One in a corner belongs to the frame: it grows with that, and leaves the window with that corner. What keeps its size
 * stays in the part of the frame that one can see. A text whose side is free keeps the one that it has while something moves.
 * Only when the board is still, it looks for a better one.
 */

export interface PlacedText {
  object: TextObject
  block: Block
  /** Of the text, in pixels. */
  size: number
  /** How much larger it is than at 100%. */
  zoom: number
  /** From its point, in pixels. */
  distance: number
  /** The middle of the text with its background, on the screen. */
  middle: Vec2
  /** The size of that, before it turns. */
  whole: Vec2
  /** Between the text and the end of its background. */
  padding: Vec2
  /** In radians, against the clock. */
  turn: number
  /** Everything that it covers on the screen. */
  box: Box<Vec2>
  /** In a 3D frame. */
  inSpace?: InSpace
  /** There, the way from the picture of its point to its middle, in pixels and with y up. */
  offset?: Vec2
}

/** Where a text is in space. `anchor` is its point, and with a plane the middle of the text and the ways from there to its right and upper end. */
export interface InSpace {
  anchor: Vec3
  plane?: { middle: Vec3; right: Vec3; up: Vec3 }
  /** The size changes with the camera, so its picture is made for steps of it. */
  isScaled: boolean
}

export interface PlacedLegend { legend: LegendObject; box: Box<Vec2>; /** 1 for the usual one. */ size: number }

export interface FrameTexts {
  /** In the order of the code. While a part of the frame is hidden, what stays in view comes last. */
  texts: readonly PlacedText[]
  legends: readonly PlacedLegend[]
  names: readonly AxisName[]
  /** What the numbers of the axes keep away from. */
  taken: readonly Box<Vec2>[]
}

/** A text that keeps its size on the screen shrinks with a frame that is lower than this many pixels. */
const SMALL_FRAME = 250
/** Smaller texts are not drawn, and a larger one is only a part of a letter. */
const [SMALLEST, LARGEST] = [1, 1e5]
/** Of a formula that shrinks because it is wider than its frame, at 100%. */
const SMALLEST_IN_CORNER = 9
/** Names and numbers of a chart that have too little room do not get smaller than this, at 100%. */
const SMALLEST_IN_CHART = 9
/** Between a text and the end of its background, in sizes of the text. */
const PADDING: Vec2 = [0.5, 0.35]
/** A legend may take these parts of the frame. In a smaller one it would hide what it explains. */
const [MOST_WIDTH, MOST_HEIGHT] = [0.6, 0.6]
/** New formulas may take this long in one picture. The rest follows in the next one. */
const TIME_MS = 8
/** So many lines and points of a frame say where a text would cover something. */
const [MOST_LINES, MOST_POINTS] = [600, 300]

export interface PlaceOrder {
  layout: Layout
  spaces: readonly ScreenSpace[]
  scenes: Readonly<Record<string, Scene>>
  colours: Pick<Colours, 'warning' | 'text'>
  /** Measures the numbers and legends. */
  widthOf: WidthOf
  /** Legends and the names of the axes grow with their frame, and do not keep their size on the screen. */
  growsLabels?: boolean
  /** The part of the window without buttons, for a frame that fills it. */
  free?: Box<Vec2>
  /** Buttons that lie over such a frame. */
  covers?: readonly Box<Vec2>[]
  /** Nothing moves, so texts may change their side. */
  isStill: boolean
}

/** How large the texts of a frame are that do not grow with its content, and which part of their size those of a chart keep. */
interface Sizes { shrink: number; paper: number; part?: number }

/** The corners of the whole frame, and those of the part that one can see. Both are the same while all of it is visible. */
interface Places { own: Corners; seen: Corners }

const staysInView = ({ corner, fixed }: TextObject) => corner !== undefined && fixed === true

type ToScreen = (point: Vec) => Vec2 | null

/** What a frame draws, as lines and points on the screen. Of many it takes some. */
function drawnBy(scene: Scene, at: ToScreen): Pick<Around, 'lines' | 'points'> {
  const lines: [Vec2, Vec2][] = []
  const points: Vec2[] = []
  const line = (from: Vec, to: Vec) => {
    const [a, b] = [at(from), at(to)]
    if (a && b && lines.length < MOST_LINES) lines.push([a, b])
  }
  const pointOf = (values: Float64Array, index: number, size: number) => Array.from(values.subarray(index * size, (index + 1) * size)) as unknown as Vec
  for (const object of scene) {
    if (object.type === 'vector') line(object.start, object.end)
    else if (object.type === 'arrows') {
      const count = object.points.length / object.dimension / 2
      const step = Math.ceil(count / 100)
      for (let index = 0; index < count; index += step) line(pointOf(object.points, 2 * index, object.dimension), pointOf(object.points, 2 * index + 1, object.dimension))
    } else if (object.type === 'points') {
      const count = object.points.length / object.dimension
      for (let index = 0; index < count && points.length < MOST_POINTS; index += Math.ceil(count / 100)) {
        const point = at(pointOf(object.points, index, object.dimension))
        if (point) points.push(point)
      }
    } else if (object.type === 'curve' || object.type === 'area') {
      const size = object.type === 'curve' ? object.dimension : 2
      const step = Math.ceil(object.points.length / size / 150)
      let from = 0
      for (const end of object.ends) {
        for (let index = from; index < end - 1; index += step) line(pointOf(object.points, index, size), pointOf(object.points, Math.min(end - 1, index + step), size))
        from = end
      }
    } else if (object.type === 'determinant' && object.dimension === 2) {
      const [from, right, far, left] = cornersOfArea(object)
      line(from, right)
      line(from, left)
      line(right, far)
      line(left, far)
    }
  }
  return { lines, points }
}

const deep = (point: Vec): Vec3 => [point[0], point[1], point[2] ?? 0]
/** The room that a turned rectangle takes. */
const turnedSize = ([width, height]: Vec2, turn: number): Vec2 => {
  const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))]
  return [width * c + height * s, width * s + height * c]
}

/** One frame with its texts, in the plane or in space. */
interface Writer {
  id: string
  scene: Scene
  at: ToScreen
  /** The frame in space, whose numbers have three directions. */
  space?: { screen: ScreenSpace; frame: SpaceFrame }
  /** How large everything is at a point, where 1 is 100%. */
  zoomAt(point: Vec): number
}

/** What moves with the space, and what stays where it is. */
const partsOf = <T>(id: string, scene: Scene, now: T, still: T | null): { id: string; scene: Scene; lies: T }[] =>
  (still && scene.some(isKept) ? [{ id, scene: scene.filter(object => !isKept(object)), lies: now }, { id: `${id} kept`, scene: scene.filter(isKept), lies: still }] : [{ id, scene, lies: now }])

function writersOf(placed: PlacedFrame, spaces: readonly ScreenSpace[], scenes: PlaceOrder['scenes']): Writer[] {
  const { frame } = placed
  if (frame.mode === '2d') {
    return partsOf(frame.id, scenes[frame.id] ?? [], placed.toScreen, placed.still)
      .map(({ id, scene, lies }) => ({ id, scene, at: ([x, y]) => apply(lies, [x, y]), zoomAt: () => placed.zoom }))
  }
  const screen = spaces.find(one => one.placed === placed)
  return (screen?.frames ?? []).flatMap(one => partsOf(one.frame.id, scenes[one.frame.id] ?? [], one.toWorld, one.still)
    .map(({ id, scene, lies }): [string, Scene, SpaceFrame] => [id, scene, { ...one, toWorld: lies }])).map(([id, scene, one]) => ({
    id, scene, space: { screen: screen!, frame: one },
    at: point => {
      const seen = screen!.camera.project(apply(one.toWorld, deep(point)))
      return seen && [screen!.corner[0] + seen.x, screen!.corner[1] + seen.y]
    },
    zoomAt: point => (screen!.camera.pixelsAt(apply(one.toWorld, deep(point))) * one.zoom) / UNIT_PIXELS,
  }))
}

/** From its point to its middle. A formula that turns into one with another side goes there evenly. */
function wayOnSide(object: TextObject, size: Vec2, distance: number): Vec2 {
  const way = (side: Side | undefined) => wayTo(side ?? 'above right', size, distance)
  const { into } = object.type === 'formula' ? object : {}
  return into?.from.side && into.to.side ? mix(way(into.from.side), way(into.to.side), into.part) : way(object.side)
}

const isLyingIn = (box: Box<Vec2>, visible: Box<Vec2>) => areNear(box, visible)

export class TextPlacer {
  private readonly sides = new Map<string, Side>()
  private readonly legendsOnLeft = new Map<string, boolean>()
  /** The last blocks. A formula that is not ready yet would leave a gap while a slider moves. */
  private readonly blocks = new Map<string, Block>()
  /** Something is not ready, so another picture is needed. */
  isWaiting = false
  /** Something can look for a better place as soon as the board is still. */
  canImprove = false

  place(order: PlaceOrder): Map<PlacedFrame, FrameTexts> {
    this.isWaiting = this.canImprove = false
    const end = performance.now() + TIME_MS
    const isLate = () => performance.now() > end
    const result = new Map<PlacedFrame, FrameTexts>()
    for (const placed of order.layout.frames) if (placed.clip) result.set(placed, this.placeIn(placed, placed.clip, order, isLate))
    return result
  }

  private blockFor(key: string, object: TextObject, size: number, zoom: number, most: number, { colours, isStill }: PlaceOrder, isLate: () => boolean): Block | null {
    // While its code loads, a text looks as it does without its animation
    const isMoving = object.written !== undefined || (object.type === 'formula' && (object.into !== undefined || object.marks !== undefined))
    const moments = isMoving ? momentsNow() : null
    if (isMoving && !moments) this.isWaiting = true
    if (object.type === 'text') {
      const words = wordsBlock(object, Math.min(most, object.width === undefined ? Infinity : (object.width * zoom) / size), linesOn(object))
      return moments ? moments.writtenWords(words, object.written ?? 1) : words
    }
    // A still picture waits for all of its formulas
    const get = (latex: string) => formulaNow(latex, isStill ? undefined : isLate)
    const formula = moments ? moments.formulaAt(object, colours.text, get) : get(latexOf(object))
    if (!formula) {
      this.isWaiting = true
      return this.blocks.get(key) ?? null
    }
    const block = moments ? moments.blockOfMoment(object, formula, colours.warning) : formulaBlock(formula, colours.warning)
    this.blocks.set(key, block)
    return block
  }

  private placeIn(placed: PlacedFrame, clip: Box<Vec2>, order: PlaceOrder, isLate: () => boolean): FrameTexts {
    const { frame, parent, box: around } = placed
    const writers = writersOf(placed, order.spaces, order.scenes)
    const scene = order.scenes[frame.id] ?? []
    const shrink = Math.min(1, Math.sqrt((around.max[1] - around.min[1]) / SMALL_FRAME))
    const isWhole = order.layout.board === null && parent === null
    const visible = (isWhole && order.free && intersection(clip, order.free)) || clip
    const covers = isWhole ? order.covers ?? [] : []
    if (!writers.some(writer => writer.scene.some(object => isText(object) || object.type === 'legend'))) return covers.length > 0 ? { ...NOTHING, taken: covers } : NOTHING

    const area = isWhole ? visible : around
    const isAllSeen = area.min.every((value, axis) => value >= visible.min[axis]) && area.max.every((value, axis) => value <= visible.max[axis])
    const corners = new Corners(area, covers)
    const labelSize = order.growsLabels ? placed.paper : 1
    let names = axisNamesOf(scene, area, corners, order.widthOf, labelSize)
    let nameBoxes = [...corners.boxes]
    const places: Places = { own: corners, seen: corners }
    const isLabelInView = !isAllSeen && !order.growsLabels
    /** When a part of the frame is hidden, what stays in view keeps away from what belongs to the frame. */
    const findSeen = (texts: readonly PlacedText[]) => {
      places.seen = new Corners(visible, [...covers, ...(isLabelInView ? [] : nameBoxes), ...texts.filter(({ object }) => object.corner).map(({ box }) => box)])
      if (!isLabelInView) return
      names = axisNamesOf(scene, visible, places.seen, order.widthOf, labelSize)
      nameBoxes = [...places.seen.boxes]
    }
    // What stays in view comes after everything that belongs to the frame
    const passes = (isAllSeen ? [null] : [false, true]).flatMap(inView => writers.map(writer => [writer, inView] as const))

    const found = new Map<TextObject, PlacedText>()
    const free: { writer: Writer; text: PlacedText; key: string }[] = []
    for (const [writer, inView] of passes) {
      if (inView && places.seen === corners) findSeen([...found.values()])
      const counts = new Map<number, number>()
      const inChart = new Map<TextObject, string>()
      for (const object of writer.scene) {
        if (!isText(object)) continue
        const line = object.line ?? 0
        const count = counts.get(line) ?? 0
        counts.set(line, count + 1)
        if (inView !== null && staysInView(object) !== inView) continue
        const key = `${writer.id} ${line} ${count}`
        const text = this.textFor(key, object, writer, places, { shrink, paper: placed.paper }, order, isLate)
        if (!text) continue
        found.set(object, text)
        if (object.type === 'text' && object.yields) inChart.set(object, key)
        if (object.position && !object.side && !object.plane) free.push({ writer, text, key })
      }
      this.makeRoom(inChart, found, (object, part) => this.textFor(inChart.get(object)!, object, writer, places, { shrink: shrink * part, paper: placed.paper, part }, order, isLate))
    }
    const texts = [...found.values()]
    const fixed = texts.filter(text => !free.some(one => one.text === text) && isLyingIn(text.box, clip)).map(({ box }) => box)
    const legends = order.growsLabels
      ? this.placeLegends(frame.id, scene, placed, corners, fixed, area, labelSize, order)
      : this.placeLegends(frame.id, scene, placed, places.seen, fixed, visible, labelSize, order)

    const taken = [...covers, ...nameBoxes, ...fixed, ...legends.map(({ box }) => box)]
    if (free.length > 0) this.canImprove = true
    const drawn = new Map<Writer, Pick<Around, 'lines' | 'points'>>()
    for (const { writer, text, key } of free) {
      const point = writer.at(text.object.position!)!
      const { turn = 0 } = text.object
      const { distance } = text
      const room = turnedSize(text.whole, (turn * Math.PI) / 180)
      const known = this.sides.get(key)
      let side = known
      if (!side || order.isStill) {
        let own = drawn.get(writer)
        if (!own) {
          own = drawnBy(writer.scene, writer.at)
          const zero = writer.at([0, 0, 0])
          const ends = frame.showsBasis || !scene.some(({ type }) => type === 'legend') ? [[1, 0, 0], [0, 1, 0], ...(writer.space ? [[0, 0, 1]] : [])] : []
          for (const end of ends) {
            const tip = writer.at(end as unknown as Vec3)
            if (zero && tip) own = { ...own, lines: [...own.lines, [zero, tip]] }
          }
          drawn.set(writer, own)
        }
        side = freeSide(point, room, distance, { visible, taken, ...own }, known)
        this.sides.set(key, side)
      }
      const [x, y] = wayTo(side, room, distance)
      text.middle = [point[0] + x, point[1] + y]
      text.box = boxAt(text.middle, room)
      if (text.offset) text.offset = [x, -y]
      if (isLyingIn(text.box, clip)) taken.push(text.box)
    }
    return { texts: texts.filter(text => isLyingIn(text.box, clip)), legends, names, taken }
  }

  /** Makes the names of a chart smaller until none lies on another one. When they would be too small, some of them go. */
  private makeRoom(inChart: ReadonlyMap<TextObject, string>, found: Map<TextObject, PlacedText>, remake: (object: TextObject, part: number) => PlacedText | null) {
    const objects = [...inChart.keys()]
    const boxesNow = () => objects.map(object => found.get(object)!.box)
    const boxes = boxesNow()
    const size = Math.min(...objects.map(object => found.get(object)!.size / found.get(object)!.zoom))
    // Their points stay, so the room between two of them is that between their middles
    const room = (axis: 0 | 1, [a, b]: [number, number]) => {
      const [first, second] = [boxes[a], boxes[b]]
      return Math.abs(first.min[axis] + first.max[axis] - second.min[axis] - second.max[axis]) / (first.max[axis] - first.min[axis] + second.max[axis] - second.min[axis])
    }
    const least = Math.min(1, SMALLEST_IN_CHART / size)
    let part = Infinity
    for (const pair of overlaps(boxes)) {
      part = Math.max(least, Math.min(part, 0.97 * Math.max(room(0, pair), room(1, pair))))
      if (part === least) break
    }
    if (part === Infinity) return
    for (const object of objects) {
      const smaller = remake(object, part)
      if (smaller) found.set(object, smaller)
    }
    withoutOverlaps(boxesNow()).forEach((stays, index) => { if (!stays) found.delete(objects[index]) })
  }

  private textFor(key: string, object: TextObject, writer: Writer, { own, seen }: Places, { shrink, paper, part = 1 }: Sizes, order: PlaceOrder, isLate: () => boolean): PlacedText | null {
    const { corner, position = [0, 0, 0], fixed = false, background, border, plane } = object
    const point = corner ? null : writer.at(position)
    if (!corner && !point) return null
    const zoom = fixed ? shrink : part * (corner ? paper : writer.zoomAt(position))
    const wanted = (object.size ?? USUAL_SIZE) * zoom
    if (!(wanted >= SMALLEST)) return null
    let size = Math.min(LARGEST, wanted)
    const hasBox = background !== undefined || border !== undefined
    const [corners, gap] = fixed ? [seen, 1] : [own, paper]
    // In sizes of the text, without its background
    const sides = hasBox ? 2 * PADDING[0] : 0
    const room = corners.widthFor(gap) / size - sides
    const block = this.blockFor(key, object, size, zoom, corner ? Math.max(3, room) : Infinity, order, isLate)
    if (!block) return null
    // A formula cannot wrap
    if (corner && block.width > room) size = Math.max(Math.min(size, SMALLEST_IN_CORNER * gap), corners.widthFor(gap) / (block.width + sides))
    const padding: Vec2 = hasBox ? [PADDING[0] * size, PADDING[1] * size] : [0, 0]
    const whole: Vec2 = [block.width * size + 2 * padding[0], (block.ascent + block.descent) * size + 2 * padding[1]]
    const turn = ((object.turn ?? 0) * Math.PI) / 180
    const turned = turnedSize(whole, turn)
    // A text that looks for its side keeps away from the dot at its point. That does not get smaller with it
    const distance = object.side ? (object.distance ?? 0) * zoom : object.distance === undefined ? FREE_DISTANCE * Math.max(1, size / USUAL_SIZE) : object.distance * zoom
    const text = { object, block, size, zoom, distance, whole, padding, turn }
    if (corner) {
      const box = corners.put(corner, turned, gap)
      return { ...text, box, middle: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2] }
    }
    if (!point) return null
    const { space } = writer
    const anchor = space && apply(space.frame.toWorld, deep(position))
    if (space && anchor && plane) return this.inPlane(text, anchor, plane, space)
    // A free side is found later, when everything else has its place
    const [x, y] = wayOnSide(object, turned, distance)
    const middle: Vec2 = [point[0] + x, point[1] + y]
    return { ...text, middle, box: boxAt(middle, turned), ...(anchor && { inSpace: { anchor, isScaled: !fixed }, offset: [x, -y] }) }
  }

  private inPlane(text: Omit<PlacedText, 'middle' | 'box'>, anchor: Vec3, [across, upward]: readonly Vec[], { screen, frame }: NonNullable<Writer['space']>): PlacedText | null {
    const { object, distance, whole, turn } = text
    const ways = [across, upward].map(way => applyToDirection(frame.toWorld, scale(deep(way), 1 / length(deep(way)))))
    const pixels = screen.camera.pixelsAt(anchor)
    if (!(pixels > 0)) return null
    // As large as a text that turns to the viewer, also when the base vectors have other lengths
    const [right, up] = ways.map(way => scale(way, 1 / pixels / length(way))) as Vec3[]
    const turnedRight = add(scale(right, Math.cos(turn)), scale(up, Math.sin(turn)))
    const turnedUp = add(scale(up, Math.cos(turn)), scale(right, -Math.sin(turn)))
    const [x, y] = wayOnSide(object, turnedSize(whole, turn), distance)
    const middle = add(anchor, add(scale(right, x), scale(up, -y)))
    const plane = { middle, right: scale(turnedRight, whole[0] / 2), up: scale(turnedUp, whole[1] / 2) }
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => screen.camera.project(add(middle, add(scale(plane.right, a), scale(plane.up, b)))))
    if (corners.some(corner => corner === null)) return null
    const box = boxAround(corners.map((corner): Vec2 => [screen.corner[0] + corner!.x, screen.corner[1] + corner!.y]))
    return { ...text, box, middle: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2], inSpace: { anchor, plane, isScaled: true } }
  }

  private placeLegends(id: string, scene: Scene, { frame, toScreen }: PlacedFrame, corners: Corners, fixed: readonly Box<Vec2>[], { min, max }: Box<Vec2>, labelSize: number, { widthOf, isStill }: PlaceOrder): PlacedLegend[] {
    const legends = scene.filter((object): object is LegendObject => object.type === 'legend' && !object.axes)
    return legends.flatMap((legend, index) => {
      const usual = sizeOfLegend(legend, widthOf)
      const [width, height] = [usual.width * labelSize, usual.height * labelSize]
      if (width > MOST_WIDTH * (max[0] - min[0])) return []
      const key = `${id} ${index}`
      const toPlane: Affine<Vec2> | null = frame.mode === '2d' ? toScreen : null
      let isLeft = this.legendsOnLeft.get(key)
      this.canImprove = true
      if (isLeft === undefined || isStill) {
        const costOn = (corner: 'top left' | 'top right') => {
          const place = corners.placeFor(corner, [width, height], labelSize)
          return 1000 * fixed.filter(one => areNear(one, place)).length + (toPlane ? coveredIn(scene, toPlane, place) : 0)
        }
        const [left, right] = [costOn('top left'), costOn('top right')]
        // On the right, unless it would hide clearly more there. Then it stays, until the other side is clearly better
        isLeft = isLeft ? !(left > 1.5 * right + 10) : right > 1.5 * left + 10
        this.legendsOnLeft.set(key, isLeft)
      }
      const corner = isLeft ? 'top left' : 'top right'
      if (corners.placeFor(corner, [width, height], labelSize).max[1] - min[1] > MOST_HEIGHT * (max[1] - min[1])) return []
      return [{ legend, size: labelSize, box: corners.put(corner, [width, height], labelSize) }]
    })
  }
}

export const NOTHING: FrameTexts = { texts: [], legends: [], names: [], taken: [] }

/** Draws a text with everything that belongs to it, around the middle of its place. `colours` are those of the theme. With `stamps` a formula is copied from there. */
export function drawText(ctx: CanvasRenderingContext2D, { object, block, size, whole: [width, height], padding, turn }: Omit<PlacedText, 'middle' | 'box'>, [x, y]: Vec2, colours: Pick<Colours, 'text' | 'panel' | 'border'>, pixel: number, stamps?: Stamps): void {
  const { color, background, border, opacity = 1 } = object
  ctx.save()
  // On whole pixels a line of text is sharp
  const whole = (value: number) => (turn === 0 ? Math.round(value / pixel) * pixel : value)
  const [left, top] = [whole(x - width / 2) - x, whole(y - height / 2) - y]
  ctx.translate(x, y)
  if (turn !== 0) ctx.rotate(-turn)
  ctx.globalAlpha = opacity
  if (background !== undefined || border !== undefined) {
    ctx.beginPath()
    ctx.roundRect(left, top, width, height, Math.min(0.4 * size, height / 2))
    if (background !== undefined) {
      const part = background === true ? USUAL_BACKGROUND : typeof background === 'number' ? background : 1
      ctx.fillStyle = typeof background === 'string' ? background : colours.panel
      ctx.globalAlpha = opacity * part
      ctx.fill()
      ctx.globalAlpha = opacity
    }
    if (border !== undefined) {
      ctx.strokeStyle = border === true ? colours.border : border
      ctx.lineWidth = Math.max(1, size / 16)
      ctx.stroke()
    }
  }
  const baseline = whole(y - height / 2 + padding[1] + block.ascent * size) - y
  ctx.translate(whole(x - width / 2 + padding[0]) - x, baseline)
  const colour = color ?? colours.text
  if (!block.isOutline || !stamps?.draw(ctx, block, size, colour, pixel, turn !== 0)) block.draw(ctx, size, colour)
  ctx.restore()
}
