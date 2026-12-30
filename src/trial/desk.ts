import { insert, moveTo, rowAt, select, selectionOf, START, type Editing } from '../core/formula/edit'
import { drop, partsAt, placesOf, take, takeDigit, type Place } from '../core/formula/move'
import { atom, isOperator, rowOf, sign, treeOf, type Atom, type Path, type Reading, type Row, type Span } from '../core/formula/row'
import { isSame, wayTo, type Tree } from '../core/formula/tree'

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
  const isWrong = action.does === 'edit' ? action.isRemoving && sizeOf(next.editing.row) < sizeOf(desk.editing.row) : drag?.isFromFormula && placed && isSame(drag.piece, placed)
  return { desk: next, past: [...past, desk], future: [], wrong: wrong + (isWrong ? 1 : 0), placed: drag && isPlaced ? drag.piece : null }
}

const sameSpan = (one: Span | undefined, other: Span | null) => one !== undefined && other !== null && one.from === other.from && one.to === other.to && JSON.stringify(one.path) === JSON.stringify(other.path)

/** The part of the formula that is selected, when the selection is one. */
function selectedPart(editing: Editing, reading: Reading): Tree | null {
  const selection = selectionOf(editing)
  // The part around another one comes later: sin²(x) and not the sin(x) in it
  return [...reading.spans].reverse().find(([, span]) => sameSpan(span, selection))?.[0] ?? null
}

/** What the hand takes: a part, or one digit of a number. */
export interface Grab { part: Tree; digit: number | null; /** With the plus or minus before it. */ span: Span }

/** A drag takes the selected part when the sign is in it, and otherwise as little as there is: one letter, one digit. */
export function grabbed(editing: Editing, reading: Reading, path: Path, at: number): Grab | null {
  const parts = partsAt(reading, path, at)
  const selected = selectedPart(editing, reading)
  const part = selected && parts.includes(selected) ? selected : parts[0]
  if (!part) return null
  if (part !== selected && part.kind === 'number' && part.text!.length > 1) {
    const span = reading.spans.get(part)!
    const digit = span.path.length === path.length ? at - span.from : at
    // The plus before it, brackets around it and its point take all of it
    const left = part.text!.slice(0, digit) + part.text!.slice(digit + 1)
    if (digit >= 0 && /^\d$/.test(rowAt(editing.row, path)[at].text) && left !== '.') return { part, digit, span: { path, from: at, to: at + 1 } }
  }
  return { part, digit: null, span: withSign(reading, part) }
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
function withSign({ spans, signs }: Reading, part: Tree): Span {
  const span = spans.get(part)!
  const sign = signs.find(({ term }) => term === part)
  return sign ? { ...span, from: sign.at } : span
}

/** A formula with a piece in it, and the signs that are the piece. */
export interface Placed { row: Row; mine: ReadonlySet<Atom> }
/** Where a piece would go. It can always go back, also when the formula without it does not say any more where that was. */
export type Target = Place | 'home'

/** A piece on its way. */
export interface Drag {
  piece: Tree
  /** Whether it was in the formula, and not a loose one. */
  isFromFormula: boolean
  /** The formula without it. All places are in this one. */
  row: Row
  rest: Tree
  places: readonly Place[]
  /** The formula as it was, for a piece that goes back. */
  home: Placed | null
  /** The loose piece that it was. */
  id: number | null
}

function dragOf(piece: Tree, rest: Tree, id: number | null, home: Placed | null): Drag {
  const row = rowOf(rest)
  const reading = treeOf(row)
  return { piece, isFromFormula: home !== null, row, rest: reading.tree, places: placesOf(reading, piece), home, id }
}
export function dragPart(row: Row, { tree }: Reading, { part, digit, span: { path, from, to } }: Grab): Drag {
  const { rest, piece } = digit === null ? take(tree, part) : takeDigit(tree, part, digit)
  return dragOf(piece, rest, null, { row, mine: new Set(rowAt(row, path).slice(from, to)) })
}
export const dragLoose = (reading: Reading, { id, tree }: Loose): Drag => dragOf(tree, reading.tree, id, null)

/** The formula with the piece at a place. */
export function rowWith({ rest, piece, home }: Drag, place: Target): Placed {
  if (place === 'home') return home!
  const made = new Map<Tree, Row>()
  const after = drop(rest, place, piece)
  const row = rowOf(after, made)
  const mine = new Set<Atom>()
  // A sum becomes some terms of another one, and digits become a part of a number
  for (const part of [piece, ...(piece.kind === 'sum' || piece.kind === 'product' || piece.kind === 'relation' ? piece.parts : [])]) for (const one of made.get(part) ?? []) mine.add(one)
  if (place.kind === 'digit') {
    const text = place.of.text!.slice(0, place.index) + piece.text! + place.of.text!.slice(place.index)
    const joined = [...made].find(([part]) => part.kind === 'number' && part.text === text && !wayTo(rest, part).length)
    for (const one of joined?.[1].slice(place.index, place.index + piece.text!.length) ?? []) mine.add(one)
  }
  return { row, mine }
}

let lastId = 0
/** The desk after a piece was put down: into the formula, or beside it. */
export function putDown(desk: Desk, drag: Drag, place: Target | null, x: number, y: number): Desk {
  // Back where it was, so nothing happened
  if (place === 'home') return desk
  if (place && drag.isFromFormula && isSame(drop(drag.rest, place, drag.piece), treeOf(desk.editing.row).tree)) return desk
  const others = drag.id === null ? desk.loose : desk.loose.filter(({ id }) => id !== drag.id)
  const row = place ? rowWith(drag, place).row : drag.isFromFormula ? drag.row : desk.editing.row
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
  if (part) return putDown(desk, dragPart(editing.row, reading, { part, digit: null, span }), null, x, y)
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
