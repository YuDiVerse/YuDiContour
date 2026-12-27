import type { Layout, PlacedFrame } from '../core/board/layout'
import { isText, latexOf, type LegendObject, type Scene, type TextObject } from '../core/board/scene'
import { FREE_DISTANCE, linesOn, USUAL_BACKGROUND, USUAL_SIZE, USUAL_UNITS, wayTo, type Side } from '../core/board/text'
import type { SpaceFrame } from '../core/board/space'
import { apply, applyToDirection, type Affine } from '../core/math/affine'
import { boxAround, intersection } from '../core/math/clip'
import type { Box } from '../core/math/curve'
import { add, length, scale, type Vec, type Vec2, type Vec3 } from '../core/math/vec'
import { areNear, boxAt, Corners, freeSide, overlaps, withoutOverlaps, type Around } from '../core/text/place'
import type { ScreenSpace } from '../render3d/screen'
import { formulaBlock, wordsBlock, type Block } from '../text/blocks'
import { formulaNow } from '../text/formulas'
import type { Colours } from './colours'
import type { Stamps } from './stamps'
import { axisNamesOf, coveredIn, sizeOfLegend, type AxisName, type WidthOf } from './legend'

/**
 * Finds the place of every text, legend and name before anything is drawn, so that numbers of the axes can keep away from
 * them, and so that the 3D pictures know their texts. A text whose side is free keeps the one that it has while something
 * moves. Only when the board is still, it looks for a better one.
 */

export interface PlacedText {
  object: TextObject
  block: Block
  /** Of the text, in pixels. */
  size: number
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

export interface PlacedLegend { legend: LegendObject; box: Box<Vec2> }

export interface FrameTexts {
  /** In the order of the code. */
  texts: readonly PlacedText[]
  legends: readonly PlacedLegend[]
  names: readonly AxisName[]
  /** What the numbers of the axes keep away from. */
  taken: readonly Box<Vec2>[]
}

/** The text shrinks with a frame that is lower than this many pixels. A unit says nothing about that: it can be a meter or a year. */
const SMALL_FRAME = 250
/** Smaller texts are not drawn, and larger ones cost too much memory. */
const [SMALLEST, LARGEST] = [3, 2000]
/** Of a formula that shrinks because it is wider than its frame. */
const SMALLEST_IN_CORNER = 9
/** Names and numbers of a chart that have too little room do not get smaller than this. */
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
  colours: Pick<Colours, 'warning'>
  /** Measures the numbers and legends. */
  widthOf: WidthOf
  /** The part of the window without buttons, for a frame that fills it. */
  free?: Box<Vec2>
  /** Buttons that lie over such a frame. */
  covers?: readonly Box<Vec2>[]
  /** Nothing moves, so texts may change their side. */
  isStill: boolean
}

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
      const [a, b] = object.vectors
      const far: Vec2 = [a[0] + b[0], a[1] + b[1]]
      line([0, 0], [a[0], a[1]])
      line([0, 0], [b[0], b[1]])
      line([a[0], a[1]], far)
      line([b[0], b[1]], far)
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
  /** How many pixels a unit has at a point. */
  pixelsAt(point: Vec): number
}

function writersOf(placed: PlacedFrame, spaces: readonly ScreenSpace[], scenes: PlaceOrder['scenes']): Writer[] {
  const { frame, toScreen } = placed
  if (frame.mode === '2d') {
    const unit = Math.sqrt(length(toScreen.basis[0]) * length(toScreen.basis[1]))
    return [{ id: frame.id, scene: scenes[frame.id] ?? [], at: ([x, y]) => apply(toScreen, [x, y]), pixelsAt: () => unit }]
  }
  const screen = spaces.find(one => one.placed === placed)
  return (screen?.frames ?? []).map(one => {
    const unit = Math.cbrt(one.toWorld.basis.reduce((all, vector) => all * length(vector), 1))
    return {
      id: one.frame.id, scene: scenes[one.frame.id] ?? [], space: { screen: screen!, frame: one },
      at: point => {
        const seen = screen!.camera.project(apply(one.toWorld, deep(point)))
        return seen && [screen!.corner[0] + seen.x, screen!.corner[1] + seen.y]
      },
      pixelsAt: point => screen!.camera.pixelsAt(apply(one.toWorld, deep(point))) * unit,
    }
  })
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

  private blockFor(key: string, object: TextObject, size: number, unit: number, most: number, { colours, isStill }: PlaceOrder, isLate: () => boolean): Block | null {
    if (object.type === 'text') return wordsBlock(object, Math.min(most, object.width === undefined ? Infinity : (object.width * unit) / size), linesOn(object))
    // A still picture waits for all of its formulas
    const formula = formulaNow(latexOf(object), isStill ? undefined : isLate)
    if (!formula) {
      this.isWaiting = true
      return this.blocks.get(key) ?? null
    }
    const block = formulaBlock(formula, colours.warning)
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
    const corners = new Corners(visible, covers)
    const names = axisNamesOf(scene, visible, corners, order.widthOf)
    const taken = [...covers, ...corners.boxes]
    if (!writers.some(writer => writer.scene.some(object => isText(object) || object.type === 'legend'))) return covers.length > 0 ? { ...NOTHING, taken } : NOTHING

    const found = new Map<TextObject, PlacedText>()
    const free: { writer: Writer; text: PlacedText; key: string }[] = []
    for (const writer of writers) {
      const counts = new Map<number, number>()
      const inChart = new Map<TextObject, string>()
      for (const object of writer.scene) {
        if (!isText(object)) continue
        const line = object.line ?? 0
        const count = counts.get(line) ?? 0
        counts.set(line, count + 1)
        const key = `${writer.id} ${line} ${count}`
        const text = this.textFor(key, object, writer, corners, shrink, order, isLate)
        if (!text) continue
        found.set(object, text)
        if (object.type === 'text' && object.yields) inChart.set(object, key)
        if (object.position && !object.side && !object.plane) free.push({ writer, text, key })
      }
      this.makeRoom(inChart, found, (object, part) => this.textFor(inChart.get(object)!, object, writer, corners, shrink * part, order, isLate))
    }
    const texts = [...found.values()]
    const fixed = texts.filter(text => !free.some(one => one.text === text) && isLyingIn(text.box, clip)).map(({ box }) => box)
    const legends = this.placeLegends(frame.id, scene, placed, corners, fixed, visible, order)

    taken.push(...fixed, ...legends.map(({ box }) => box))
    if (free.length > 0) this.canImprove = true
    const drawn = new Map<Writer, Pick<Around, 'lines' | 'points'>>()
    for (const { writer, text, key } of free) {
      const point = writer.at(text.object.position!)!
      const { distance = FREE_DISTANCE, turn = 0 } = text.object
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
    const size = Math.min(...objects.map(object => found.get(object)!.size))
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

  private textFor(key: string, object: TextObject, writer: Writer, corners: Corners, shrink: number, order: PlaceOrder, isLate: () => boolean): PlacedText | null {
    const { corner, position = [0, 0, 0], units = false, distance = 0, background, border, plane } = object
    const point = corner ? null : writer.at(position)
    if (!corner && !point) return null
    const unit = units ? writer.pixelsAt(position) : shrink
    const wanted = (object.size ?? (units ? USUAL_UNITS : USUAL_SIZE)) * unit
    if (!(wanted >= SMALLEST)) return null
    let size = Math.min(LARGEST, wanted)
    const hasBox = background !== undefined || border !== undefined
    const room = corners.width / size - (hasBox ? 2 * PADDING[0] : 0)
    const block = this.blockFor(key, object, size, unit, corner ? Math.max(3, room) : Infinity, order, isLate)
    if (!block) return null
    // A formula cannot wrap
    if (corner && block.width > room) size = Math.max(Math.min(size, SMALLEST_IN_CORNER), (size * room) / block.width)
    const padding: Vec2 = hasBox ? [PADDING[0] * size, PADDING[1] * size] : [0, 0]
    const whole: Vec2 = [block.width * size + 2 * padding[0], (block.ascent + block.descent) * size + 2 * padding[1]]
    const turn = ((object.turn ?? 0) * Math.PI) / 180
    const turned = turnedSize(whole, turn)
    const text = { object, block, size, whole, padding, turn }
    if (corner) {
      const box = corners.put(corner, turned)
      return { ...text, box, middle: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2] }
    }
    if (!point) return null
    const { space } = writer
    const anchor = space && apply(space.frame.toWorld, deep(position))
    if (space && anchor && plane) return this.inPlane(text, anchor, plane, space, distance)
    // A free side is found later, when everything else has its place
    const [x, y] = wayTo(object.side ?? 'above right', turned, object.side ? distance : object.distance ?? FREE_DISTANCE)
    const middle: Vec2 = [point[0] + x, point[1] + y]
    return { ...text, middle, box: boxAt(middle, turned), ...(anchor && { inSpace: { anchor, isScaled: units }, offset: [x, -y] }) }
  }

  private inPlane(text: Omit<PlacedText, 'middle' | 'box'>, anchor: Vec3, [across, upward]: readonly Vec[], { screen, frame }: NonNullable<Writer['space']>, distance: number): PlacedText | null {
    const { object, whole, turn } = text
    const ways = [across, upward].map(way => applyToDirection(frame.toWorld, scale(deep(way), 1 / length(deep(way)))))
    const pixels = screen.camera.pixelsAt(anchor)
    if (!(pixels > 0)) return null
    // In units both ways keep the lengths of the frame. In pixels the text is as large as elsewhere
    const [right, up] = ways.map(way => scale(way, 1 / pixels / (object.units ? Math.cbrt(frame.toWorld.basis.reduce((all, vector) => all * length(vector), 1)) : length(way)))) as Vec3[]
    const turnedRight = add(scale(right, Math.cos(turn)), scale(up, Math.sin(turn)))
    const turnedUp = add(scale(up, Math.cos(turn)), scale(right, -Math.sin(turn)))
    const [x, y] = wayTo(object.side ?? 'above right', turnedSize(whole, turn), distance)
    const middle = add(anchor, add(scale(right, x), scale(up, -y)))
    const plane = { middle, right: scale(turnedRight, whole[0] / 2), up: scale(turnedUp, whole[1] / 2) }
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => screen.camera.project(add(middle, add(scale(plane.right, a), scale(plane.up, b)))))
    if (corners.some(corner => corner === null)) return null
    const box = boxAround(corners.map((corner): Vec2 => [screen.corner[0] + corner!.x, screen.corner[1] + corner!.y]))
    return { ...text, box, middle: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2], inSpace: { anchor, plane, isScaled: true } }
  }

  private placeLegends(id: string, scene: Scene, { frame, toScreen }: PlacedFrame, corners: Corners, fixed: readonly Box<Vec2>[], { min, max }: Box<Vec2>, { widthOf, isStill }: PlaceOrder): PlacedLegend[] {
    const legends = scene.filter((object): object is LegendObject => object.type === 'legend' && !object.axes)
    return legends.flatMap((legend, index) => {
      const { width, height } = sizeOfLegend(legend, widthOf)
      if (width > MOST_WIDTH * (max[0] - min[0])) return []
      const key = `${id} ${index}`
      const toPlane: Affine<Vec2> | null = frame.mode === '2d' ? toScreen : null
      let isLeft = this.legendsOnLeft.get(key)
      this.canImprove = true
      if (isLeft === undefined || isStill) {
        const costOn = (corner: 'top left' | 'top right') => {
          const place = corners.placeFor(corner, [width, height])
          return 1000 * fixed.filter(one => areNear(one, place)).length + (toPlane ? coveredIn(scene, toPlane, place) : 0)
        }
        const [left, right] = [costOn('top left'), costOn('top right')]
        // On the right, unless it would hide clearly more there. Then it stays, until the other side is clearly better
        isLeft = isLeft ? !(left > 1.5 * right + 10) : right > 1.5 * left + 10
        this.legendsOnLeft.set(key, isLeft)
      }
      const corner = isLeft ? 'top left' : 'top right'
      if (corners.placeFor(corner, [width, height]).max[1] - min[1] > MOST_HEIGHT * (max[1] - min[1])) return []
      return [{ legend, box: corners.put(corner, [width, height]) }]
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
  if (turn !== 0 || !block.isOutline || !stamps?.draw(ctx, block, size, colour, pixel)) block.draw(ctx, size, colour)
  ctx.restore()
}
