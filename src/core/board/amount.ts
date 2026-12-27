import { LIMITS } from './limits'
import { formulaLength, pointCount, type Scene } from './scene'

/** How much the frames of a board draw together. A shared board has the same limit, so everything that one can draw can be shared. */
export interface Amount { objects: number; points: number; formulas: number }

export function amountOf(scenes: readonly Scene[]): Amount {
  const all = { objects: 0, points: 0, formulas: 0 }
  for (const scene of scenes) {
    all.objects += scene.length
    for (const object of scene) {
      all.points += pointCount(object)
      all.formulas += formulaLength(object)
    }
  }
  return all
}

const MOST: { readonly [Part in keyof Amount]: readonly [most: number, name: string] } = {
  objects: [LIMITS.objectsPerBoard, 'objects'], points: [LIMITS.pointsPerBoard, 'points'], formulas: [LIMITS.formulaCharacters, 'characters in formulas'],
}
const PARTS = Object.keys(MOST) as (keyof Amount)[]

export const isWithinBoard = (amount: Amount) => PARTS.every(part => amount[part] <= MOST[part][0])

/** Why a frame cannot draw `next` in place of `before` beside the others, or null. Drawing less than before is always possible. */
export function whyTooMuch(others: readonly Scene[], next: Scene, before: Scene): string | null {
  const [rest, now, old] = [amountOf(others), amountOf([next]), amountOf([before])]
  const part = PARTS.find(one => rest[one] + now[one] > MOST[one][0] && now[one] > old[one])
  if (!part) return null
  const [most, name] = MOST[part]
  const text = (value: number) => value.toLocaleString('en')
  return `All frames of a board together can draw ${text(most)} ${name}, and with this it would be ${text(rest[part] + now[part])}. Draw less here or in another frame, or delete one`
}
