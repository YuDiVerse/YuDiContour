import { dropLines } from '../core/board/drop'
import type { SceneObject } from '../core/board/scene'
import { wayOf } from '../core/code/builders'
import { isWhole, paleObjects, withPlaces } from '../core/code/placing'
import { chooseTarget, clicksIn, finishBuilding, setBuilding, targetsOf, useBuilding, type Building, type Placing } from './building'
import { holdNew } from './moving'
import { findFrame, useApp } from './state'

/** Puts the object of the open form into the picture. Its code comes after the first picture of the board. */

const now = () => useBuilding.getState().building

/** The places of an object that the user puts down, with the one under the pointer. */
const placesOf = ({ set, next }: Placing) => [...set, ...(next ? [next.at] : [])]

/** The object under the pointer, before anything of it is in the code. */
export function paleOf({ form, placing, frameId }: Building): { frameId: string; objects: SceneObject[] } | null {
  const id = placing?.next?.frameId ?? frameId
  const frame = placing && findFrame(useApp.getState(), id)
  if (!frame) return null
  const objects = paleObjects(form, placesOf(placing), frame)
  return { frameId: id, objects: frame.mode === '3d' ? [...objects, ...objects.flatMap(object => dropLines(object, null))] : objects }
}

/** The frames in which the next click can be. After the first one it is the frame of that. */
export const canPlaceIn = (building: Building, id: string): boolean => building.placing !== null &&
  (id === building.frameId || (building.placing.set.length === 0 && targetsOf(useApp.getState(), building.form).some(frame => frame.id === id) && clicksIn(building.form, id).length > 0))

/** The pointer is over a place, or over none. */
export function placeAt(next: Placing['next']): void {
  const building = now()
  if (!building?.placing) return
  const plain = building.placing.plain ?? building.form
  const placing: Placing = { ...building.placing, next, plain }
  // In another frame the numbers can mean something else, so the form gets them with the click
  const frame = next?.frameId === building.frameId ? findFrame(useApp.getState(), building.frameId) : undefined
  setBuilding({ ...building, placing, form: frame ? withPlaces(plain, placesOf(placing), frame) : plain })
}

/** The user clicked. The last click adds the object, or leaves the form open for its words. */
export function putDown(frameId: string, at: readonly number[]): void {
  if (now()?.placing && now()!.frameId !== frameId) chooseTarget({ id: frameId })
  const building = now()
  const frame = building && findFrame(useApp.getState(), building.frameId)
  if (!building?.placing || !frame) return
  const places = [...building.placing.set, at]
  if (!isWhole(building.form, places)) return
  const form = withPlaces(building.form, places, frame)
  if (places.length < clicksIn(form, frameId).length) return setBuilding({ ...building, form, placing: { set: places, next: null } })
  if (wayOf(form).isText) return setBuilding({ ...building, form, placing: null })
  const [object] = paleObjects(form, places, frame)
  setBuilding({ ...building, form, placing: { set: places, next: null } })
  if (!finishBuilding()) return setBuilding({ ...building, form, placing: null })
  const added = findFrame(useApp.getState(), frameId)
  if (added) holdNew(frameId, object.type === 'vector' ? { ...object, color: object.color.slice(0, 7) } : object, added.code)
}
