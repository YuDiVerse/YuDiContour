import { handlesIn, objectAt, type Grabbed } from '../core/board/grab'
import { groundOf, type Ground } from '../core/board/ground'
import { frameAt, type Layout, type PlacedFrame } from '../core/board/layout'
import { coordinatesOfPlace } from '../core/board/coordinates'
import { valuesText } from '../core/board/placeText'
import type { Scene, TextObject } from '../core/board/scene'
import { snapped, type SnapOrder } from '../core/board/snap'
import type { Box } from '../core/math/curve'
import { distance, dot, length, type Vec2 } from '../core/math/vec'
import { selectInSpace } from '../render3d/objectInput'
import { useBuilding } from '../store/building'
import { canPlaceIn, placeAt, putDown } from '../store/placing'
import { dragOf, explain, pick, type Drag } from '../store/dragging'
import { indexOf, useMoving } from '../store/moving'
import { angleUnit, usePreferences } from '../store/preferences'
import { useApp } from '../store/state'
import { useUi } from '../store/ui'

/** What the pointer does with single objects of a frame in the plane: take hold of one, move it, and put a new one down. */

export interface ObjectHost {
  layout(): Layout
  /** Where a text stands on the screen. */
  boxOf(frameId: string, object: TextObject): Box<Vec2> | undefined
  /** Text beside a point, or null for none. `away` is the way to what it shall not cover: the arrow, or a finger. */
  tell(text: string | null, at: Vec2, away?: Vec2): void
}

export interface ObjectGesture {
  move(to: Vec2, isFree: boolean): void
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

const sceneOf = (id: string): Scene => useApp.getState().scenes[id] ?? []

/** The points of the other objects, in the coordinates of the code. */
function pointsOf(scene: Scene, { coordinates }: PlacedFrame['frame'], without: number): Vec2[] {
  const points: Vec2[] = []
  for (const [index, object] of scene.entries()) {
    if (index === without || points.length > MOST_OTHERS || (object.type === 'points' && object.points.length > MOST_OTHERS)) continue
    for (const { at } of handlesIn(object)) {
      const found = coordinatesOfPlace(coordinates, [at[0], at[1]])
      if (found) points.push([found[0], found[1]])
    }
  }
  return points
}

/** One unit has the same length in both directions, and these are at a right angle. */
function isEven({ frame, toScreen: { basis: [i, j] } }: PlacedFrame): boolean {
  const size = length(i)
  return !frame.coordinates && Math.abs(length(j) - size) < 1e-6 * size && Math.abs(dot(i, j)) < 1e-6 * size * size
}

export function createObjectInput(host: ObjectHost) {
  const orderFor = (placed: PlacedFrame, ground: Ground, without: number): Omit<SnapOrder, 'from' | 'isFree'> => ({
    ground, gridStep: placed.frame.gridStep, angleUnit: angleUnit(usePreferences.getState()), others: pointsOf(sceneOf(placed.frame.id), placed.frame, without), hasAngles: isEven(placed),
  })

  /** What is under the pointer in the frame that is on top there. */
  function grabAt(point: Vec2, near: number, onlyHandles = false): { placed: PlacedFrame; grabbed: Grabbed } | null {
    const placed = frameAt(host.layout(), point)
    if (!placed || placed.frame.mode !== '2d') return null
    const grabbed = objectAt(sceneOf(placed.frame.id), placed.toScreen, point, near, object => host.boxOf(placed.frame.id, object), onlyHandles)
    return grabbed && { placed, grabbed }
  }

  const isPicked = ({ frame }: PlacedFrame, { index }: Grabbed) => {
    const { picked } = useMoving.getState()
    return picked?.frameId === frame.id && indexOf(sceneOf(frame.id), picked) === index
  }

  /** Whether the pointer would move something here. */
  function canMoveAt(point: Vec2, near: number): boolean {
    const found = grabAt(point, near, true)
    if (!found || useUi.getState().isViewer) return false
    const { placed: { frame }, grabbed: { index, handle } } = found
    const scene = sceneOf(frame.id)
    const { line, type } = scene[index]
    const which = scene.slice(0, index).filter(one => one.line === line && one.type === type).length
    return !('why' in dragOf({ frameId: frame.id, line, type, which, handle }, scene))
  }

  /** Takes an object in hand. Null when the pointer does something else here. `pan` moves the frame when the object cannot move. */
  function startObject(point: Vec2, near: number, isTouch: boolean, pan: (id: string) => ObjectGesture): ObjectGesture | null {
    const found = grabAt(point, near)
    if (!found) return null
    const { placed, grabbed } = found
    const { frame } = placed
    const scene = sceneOf(frame.id)
    // A finger that wants to pan often lands on a line. It takes hold of the whole only when that is in hand already
    const isPanFirst = isTouch && !grabbed.handle && !isPicked(placed, grabbed)
    pick(frame.id, scene, grabbed)
    const { picked } = useMoving.getState()
    const ground = groundOf(frame.coordinates, placed.toScreen)
    const drag = picked && !isPanFirst && !useUi.getState().isViewer ? dragOf(picked, scene) : null
    const isKnown = handlesIn(scene[grabbed.index]).length > 0
    if (!picked || !drag || !ground || 'why' in drag) {
      const other = pan(frame.id)
      let hasMoved = false
      return {
        ...other,
        move(to, isFree) {
          hasMoved ||= distance(point, to) >= START_PIXELS
          other.move(to, isFree)
        },
        end() {
          other.end()
          if (picked && drag && 'why' in drag && isKnown) explain(drag.why, picked)
        },
      }
    }
    return startDrag(drag, { ...orderFor(placed, ground, grabbed.index), ...(grabbed.handle?.part === 'tip' && { from: otherEnd(scene[grabbed.index], frame) }) }, point, isTouch)
  }

  /** Where the arrow starts. Its direction counts from there. */
  function otherEnd(object: Scene[number], { coordinates }: PlacedFrame['frame']): Vec2 | undefined {
    const start = object.type === 'vector' ? coordinatesOfPlace(coordinates, [object.start[0], object.start[1]]) : null
    return start ? [start[0], start[1]] : undefined
  }

  function startDrag(drag: Drag, order: SnapOrder, from: Vec2, isTouch: boolean): ObjectGesture {
    const { ground } = order
    const start = ground.screenOf(drag.at)
    let hasStarted = false
    return {
      move(to, isFree) {
        hasStarted ||= distance(from, to) >= START_PIXELS
        if (!hasStarted) return
        const lift = isTouch ? LIFT * Math.min(1, distance(from, to) / LIFT_WAY) : 0
        const at = snapped([start[0] + to[0] - from[0], start[1] + to[1] - from[1] - lift], { ...order, isFree })
        if (!at) return
        const shown = drag.to(at)
        say(ground, shown, order.from, isTouch)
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

  /** The coordinates beside the point. A finger is below it, and an arrow comes from its start. */
  function say(ground: Ground, at: readonly number[], from: readonly number[] | undefined, isTouch: boolean) {
    const [here, start] = [ground.screenOf(at), from && ground.screenOf(from)]
    const away: Vec2 = start ? [start[0] - here[0], start[1] - here[1]] : [-1, -1]
    host.tell(valuesText(ground, at, usePreferences.getState().angles), here, isTouch ? [away[0], 1] : away)
  }

  // A new object

  /** The frame in which the next click of a new object can be. */
  function placingAt(point: Vec2): { placed: PlacedFrame; order: SnapOrder } | null {
    const { building } = useBuilding.getState()
    if (!building?.placing) return null
    const layout = host.layout()
    // Everything around it belongs to the frame of the first click, so that an arrow can leave a frame inside it
    const placed = frameAt(layout, point)
    const ground = placed && canPlaceIn(building, placed.frame.id) ? groundOf(placed.frame.coordinates, placed.toScreen) : null
    return placed && ground && { placed, order: { ...orderFor(placed, ground, -1), from: building.placing.set.at(-1) } }
  }

  /** The pale object follows the pointer. False when nothing can be put down here. */
  function hoverPlacing(point: Vec2, isFree: boolean): boolean {
    const found = placingAt(point)
    const at = found && snapped(point, { ...found.order, isFree })
    placeAt(at ? { frameId: found.placed.frame.id, at } : null)
    if (at) say(found.order.ground, at, found.order.from, false)
    return at !== null
  }

  /** A click puts a point down, and so does the end of a pull: the first point where it began and the next where it ends. */
  function startPlacing(point: Vec2, isTouch: boolean, isFreeNow: boolean): ObjectGesture | null {
    const found = placingAt(point)
    if (!found) return null
    let at = snapped(point, { ...found.order, isFree: isFreeNow })
    if (!at) return null
    const id = found.placed.frame.id
    let isPulled = false
    const show = () => {
      placeAt({ frameId: id, at: at! })
      say(found.order.ground, at!, useBuilding.getState().building?.placing?.set.at(-1), isTouch)
    }
    show()
    return {
      move(to, isFree) {
        if (!isPulled && distance(point, to) < 2 * START_PIXELS) return
        const { building } = useBuilding.getState()
        if (!building?.placing) return
        if (!isPulled && building.placing.set.length === 0) putDown(id, at!)
        isPulled = true
        const lift = isTouch ? LIFT * Math.min(1, distance(point, to) / LIFT_WAY) : 0
        const lifted: Vec2 = [to[0], to[1] - lift]
        const next = snapped(lifted, { ...found.order, from: useBuilding.getState().building?.placing?.set.at(-1), isFree })
        if (!next) return
        at = next
        show()
      },
      end() {
        host.tell(null, point)
        putDown(id, at!)
      },
      cancel() {
        host.tell(null, point)
        placeAt(null)
      },
    }
  }

  return { canMoveAt, startObject, hoverPlacing, startPlacing, selectInSpace }
}

/** The points that one can take hold of, for the picture. */
export function handlesNow(): { frameId: string; at: Vec2[]; isHeld: boolean } | null {
  const { picked, held, isMoving } = useMoving.getState()
  if (!picked || useBuilding.getState().building) return null
  const scene = sceneOf(picked.frameId)
  const object = held?.instead ? held.object : scene[indexOf(scene, picked)]
  if (!object) return null
  const all = handlesIn(object)
  // Of many points only the one in hand
  const shown = object.type === 'points' && all.length > 20 ? all.filter(({ handle }) => handle.index === picked.handle?.index) : all
  return { frameId: picked.frameId, at: shown.map(({ at }) => [at[0], at[1]]), isHeld: isMoving }
}

export { paleOf } from '../store/placing'
