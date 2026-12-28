import type { SceneObject } from '../core/board/scene'
import { clicksOf } from '../core/code/builders'
import { isWhole, paleObject, withPlaces } from '../core/code/placing'
import { chooseTarget, finishBuilding, setBuilding, targetsOf, useBuilding, type Building, type Placing } from './building'
import { holdNew } from './moving'
import { findFrame, useApp } from './state'

/** Puts the object of the open form into the picture. Its code comes after the first picture of the board. */

const now = () => useBuilding.getState().building

/** The places of an object that the user puts down, with the one under the pointer. */
const placesOf = ({ set, next }: Placing) => [...set, ...(next ? [next.at] : [])]

/** The object under the pointer, before anything of it is in the code. */
export function paleOf({ form, placing, frameId }: Building): { frameId: string; object: SceneObject } | null {
  const id = placing?.next?.frameId ?? frameId
  const frame = placing && findFrame(useApp.getState(), id)
  const object = frame && paleObject(form, placesOf(placing), frame)
  return object ? { frameId: id, object } : null
}

/** The frames in which the next click can be. After the first one it is the frame of that. */
export const canPlaceIn = (building: Building, id: string): boolean => building.placing !== null &&
  (building.placing.set.length > 0 ? id === building.frameId : targetsOf(useApp.getState(), building.form).some(frame => frame.id === id && frame.mode === '2d') || id === building.frameId)

/** The pointer is over a place, or over none. */
export function placeAt(next: Placing['next']): void {
  const building = now()
  if (!building?.placing) return
  const placing = { ...building.placing, next }
  // In another frame the numbers can mean something else, so the form gets them with the click
  const frame = next?.frameId === building.frameId ? findFrame(useApp.getState(), building.frameId) : undefined
  setBuilding({ ...building, placing, form: frame ? withPlaces(building.form, placesOf(placing), frame) : building.form })
}

/** The user clicked. The last click adds the object. */
export function putDown(frameId: string, at: readonly number[]): void {
  if (now()?.placing && now()!.frameId !== frameId) chooseTarget({ id: frameId })
  const building = now()
  const frame = building && findFrame(useApp.getState(), building.frameId)
  if (!building?.placing || !frame) return
  const places = [...building.placing.set, at]
  // The same place twice would be nothing
  if (!isWhole(places)) return
  const form = withPlaces(building.form, places, frame)
  if (places.length < clicksOf(form).length) return setBuilding({ ...building, form, placing: { set: places, next: null } })
  const object = paleObject(form, places, frame)
  setBuilding({ ...building, form, placing: { set: places, next: null } })
  if (!finishBuilding()) return setBuilding({ ...building, form, placing: null })
  const added = findFrame(useApp.getState(), frameId)
  if (added && object && 'color' in object && object.color) holdNew(frameId, { ...object, color: object.color.slice(0, 7) } as SceneObject, added.code)
}
