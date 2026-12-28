import { coordinatesOf, groundInSpace, groundOf, type Ground, type Sight } from '../core/board/ground'
import { handlesIn, isCloud, objectAt, objectInSpace, type Grabbed } from '../core/board/grab'
import { frameAt, placedFrame, placeFor, type Layout, type PlacedFrame } from '../core/board/layout'
import { isKept } from '../core/board/moved'
import { pickInSpace } from '../core/board/pick'
import { valuesText } from '../core/board/placeText'
import type { Scene, TextObject } from '../core/board/scene'
import type { Frame } from '../core/board/schema'
import { snapped, type SnapOrder } from '../core/board/snap'
import { placeInSpace, type SpaceFrame } from '../core/board/space'
import { apply, type Affine } from '../core/math/affine'
import type { Box } from '../core/math/curve'
import { distance, dot, length, type Vec, type Vec2 } from '../core/math/vec'
import { clicksOf } from '../core/code/builders'
import { inPicture } from '../render3d/input'
import type { ScreenSpace } from '../render3d/screen'
import { select } from '../store/actions'
import { useBuilding } from '../store/building'
import { canPlaceIn, placeAt, putDown } from '../store/placing'
import { dragOf, explain, pick, type Drag } from '../store/dragging'
import { indexOf, sceneNow, shownScenes, useMoving } from '../store/moving'
import { usePlaying } from '../store/clock'
import { isElsewhere as isPlaying, scenesAt } from '../store/playing'
import { angleUnit, usePreferences } from '../store/preferences'
import { atMoment } from '../store/shown'
import { useApp } from '../store/state'
import { useUi } from '../store/ui'

/** What the pointer does with single objects of a frame: take hold of one, move it, and put a new one down. */

export interface ObjectHost {
  layout(): Layout
  /** The picture of a 3D frame. */
  space(placed: PlacedFrame): ScreenSpace
  /** Where a text stands on the screen. For one in space `frameId` is the frame with the camera. */
  boxOf(frameId: string, object: TextObject): Box<Vec2> | undefined
  /** Text beside a point, or null for none. `away` is the way to what it shall not cover: the arrow, or a finger. */
  tell(text: string | null, at: Vec2, away?: Vec2): void
}

/** The keys that are down while the pointer moves. */
export interface Held {
  /** Alt: nothing pulls the point. */
  isFree: boolean
  /** Shift: in space it moves up and down. */
  isUp: boolean
}

export interface ObjectGesture {
  move(to: Vec2, held: Held): void
  end(): void
  cancel(): void
}

/** How far above a finger the point lies that it moves. The middle of a finger is below its tip. */
const LIFT = 20
/** The point rises over this way, so that it does not jump. */
const LIFT_WAY = 15
/** The pointer has to move this far before anything moves. */
const START_PIXELS = 3
/** So many points of other objects pull at most. */
const MOST_OTHERS = 2000

/** A frame as it lies on the screen, in the plane or in space. */
interface Site {
  frame: Frame
  isInSpace: boolean
  /** Its axes are at a right angle and have the same unit, so a direction means what one sees. */
  isEven: boolean
  /** An animation of the space has left this object where it was. */
  stays: boolean
  /** In space the point moves in the plane of the floor through `through`, or up and down from there. */
  ground(through: readonly number[], isUp: boolean): Ground | null
}

function flatSite(placed: PlacedFrame, stays = false): Site {
  const { frame } = placed
  const toScreen = stays ? placed.still ?? placed.toScreen : placed.toScreen
  const ground = groundOf(frame.coordinates, toScreen)
  const [i, j] = toScreen.basis
  const size = length(i)
  const isEven = !frame.coordinates && Math.abs(length(j) - size) < 1e-6 * size && Math.abs(dot(i, j)) < 1e-6 * size * size
  return { frame, isInSpace: false, isEven, stays, ground: () => ground }
}

const siteInSpace = ({ frame, toWorld, still }: SpaceFrame, { camera, corner }: Omit<Sight, 'toWorld'>, stays = false): Site =>
  ({ frame, isInSpace: true, isEven: false, stays, ground: (through, isUp) => groundInSpace(frame.coordinates, { toWorld: stays ? still ?? toWorld : toWorld, camera, corner }, through, isUp) })

/** The points of the other objects, in the coordinates of the code. */
function pointsOf({ frame: { id, coordinates }, isInSpace }: Site, without: number): number[][] {
  const points: number[][] = []
  for (const [index, object] of sceneNow(id).entries()) {
    if (index === without || points.length > MOST_OTHERS || (object.type === 'points' && object.points.length > MOST_OTHERS)) continue
    for (const { at } of handlesIn(object)) {
      const found = coordinatesOf(coordinates, isInSpace ? [at[0], at[1], at[2] ?? 0] : at)
      if (found) points.push([...found])
    }
  }
  return points
}

/** In the form for animations one takes hold of a thing where the last step has brought it, also while that is still played. */
const isElsewhere = (id: string) => useUi.getState().form !== 'animate' && isPlaying(id)

export function createObjectInput(host: ObjectHost) {
  const orderFor = (site: Site, without: number): Omit<SnapOrder, 'ground' | 'from' | 'isFree'> => ({
    gridStep: site.frame.gridStep, angleUnit: angleUnit(usePreferences.getState()), others: pointsOf(site, without), hasAngles: site.isEven,
  })

  /** The same frame where it lies now, because the wheel and the keys move the view during a drag too. */
  function siteNow({ frame: { id }, stays }: Site): Site | null {
    const layout = host.layout()
    const flat = placedFrame(layout, id)
    if (flat?.frame.mode === '2d') return flatSite(flat, stays)
    for (const placed of layout.frames) {
      if (placed.frame.mode !== '3d') continue
      const space = host.space(placed)
      const found = space.frames.find(({ frame }) => frame.id === id)
      if (found) return siteInSpace(found, space, stays)
    }
    return null
  }

  /** What is under the pointer in the frame that is on top there. */
  function grabAt(point: Vec2, near: number, onlyHandles = false): { site: Site; grabbed: Grabbed } | null {
    const placed = frameAt(host.layout(), point)
    if (!placed) return null
    const { id, mode } = placed.frame
    if (mode === '3d') {
      const space = host.space(placed)
      if (space.frames.some(({ frame }) => isElsewhere(frame.id))) return null
      const boxOf = (object: TextObject) => {
        const box = host.boxOf(id, object)
        return box && { min: inPicture(space, box.min), max: inPicture(space, box.max) }
      }
      const { held } = useMoving.getState()
      const scenes = shownScenes(useApp.getState().scenes, { held: held?.instead ? held : null }, null)
      const found = objectInSpace(space.frames, scenes, space.camera, inPicture(space, point), near, boxOf, onlyHandles)
      return found && { site: siteInSpace(found.frame, space, isKept(scenes[found.frame.frame.id][found.grabbed.index])), grabbed: found.grabbed }
    }
    if (isElsewhere(id)) return null
    const grabbed = objectAt(sceneNow(id), placed.toScreen, point, near, object => host.boxOf(id, object), onlyHandles, placed.still)
    return grabbed && { site: flatSite(placed, isKept(sceneNow(id)[grabbed.index])), grabbed }
  }

  const isPicked = ({ frame }: Site, { index }: Grabbed) => {
    const { picked } = useMoving.getState()
    return picked?.frameId === frame.id && indexOf(sceneNow(frame.id), picked) === index
  }

  /** Whether the pointer would move something here. */
  function canMoveAt(point: Vec2, near: number): boolean {
    const found = grabAt(point, near, true)
    if (!found) return false
    const { site: { frame }, grabbed: { index, handle } } = found
    const scene = sceneNow(frame.id)
    const { line, type } = scene[index]
    const which = scene.slice(0, index).filter(one => one.line === line && one.type === type).length
    return !('why' in dragOf({ frameId: frame.id, line, type, which, handle }, scene))
  }

  /**
   * Takes an object in hand. Null when the pointer does something else here. `look` moves the view when the object cannot move,
   * and gets the id of the frame.
   */
  function startObject(point: Vec2, near: number, isTouch: boolean, look: (id: string) => ObjectGesture): ObjectGesture | null {
    const found = grabAt(point, near)
    if (!found) return null
    const { site, grabbed } = found
    const { frame } = site
    const scene = sceneNow(frame.id)
    // A finger that wants to look around often lands on a line. It takes hold of the whole only when that is in hand already
    const isLookFirst = isTouch && !grabbed.handle && !isPicked(site, grabbed)
    pick(frame.id, scene, grabbed)
    const { picked } = useMoving.getState()
    const drag = picked && !isLookFirst ? dragOf(picked, scene) : null
    const isKnown = handlesIn(scene[grabbed.index]).length > 0 && !useUi.getState().isViewer
    if (!picked || !drag || 'why' in drag || !site.ground(drag.at, false)) {
      const other = look(frame.id)
      let hasMoved = false
      return {
        ...other,
        move(to, held) {
          hasMoved ||= distance(point, to) >= START_PIXELS
          other.move(to, held)
        },
        end() {
          other.end()
          if (picked && drag && 'why' in drag && isKnown) explain(drag.why, picked)
        },
      }
    }
    return startDrag(drag, site, { ...orderFor(site, grabbed.index), ...(grabbed.handle?.part === 'tip' && { from: otherEnd(scene[grabbed.index], site) }) }, point, isTouch)
  }

  /** Where the arrow starts. Its direction counts from there. */
  function otherEnd(object: Scene[number], { frame: { coordinates } }: Site): number[] | undefined {
    const start = object.type === 'vector' ? coordinatesOf(coordinates, object.start) : null
    return start ? [...start] : undefined
  }

  /** Whether Shift, or its button on a touch screen, moves it up and down. */
  const goesUp = (site: Site, { isUp }: Held) => site.isInSpace && isUp !== useMoving.getState().isUp

  function startDrag(drag: Drag, site: Site, order: Omit<SnapOrder, 'ground'>, from: Vec2, isTouch: boolean): ObjectGesture {
    let through = drag.at
    let isUp = goesUp(site, { isFree: false, isUp: false })
    let ground = site.ground(through, isUp)!
    let hasStarted = false
    /** From the finger or the mouse to the point. */
    const start = ground.screenOf(through)
    let away: Vec2 = [start[0] - from[0], start[1] - from[1]]
    let last = from
    return {
      move(to, held) {
        hasStarted ||= distance(from, to) >= START_PIXELS
        if (!hasStarted) return
        const next = siteNow(site)?.ground(through, goesUp(site, held))
        if (!next) return
        ground = next
        if (goesUp(site, held) !== isUp) {
          isUp = !isUp
          const here = ground.screenOf(through)
          away = [here[0] - last[0], here[1] - last[1]]
        }
        last = lifted(to, from, isTouch)
        const at = snapped([last[0] + away[0], last[1] + away[1]], { ...order, ground, isFree: held.isFree })
        if (!at) return
        through = drag.to(at)
        say(ground, through, order.from, isTouch)
      },
      end() {
        host.tell(null, from)
        if (hasStarted) drag.end()
        else drag.cancel()
      },
      cancel() {
        host.tell(null, from)
        drag.cancel()
      },
    }
  }

  const lifted = (to: Vec2, from: Vec2, isTouch: boolean): Vec2 => (isTouch ? [to[0], to[1] - LIFT * Math.min(1, distance(from, to) / LIFT_WAY)] : to)

  /** The coordinates beside the point. A finger is below it, and an arrow comes from its start. */
  function say(ground: Ground, at: readonly number[], from: readonly number[] | undefined, isTouch: boolean) {
    const [here, start] = [ground.screenOf(at), from && ground.screenOf(from)]
    const away: Vec2 = start ? [start[0] - here[0], start[1] - here[1]] : [-1, -1]
    host.tell(valuesText(ground, at, usePreferences.getState().angles), here, isTouch ? [away[0], 1] : away)
  }

  // A new object

  const placing = () => useBuilding.getState().building?.placing ?? null

  /** The frame in which the next click of a new object can be. */
  function siteForNew(point: Vec2): Site | null {
    const { building } = useBuilding.getState()
    const placed = building?.placing ? frameAt(host.layout(), point) : null
    if (!building || !placed) return null
    if (placed.frame.mode === '2d') return canPlaceIn(building, placed.frame.id) ? flatSite(placed) : null
    // The frame of the first click, the one in hand or the one with the camera
    const space = host.space(placed)
    const found = [building.frameId, useApp.getState().selectedId, placed.frame.id].flatMap(id => space.frames.filter(({ frame }) => frame.id === id && canPlaceIn(building, frame.id)))
    return found.length > 0 ? siteInSpace(found[0], space) : null
  }

  /** The next place at a point of the screen. In space it lies in the plane of the one before. */
  function nextAt(site: Site, point: Vec2, order: Omit<SnapOrder, 'ground' | 'from'>, held: Held): { ground: Ground; at: number[]; from: readonly number[] | undefined } | null {
    const { set, next } = placing()!
    const from = set.at(-1)
    const ground = site.ground((next?.frameId === site.frame.id ? next.at : from) ?? [0, 0, 0], goesUp(site, held))
    const at = ground && snapped(point, { ...order, ground, from, isFree: held.isFree })
    return at && { ground, at, from }
  }

  /** The pale object follows the pointer. False when nothing can be put down here. */
  function hoverPlacing(point: Vec2, held: Held): boolean {
    const site = siteForNew(point)
    const found = site && nextAt(site, point, orderFor(site, -1), held)
    placeAt(found ? { frameId: site.frame.id, at: found.at } : null)
    if (found) say(found.ground, found.at, found.from, false)
    return found !== null
  }

  /** A click puts a point down, and so does the end of a pull: the first point of an arrow where it began, and the next where it ends. */
  function startPlacing(point: Vec2, isTouch: boolean, held: Held): ObjectGesture | null {
    const site = siteForNew(point)
    if (!site) return null
    const { frame } = site
    const order = orderFor(site, -1)
    const first = nextAt(site, point, order, held)
    if (!first) return null
    let last = first
    let isPulled = false
    const show = () => {
      placeAt({ frameId: frame.id, at: last.at })
      say(last.ground, last.at, placing()?.set.at(-1), isTouch)
    }
    show()
    return {
      move(to, held) {
        if (!isPulled && distance(point, to) < 2 * START_PIXELS) return
        const { building } = useBuilding.getState()
        if (!building?.placing) return
        if (!isPulled && building.placing.set.length === 0 && building.form.builder === 'vector' && clicksOf(building.form, frame).length > 1) putDown(frame.id, last.at)
        isPulled = true
        const here = siteNow(site)
        const next = here && placing() && nextAt(here, lifted(to, point, isTouch), order, held)
        if (!next) return
        last = next
        show()
      },
      end() {
        host.tell(null, point)
        putDown(frame.id, last.at)
      },
      cancel() {
        host.tell(null, point)
        placeAt(null)
      },
    }
  }

  /** A click on a 3D frame, where nothing was in the way that can be moved. */
  function selectInSpace(space: ScreenSpace, at: Vec2) {
    const state = useApp.getState()
    const scenes = scenesAt(state, usePlaying.getState().time, '#808080', atMoment(state).history.board.frames)
    const { frame, object } = pickInSpace(space.frames, scenes, space.camera, inPicture(space, at))
    if (object === null || isElsewhere(frame)) select(frame)
    else pick(frame, scenes[frame], { index: object, handle: null })
  }

  return { canMoveAt, startObject, hoverPlacing, startPlacing, leave: () => placeAt(null), selectInSpace }
}

/** The points of the object in hand that one can take hold of, on the screen. */
export function handlesNow({ frames }: Layout, spaces: readonly ScreenSpace[]): { placed: PlacedFrame; at: Vec2[]; isHeld: boolean } | null {
  const { picked, isMoving } = useMoving.getState()
  if (!picked || useBuilding.getState().building) return null
  const scene = sceneNow(picked.frameId)
  const object = scene[indexOf(scene, picked)]
  // Nothing of a large cloud can be moved, and this runs for every picture
  if (!object || isCloud(object)) return null
  const all = handlesIn(object)
  // Of many points only the one in hand
  const shown = (object.type === 'points' && all.length > 20 ? all.filter(({ handle }) => handle.index === picked.handle?.index) : all).map(({ at }) => at)
  const flat = frames.find(({ frame }) => frame.id === picked.frameId && frame.mode === '2d')
  if (flat) return { placed: flat, at: shown.map(at => apply(placeFor(flat, object), [at[0], at[1]])), isHeld: isMoving }
  for (const { placed, frames: inside, camera, corner } of spaces) {
    const one = inside.find(({ frame }) => frame.id === picked.frameId)
    if (one) return { placed, at: shown.flatMap(at => onScreen(placeInSpace(one, object), camera, corner, at)), isHeld: isMoving }
  }
  return null
}

function onScreen(toWorld: Affine<[number, number, number]>, camera: Sight['camera'], corner: Vec2, at: Vec): Vec2[] {
  const seen = camera.project(apply(toWorld, [at[0], at[1], at[2] ?? 0]))
  return seen ? [[seen.x + corner[0], seen.y + corner[1]]] : []
}

export { paleOf } from '../store/placing'
export { clickDraft, hoverDraft } from '../render3d/draftInput'
