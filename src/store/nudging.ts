import { anglesOf } from '../core/board/coordinates'
import { valuesText } from '../core/board/placeText'
import type { Scene } from '../core/board/scene'
import type { Frame } from '../core/board/schema'
import { stepped } from '../core/board/snap'
import { axisNames } from '../core/code/axes'
import { useBuilding } from './building'
import { dragOf, explain, pickNext, type Drag } from './dragging'
import { lookBy } from './looking'
import { forget, indexOf, sceneNow, useMoving, type Picked } from './moving'
import { placeAt, putDown } from './placing'
import { usePreferences } from './preferences'
import { coordinatesHere } from './shown'
import { findFrame, useApp } from './state'
import { useUi } from './ui'

/** The arrow keys move the object in hand, or a new one. All presses until Enter are one step of undo. */

const { getState, setState } = useMoving

/** What the keys move now. */
let keyed: { picked: Picked; drag: Drag; at: readonly number[]; code: string } | null = null

const say = (text: string, isQuiet = false) => setState({ says: { text, isQuiet } })

const axesIn = (coordinates: Frame['coordinates']) => ({
  angles: coordinates ? anglesOf(coordinates) : [],
  logs: coordinates?.type === 'logarithmic' && !coordinates.straight ? [coordinates.x ? coordinates.base : null, coordinates.y ? coordinates.base : null] : [null, null, null],
})
const axesOf = (frame: Frame) => axesIn(coordinatesHere(useApp.getState(), frame))
const textOf = (frame: Frame, at: readonly number[]) => valuesText({ names: frame.coordinates ? axisNames(frame).shown : [], angles: axesOf(frame).angles }, at, usePreferences.getState().angles)

function nameOf({ handle, type }: Picked): string {
  switch (handle?.part) {
    case 'tip': return 'The tip'
    case 'point': return `Point ${handle.index + 1}`
    case 'column': return `Column ${handle.index + 1}`
    default: return type === 'vector' ? 'The whole arrow' : 'It'
  }
}

/** Right and up change the first and the second coordinate, and in space Shift takes the third one. */
function next(frame: Frame, at: readonly number[], [x, y]: readonly [number, number], isUp: boolean, count = 1): number[] | null {
  const axis = x !== 0 ? 0 : frame.mode === '3d' && isUp !== getState().isUp ? 2 : 1
  if (axis >= at.length) return null
  const way = x + y > 0 ? 1 : -1
  let value = at[axis]
  for (let step = 0; step < count; step++) value = stepped(value, axis, way, { ground: axesOf(frame), gridStep: frame.gridStep })
  return at.map((old, index) => (index === axis ? value : old))
}

const LOOK_PIXELS = 60
/** A slider can have larger steps than the grid. */
const MOST_STEPS = 50

export function pressArrow(way: readonly [number, number], isUp: boolean): void {
  const { building } = useBuilding.getState()
  if (building?.placing) return moveNew(way, isUp)
  const { picked } = getState()
  const state = useApp.getState()
  const frame = picked && findFrame(state, picked.frameId)
  if (!frame) return
  if (!keyed) {
    const drag = dragOf(picked, sceneNow(frame.id))
    if ('why' in drag) {
      // A visitor cannot change the line, so there the keys look around as they do without an object
      if (useUi.getState().isViewer) return lookBy(LOOK_PIXELS * way[0], LOOK_PIXELS * way[1], true)
      return explain(drag.why, picked)
    }
    keyed = { picked, drag, at: drag.at, code: frame.code }
  }
  const before = keyed.at
  for (let count = 1; count <= MOST_STEPS; count++) {
    const wanted = next(frame, before, way, isUp, count)
    if (!wanted) break
    keyed.at = keyed.drag.to(wanted)
    if (keyed.at.some((value, axis) => value !== before[axis])) break
  }
  say(`${nameOf(picked)} is at ${textOf(frame, keyed.at)}. Enter puts it there, and Esc puts it back.`)
}

function moveNew(way: readonly [number, number], isUp: boolean) {
  const { frameId, placing } = useBuilding.getState().building!
  const frame = findFrame(useApp.getState(), frameId)
  if (!frame || !placing) return
  const origin = frame.mode === '3d' ? [0, 0, 0] : axesOf(frame).logs.slice(0, 2).map(base => (base === null ? 0 : 1))
  const at = next(frame, placing.next?.at ?? placing.set.at(-1) ?? origin, way, isUp)
  if (!at) return
  placeAt({ frameId, at })
  say(`${textOf(frame, at)}. Enter puts it there.`)
}

/** Puts down what the keys have moved. Without that it takes the next point of the object. */
export function pressEnter(): void {
  const { building } = useBuilding.getState()
  if (building?.placing) {
    const { next: found } = building.placing
    if (found) putDown(found.frameId, found.at)
    return setState({ says: null })
  }
  if (settle()) return
  const { picked } = getState()
  const scene = picked ? useApp.getState().scenes[picked.frameId] : undefined
  const object = scene?.filter(({ line, type }) => line === picked!.line && type === picked!.type)[picked!.which]
  if (object) takeNext(picked!.frameId, object)
}

/** Takes an object of the list in hand, and then each of its points. What the keys have moved is put down first. */
export function takeNext(frameId: string, object: Scene[number]): void {
  const scene = useApp.getState().scenes[frameId] ?? []
  const isMine = keyed?.picked.frameId === frameId && indexOf(scene, keyed.picked) === scene.indexOf(object)
  if (settle() && isMine) return
  pickNext(frameId, scene, object)
  const { picked } = getState()
  if (picked) say(`${nameOf(picked)} is in hand. The arrow keys move it, and Enter takes the next point.`, true)
}

/** Ends what the keys have moved. False when there was nothing. */
function settle(): boolean {
  if (!keyed) return false
  const { drag } = keyed
  keyed = null
  drag.end()
  setState({ says: null })
  return true
}

/** Everything is as it was before the first press. */
export function putBack(): void {
  const drag = keyed?.drag
  keyed = null
  drag?.cancel()
  setState({ says: null })
}

/** Whatever else the user does, the object stays where the keys have moved it. */
useMoving.subscribe(({ picked }) => { if (keyed && picked !== keyed.picked) settle() })
useBuilding.subscribe(({ building }, before) => {
  if (building) settle()
  // What the keys said is over with a click, and when the form closes
  if (before.building?.placing && building?.placing !== before.building.placing && getState().says) setState({ says: null })
})
/** The code changed in another way, such as by deleting a line, and then the object can be another one. */
useApp.subscribe(state => {
  if (!keyed || findFrame(state, keyed.picked.frameId)?.code === keyed.code) return
  putBack()
  forget()
})
