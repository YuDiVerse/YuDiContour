import { nameOfFrame } from '../code/describe'
import type { Board, Frame } from './schema'

/** What is different between two versions of a board, by the names of the frames. Each list is in the order of the board. */
export interface Difference {
  onlyMine: string[]
  onlyTheirs: string[]
  changed: string[]
  hasOtherName: boolean
  /** Or another setting. */
  hasOtherGrid: boolean
  hasOtherData: boolean
}

/** Where somebody looks is no difference, see `markOf` in `content.ts`. */
const workOf = ({ view: _, camera: __, ...frame }: Frame) => frame

/** Objects are the same when they have the same values, in any order. */
function isSame(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b
  const [mine, theirs] = [a, b] as Record<string, unknown>[]
  const keys = new Set([...Object.keys(mine), ...Object.keys(theirs)])
  return Array.isArray(a) === Array.isArray(b) && [...keys].every(key => isSame(mine[key], theirs[key]))
}

export function compareBoards(mine: Board, theirs: Board): Difference {
  const [{ name, ...grid }, { name: theirName, ...theirGrid }] = [mine.settings, theirs.settings]
  const others = new Map(theirs.frames.map(frame => [frame.id, frame]))
  const [onlyMine, changed]: Frame[][] = [[], []]
  for (const frame of mine.frames) {
    const other = others.get(frame.id)
    others.delete(frame.id)
    if (!other) onlyMine.push(frame)
    else if (!isSame(workOf(frame), workOf(other))) changed.push(frame)
  }
  return {
    onlyMine: onlyMine.map(nameOfFrame), onlyTheirs: [...others.values()].map(nameOfFrame), changed: changed.map(nameOfFrame),
    hasOtherName: name !== theirName, hasOtherGrid: !isSame(grid, theirGrid), hasOtherData: !isSame(mine.data ?? [], theirs.data ?? []),
  }
}
