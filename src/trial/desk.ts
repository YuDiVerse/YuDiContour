import { insert, moveTo, rowAt, select, selectionOf, START, type Editing } from '../core/formula/edit'
import { drop, partsAt, placesOf, takeFrom, type Place } from '../core/formula/move'
import { atom, isOperator, rowOf, sign, treeOf, type Atom, type Path, type Reading, type Row, type Span } from '../core/formula/row'
import { isSame, type Tree } from '../core/formula/tree'

/** The formula, the pieces that lie beside it, and every step so far. */

export interface Loose { id: number; tree: Tree; /** Its middle, in pixels of the desk. */ x: number; y: number }
export interface Desk { editing: Editing; loose: readonly Loose[] }
export interface Steps {
  desk: Desk
  past: readonly Desk[]
  future: readonly Desk[]
  /** Steps that were taken back: each undo, each time something was deleted, and each piece that was taken again right after it was put down. */
  wrong: number
  /** What the last step has put into the formula by dragging. */
  placed: Tree | null
}

export const startDesk = (row: Row = []): Steps => ({ desk: { editing: { row, cursor: { ...START.cursor, at: row.length, from: row.length } }, loose: [] }, past: [], future: [], wrong: 0, placed: null })

/** How many signs are in it. */
export const sizeOf = (row: Row): number => row.reduce((size, one) => size + 1 + one.rows.reduce((inside, each) => inside + sizeOf(each), 0), 0)

export type Action =
  /** `isRemoving`: when something is gone afterwards, it was a wrong step. */
  | { does: 'edit'; to: Editing; isRemoving?: boolean }
  | { does: 'lay'; desk: Desk; drag?: Drag; isPlaced?: boolean }
  | { does: 'undo' }
  | { does: 'redo' }

export function reduce(steps: Steps, action: Action): Steps {
  const { desk, past, future, wrong, placed } = steps
  if (action.does === 'undo') return past.length === 0 ? steps : { desk: past[past.length - 1], past: past.slice(0, -1), future: [desk, ...future], wrong: wrong + 1, placed: null }
  if (action.does === 'redo') return future.length === 0 ? steps : { desk: future[0], past: [...past, desk], future: future.slice(1), wrong, placed: null }
  const next: Desk = action.does === 'edit' ? { ...desk, editing: action.to } : action.desk
  // Only the cursor moved
  if (next.editing.row === desk.editing.row && next.loose === desk.loose) return { ...steps, desk: next }
  const { drag = null, isPlaced = false } = action.does === 'lay' ? action : {}
  const isWrong = action.does === 'edit' ? action.isRemoving && sizeOf(next.editing.row) < sizeOf(desk.editing.row) : drag?.from && placed && isSame(drag.piece, placed)
  return { desk: next, past: [...past, desk], future: [], wrong: wrong + (isWrong ? 1 : 0), placed: drag && isPlaced ? drag.piece : null }
}

const sameSpan = (one: Span | undefined, other: Span | null) => one !== undefined && other !== null && one.from === other.from && one.to === other.to && JSON.stringify(one.path) === JSON.stringify(other.path)

/** The part of the formula that is selected, when the selection is one. */
function selectedPart(editing: Editing, reading: Reading): Tree | null {
  const selection = selectionOf(editing)
  // The part around another one comes later: sin²(x) and not the sin(x) in it
  return [...reading.spans].reverse().find(([, span]) => sameSpan(span, selection))?.[0] ?? null
}

/** What a drag from a sign takes: the selected part when the sign is in it, and otherwise the whole term. */
export function dragged(editing: Editing, reading: Reading, path: Path, at: number): Tree | null {
  const parts = partsAt(reading, path, at)
  const selected = selectedPart(editing, reading)
  if (selected && parts.includes(selected)) return selected
  return parts.find((_, index) => parts[index + 1]?.kind !== 'product') ?? null
}

/** The part around the selected one, the smallest at the first time, and null after the whole formula. */
export function widened(editing: Editing, reading: Reading, path: Path, at: number): Editing | null {
  const parts = partsAt(reading, path, at)
  const selected = selectedPart(editing, reading)
  const next = parts[selected ? parts.indexOf(selected) + 1 : 0]
  const span = next && reading.spans.get(next)
  return span ? select(editing, span) : null
}

/** Where a part is, with the plus or minus before it. */
export function withSign({ spans, signs }: Reading, part: Tree): Span {
  const span = spans.get(part)!
  const sign = signs.find(({ term }) => term === part)
  return sign ? { ...span, from: sign.at } : span
}

/** A piece on its way. */
export interface Drag {
  piece: Tree
  /** Where it was in the formula, or null for a loose one. */
  from: Tree | null
  /** The formula without it. */
  rest: Tree
  places: readonly Place[]
  /** The loose piece that it was. */
  id: number | null
}

export function dragPart(reading: Reading, part: Tree): Drag {
  const { rest, piece } = takeFrom(reading, part)
  return { piece, from: part, rest: rest.tree, places: placesOf(rest, piece), id: null }
}
export const dragLoose = (reading: Reading, { id, tree }: Loose): Drag => ({ piece: tree, from: null, rest: reading.tree, places: placesOf(reading, tree), id })

export const rowWith = ({ rest, piece }: Drag, place: Place): Row => rowOf(drop(rest, place, piece))

let lastId = 0
/** The desk after a piece was put down: into the formula, or beside it. */
export function putDown(desk: Desk, drag: Drag, place: Place | null, x: number, y: number): Desk {
  // Back where it was, so nothing happened
  if (place && drag.from && isSame(drop(drag.rest, place, drag.piece), treeOf(desk.editing.row).tree)) return desk
  const others = drag.id === null ? desk.loose : desk.loose.filter(({ id }) => id !== drag.id)
  const row = place ? rowWith(drag, place) : drag.from ? rowOf(drag.rest) : desk.editing.row
  return {
    editing: row === desk.editing.row ? desk.editing : { row, cursor: { path: [], at: row.length, from: row.length } },
    loose: place ? others : [...others, { id: drag.id ?? ++lastId, tree: drag.piece, x, y }],
  }
}

/** The way without a drag: what is selected goes beside the formula. */
export function layAside(desk: Desk, x: number, y: number): Desk | null {
  const { editing } = desk
  const span = selectionOf(editing)
  if (!span) return null
  const reading = treeOf(editing.row)
  const part = selectedPart(editing, reading)
  if (part) return putDown(desk, dragPart(reading, part), null, x, y)
  const tree = treeOf(rowAt(editing.row, span.path).slice(span.from, span.to)).tree
  return { editing: insert(editing, []), loose: [...desk.loose, { id: ++lastId, tree, x, y }] }
}

/** And back: a loose piece goes to the cursor. */
export function putAtCursor(desk: Desk, { id, tree }: Loose): Desk {
  const { editing } = desk
  const { path, at, from } = editing.cursor
  const here = rowAt(editing.row, path)
  const [before, next] = [here[Math.min(at, from) - 1], here[Math.max(at, from)]]
  const atoms = needsBrackets(tree, before, next) ? [atom('brackets', [rowOf(tree)])] : rowOf(tree)
  // Without a dot 2 and 3 would be 23
  const dotBefore = isDigit(atoms[0]) && before && !isOperator(before) && before.kind !== 'function' ? [sign('*')] : []
  const dotAfter = isDigit(next) ? [sign('*')] : []
  const put = insert(editing, [...dotBefore, ...atoms, ...dotAfter])
  return { editing: moveTo(put, path, put.cursor.at - dotAfter.length), loose: desk.loose.filter(one => one.id !== id) }
}

const isDigit = (one: Atom | undefined) => one?.kind === 'sign' && /^[\d.]$/.test(one.text)

/** Whether a piece would mean something else between these two signs. */
function needsBrackets(tree: Tree, before: Atom | undefined, next: Atom | undefined): boolean {
  if (next?.kind === 'power' && ['product', 'power', 'function', 'fraction', 'integral', 'total'].includes(tree.kind)) return true
  if (tree.kind !== 'sum' && tree.kind !== 'relation') return false
  const isBound = (one: Atom | undefined) => one !== undefined && (!isOperator(one) || one.text === '*')
  const isPlusMinus = (one: Atom | undefined) => one?.text === '+' || one?.text === '-'
  if (isBound(next)) return true
  if (tree.kind === 'relation') return isBound(before) || isPlusMinus(before) || isPlusMinus(next)
  // A term with its minus fits behind another term, but not behind a sign
  if (tree.signs![0] === '-' && (isPlusMinus(before) || before?.text === '*' || before?.kind === 'function')) return true
  return tree.parts.length > 1 && (isBound(before) || before?.text === '-')
}

const ROWS: Readonly<Record<string, readonly string[]>> = {
  fraction: ['in the top of the fraction', 'in the bottom of the fraction'], power: ['in the exponent'], root: ['under the root', 'at the number of the root'], brackets: ['in the brackets'], bars: ['in the absolute value'],
  integral: ['in what is integrated', 'at the variable of the integral', 'at the lower limit', 'at the upper limit'], total: ['in what is added up', 'at the variable of the sum', 'at the first value', 'at the last value'],
}
const spoken = (row: Row, index: number) => {
  const one = row[index]
  return one.text || one.kind
}

/** Where the cursor is, for a screen reader. */
export function placeText(editing: Editing): string {
  const { row, cursor: { path, at } } = editing
  const here = rowAt(row, path)
  const selection = selectionOf(editing)
  const owner = path.length > 0 ? rowAt(row, path.slice(0, -1))[path[path.length - 1][0]] : null
  const which = path.at(-1)?.[1] ?? 0
  const room = !owner ? '' : owner.kind === 'matrix' ? `in row ${Math.floor(which / owner.columns!) + 1}, column ${(which % owner.columns!) + 1}` : ROWS[owner.kind]?.[which] ?? ''
  const beside = selection ? `${here.slice(selection.from, selection.to).map((_, index) => spoken(here, selection.from + index)).join(' ')} selected` : here.length === 0 ? 'empty place' : at === 0 ? `before ${spoken(here, 0)}` : `after ${spoken(here, at - 1)}`
  return room ? `${beside}, ${room}` : beside
}
