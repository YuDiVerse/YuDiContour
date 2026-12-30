import { apply, compose, reverse, type Affine } from '../math/affine'
import { boardToScreen, type Size } from '../math/camera'
import { boxAround, cornersOf, intersection, isInPolygon } from '../math/clip'
import type { Box } from '../math/curve'
import { contentTransform, zoomAt } from '../math/frames'
import { subtract, type Vec2 } from '../math/vec'
import { UNIT_PIXELS } from './limits'
import { isKept, movedInPlane } from './moved'
import type { SceneObject } from './scene'
import type { Frame, View } from './schema'

/**
 * Where every frame of the board lies on the screen. Drawing, picking with the mouse, sampling and the
 * position of the 3D pictures all use this one calculation.
 *
 * The origin, the base vectors and the bounds of a frame are in the coordinates of its parent, so a
 * frame moves with its parent.
 */

export interface PlacedFrame {
  frame: Frame
  parent: PlacedFrame | null
  /** 0 on the board, 1 inside a frame, and so on. */
  level: number
  /** How large the frame itself is, where 1 is a zoom of 100%. What stands in its corner has this size. */
  paper: number
  /** The same for what is in it, with the zoom of its view. Base vectors do not count: they say where things are, and not how large a letter is. */
  zoom: number
  /** From the coordinates that the origin and the bounds are in to the screen: those of the parent or of the board. */
  outer: Affine<Vec2>
  /** From the coordinates of the frame to the screen. */
  toScreen: Affine<Vec2>
  /** The same as it was before an animation moved the space. What is kept lies there. Null when nothing has moved it. */
  still: Affine<Vec2> | null
  /** Top left, top right, bottom right and bottom left in the parent. A parallelogram when that is skewed. */
  border: readonly [Vec2, Vec2, Vec2, Vec2]
  /** The rectangle around the border. */
  box: Box<Vec2>
  /** The part of the box that the window and the frames around leave visible. Null when it is nothing. */
  clip: Box<Vec2> | null
}

export interface Layout {
  size: Size
  /** From the board to the screen. Null when one frame fills the window. */
  board: Affine<Vec2> | null
  /** In the order in which they are drawn: a frame comes before the ones inside it. */
  frames: readonly PlacedFrame[]
}

const flat = ([x, y]: Frame['origin']): Vec2 => [x, y]
const placement = ({ origin, basis: [i, j] }: Frame): Affine<Vec2> => ({ origin: flat(origin), basis: [flat(i), flat(j)] })

/** Where the content of a frame lies, when its own coordinates start in `outer`. */
const place = (lies: Affine<Vec2>, { x, y, zoom }: View, outer: Affine<Vec2>) =>
  compose(outer, contentTransform({ placement: lies, view: { center: [x, y], zoom } }))

/** Where the content of a frame lies now, and where it would lie without the animation that moves its space. */
function placeNow(frame: Frame, still: Affine<Vec2>): Pick<PlacedFrame, 'toScreen' | 'still'> {
  const moved = movedInPlane(frame)
  return moved ? { toScreen: compose(still, moved), still } : { toScreen: still, still: null }
}

/** Where an object of a frame lies. */
export const placeFor = ({ toScreen, still }: { toScreen: Affine<Vec2>; still?: Affine<Vec2> | null }, object: SceneObject): Affine<Vec2> => (still && isKept(object) ? still : toScreen)

/** 1 for as many pixels as a unit of the board has at 100%. */
const partOfUsual = (zoom: number) => zoom / UNIT_PIXELS

const windowBox = ({ width, height }: Size): Box<Vec2> => ({ min: [0, 0], max: [width, height] })

/** Adds the frames inside `parent`. Frames inside a 3D frame are a part of its picture and have no place here. */
function addInside(parent: PlacedFrame | null, board: Affine<Vec2>, boardZoom: number, seen: Box<Vec2>, children: Map<string | null, Frame[]>, found: PlacedFrame[]) {
  if (parent?.frame.mode === '3d') return
  for (const frame of children.get(parent?.frame.id ?? null) ?? []) {
    const outer = parent?.toScreen ?? board
    const { x, y, width, height } = frame.bounds
    const border = ([[x, y + height], [x + width, y + height], [x + width, y], [x, y]] as Vec2[])
      .map(corner => apply(outer, corner)) as unknown as PlacedFrame['border']
    const box = boxAround(border)
    const around = parent ? parent.clip : seen
    const paper = parent?.zoom ?? boardZoom
    const placed: PlacedFrame = {
      frame, parent, level: parent ? parent.level + 1 : 0, paper, zoom: paper * frame.view.zoom, outer,
      ...placeNow(frame, place(placement(frame), frame.view, outer)),
      border, box, clip: around && intersection(box, around),
    }
    found.push(placed)
    addInside(placed, board, boardZoom, seen, children, found)
  }
}

function childrenOf(frames: readonly Frame[]): Map<string | null, Frame[]> {
  const children = new Map<string | null, Frame[]>()
  for (const frame of frames) {
    const others = children.get(frame.parentId)
    if (others) others.push(frame)
    else children.set(frame.parentId, [frame])
  }
  return children
}

export function layoutOf(frames: readonly Frame[], view: View, size: Size): Layout {
  const board = boardToScreen(view, size)
  const found: PlacedFrame[] = []
  addInside(null, board, partOfUsual(view.zoom), windowBox(size), childrenOf(frames), found)
  return { size, board, frames: found }
}

/** The placement with what an animation does to the space of the frame. */
function placementNow(frame: Frame): Affine<Vec2> {
  const moved = movedInPlane(frame)
  return moved ? compose(placement(frame), moved) : placement(frame)
}

/** The base vectors of a frame together with those of all frames around it. Its own are those before an animation. */
function shapeOf(byId: ReadonlyMap<string, Frame>, frame: Frame): Affine<Vec2> {
  let shape = placement(frame)
  for (let next = byId.get(frame.parentId ?? ''); next; next = byId.get(next.parentId ?? '')) shape = compose(placementNow(next), shape)
  return shape
}

/** From a way in pixels at 100%, with y down, to the coordinates of a frame in the plane. Null when there is no way back. */
export function fromPixels(frames: readonly Frame[], frame: Frame): ((way: Vec2) => Vec2) | null {
  const shape = shapeOf(new Map(frames.map(one => [one.id, one])), frame)
  const moved = movedInPlane(frame)
  const { basis } = moved ? compose(shape, moved) : shape
  const back = reverse<Vec2>({ origin: [0, 0], basis: basis.map(([x, y]): Vec2 => [UNIT_PIXELS * x, -UNIT_PIXELS * y]) })
  return back && back.direction
}

/**
 * One frame that fills the window, and what is inside it. Only its own view pans and zooms, with
 * the zoom in pixels per unit. The base vectors of the frames around it still give it its shape.
 */
export function layoutOfMaximized(frames: readonly Frame[], id: string, view: View, size: Size): Layout {
  const byId = new Map(frames.map(frame => [frame.id, frame]))
  const frame = byId.get(id)
  if (!frame) return { size, board: null, frames: [] }
  const shape = shapeOf(byId, frame)
  const outer: Affine<Vec2> = { origin: [size.width / 2, size.height / 2], basis: [[1, 0], [0, -1]] }
  const box = windowBox(size)
  const placed: PlacedFrame = {
    frame, parent: null, level: 0, paper: partOfUsual(view.zoom / frame.view.zoom), zoom: partOfUsual(view.zoom), outer,
    ...placeNow(frame, place({ origin: [0, 0], basis: shape.basis }, view, outer)),
    border: cornersOf(box), box, clip: box,
  }
  const found = [placed]
  addInside(placed, outer, placed.zoom, box, childrenOf(frames), found)
  return { size, board: null, frames: found }
}

/** A frame of the board as large as a picture allows, with the same part of its content as in the frame. */
export const layoutOfFrame = (frames: readonly Frame[], { id, view, bounds: { width, height } }: Frame, fits: Size, size = fits): Layout =>
  layoutOfMaximized(frames, id, { ...view, zoom: view.zoom * Math.min(fits.width / width, fits.height / height) }, size)

export const placedFrame = (layout: Layout, id: string | null) => layout.frames.find(({ frame }) => frame.id === id)

/** True when the point is in the frame and in all frames around it, which cut off what is outside. */
export function isVisibleIn(placed: PlacedFrame, point: Vec2): boolean {
  return isInPolygon(point, placed.border) && (!placed.parent || isVisibleIn(placed.parent, point))
}

/** The frame that is drawn on top at a point of the screen, or null on the board. */
export function frameAt({ frames }: Layout, point: Vec2): PlacedFrame | null {
  for (let index = frames.length - 1; index >= 0; index--) if (isVisibleIn(frames[index], point)) return frames[index]
  return null
}

/** The view after what was at `from` moved to `to`. Null when base vectors on one line leave no way to say how. */
export function panned(view: View, toScreen: Affine<Vec2>, from: Vec2, to: Vec2): View | null {
  const way = reverse(toScreen)?.direction(subtract(to, from))
  return way ? { ...view, x: view.x - way[0], y: view.y - way[1] } : null
}

/** The view after a zoom that keeps the point `at` of the screen where it is. The zoom stays within the limits. */
export function zoomed(view: View, toScreen: Affine<Vec2>, at: Vec2, factor: number, [min, max]: readonly [number, number]): View {
  const zoom = Math.min(max, Math.max(min, view.zoom * factor))
  const center: Vec2 = [view.x, view.y]
  // Without a way back there is no point under the pointer, so the middle stays
  const next = zoomAt({ center, zoom: view.zoom }, reverse(toScreen)?.point(at) ?? center, zoom)
  return { x: next.center[0], y: next.center[1], zoom }
}
