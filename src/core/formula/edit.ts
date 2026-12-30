import { atom, isFunction, isLetter, isMissing, isOperator, nameAtom, sign, startOfOperand, type Atom, type AtomKind, type Path, type Row, type Span } from './row'
import { COMMANDS, GREEK_LETTERS } from './words'

/** Changing a formula at a cursor, with keys or with the ring. Both use the same functions, so both give the same formula. */

export interface Cursor {
  readonly path: Path
  /** Before the sign with this index. */
  readonly at: number
  /** Where the selection began, in the same row. The same as `at` when nothing is selected. */
  readonly from: number
}
export interface Editing {
  readonly row: Row
  readonly cursor: Cursor
  /** Somebody just typed the bracket of a function, so sin(h stays what it is and does not become sinh. */
  readonly isInput?: boolean
}

const cursorAt = (path: Path, at: number, from = at): Cursor => ({ path, at, from })
export const START: Editing = { row: [], cursor: cursorAt([], 0) }

export const rowAt = (row: Row, path: Path): Row => path.reduce((inside, [index, which]) => inside[index].rows[which], row)

function withRow(row: Row, path: Path, now: Row): Row {
  if (path.length === 0) return now
  const [[index, which], ...rest] = path
  return row.map((one, at) => (at === index ? { ...one, rows: one.rows.map((inside, each) => (each === which ? withRow(inside, rest, now) : inside)) } : one))
}

export function selectionOf({ cursor: { path, at, from } }: Editing): Span | null {
  return at === from ? null : { path, from: Math.min(at, from), to: Math.max(at, from) }
}
export const select = ({ row }: Editing, { path, from, to }: Span): Editing => ({ row, cursor: cursorAt(path, to, from) })
export const moveTo = ({ row }: Editing, path: Path, at: number): Editing => ({ row, cursor: cursorAt(path, at) })

// ---- Places for the cursor

/** The rows of a sign in the order in which one reads and fills them. */
const ORDER: Partial<Record<AtomKind, readonly number[]>> = { integral: [2, 3, 0, 1], total: [1, 2, 3, 0], root: [1, 0] }
const orderOf = ({ kind, rows }: Atom) => (ORDER[kind] ?? rows.map((_, index) => index)).filter(index => index < rows.length)

interface Stop { path: Path; at: number; isEmpty: boolean }

/** Every place where the cursor can be, in the order in which one reads. */
export function stopsOf(row: Row, path: Path = []): Stop[] {
  return Array.from({ length: row.length + 1 }, (_, at): Stop[] => [
    { path, at, isEmpty: isMissing(row, at) },
    ...(row[at] ? orderOf(row[at]).flatMap(which => stopsOf(row[at].rows[which], [...path, [at, which]])) : []),
  ]).flat()
}

const samePath = (one: Path, other: Path) => one.length === other.length && one.every(([atom, row], index) => atom === other[index][0] && row === other[index][1])

/** One place to the left or right. With `isSelecting` the other end stays. */
export function step(editing: Editing, by: -1 | 1, isSelecting = false): Editing {
  const { row, cursor: { path, at, from } } = editing
  if (isSelecting) {
    const next = at + by
    if (next >= 0 && next <= rowAt(row, path).length) return { row, cursor: cursorAt(path, next, from) }
    if (path.length === 0) return editing
    // Out of its row: the whole sign that has it
    const index = path.at(-1)![0]
    return { row, cursor: by < 0 ? cursorAt(path.slice(0, -1), index, index + 1) : cursorAt(path.slice(0, -1), index + 1, index) }
  }
  if (at !== from) return moveTo(editing, path, by < 0 ? Math.min(at, from) : Math.max(at, from))
  const stops = stopsOf(row)
  const next = stops[stops.findIndex(stop => stop.at === at && samePath(stop.path, path)) + by]
  return next ? moveTo(editing, next.path, next.at) : editing
}

/** The next empty place, or null when there is none in this direction. */
export function nextEmpty(editing: Editing, by: -1 | 1): Editing | null {
  const { row, cursor: { path, at } } = editing
  const stops = stopsOf(row)
  let index = stops.findIndex(stop => stop.at === at && samePath(stop.path, path))
  for (index += by; stops[index]; index += by) if (stops[index].isEmpty) return moveTo(editing, stops[index].path, stops[index].at)
  return null
}

/** Which row of a sign is above or below another one. */
function beside({ kind, rows, columns = 1 }: Atom, which: number, by: -1 | 1): number | null {
  if (kind === 'fraction') return which + by
  if (kind === 'integral' || kind === 'total') return ({ integral: { 2: by < 0 ? 3 : -1, 3: by > 0 ? 2 : -1 }, total: { 1: by < 0 ? 3 : -1, 2: by < 0 ? 3 : -1, 3: by > 0 ? 2 : -1 } }[kind] as Record<number, number>)[which] ?? null
  if (kind === 'matrix') return which + by * columns
  return rows.length > 0 && kind === 'power' && by > 0 ? -1 : null
}

/** Up with -1 and down with 1. */
export function stepUpDown(editing: Editing, by: -1 | 1): Editing {
  const { row, cursor: { path, at } } = editing
  // Into the small number, or the fraction, beside the cursor
  const here = rowAt(row, path)
  if (here[at]?.kind === 'power' && by < 0) return moveTo(editing, [...path, [at, 0]], 0)
  if (here[at - 1]?.kind === 'power' && by < 0) return moveTo(editing, [...path, [at - 1, 0]], here[at - 1].rows[0].length)
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const [index, which] = path[depth]
    const around = path.slice(0, depth)
    const one = rowAt(row, around)[index]
    const next = beside(one, which, by)
    if (next === -1 && one.kind === 'power') return moveTo(editing, around, index + 1)
    if (next !== null && one.rows[next]) return moveTo(editing, [...around, [index, next]], Math.min(at, one.rows[next].length))
  }
  for (const [index, end] of [[at, 0], [at - 1, 1]]) {
    if (here[index]?.kind === 'fraction') {
      const which = by < 0 ? 0 : 1
      return moveTo(editing, [...path, [index, which]], end * here[index].rows[which].length)
    }
  }
  return editing
}

/** On to what is still empty in the same sign, or out of it. */
export function leave(editing: Editing): Editing {
  const { row, cursor: { path } } = editing
  if (path.length === 0) return moveTo(editing, path, rowAt(row, path).length)
  const [index, which] = path.at(-1)!
  const around = path.slice(0, -1)
  const one = rowAt(row, around)[index]
  const order = orderOf(one)
  const next = order.slice(order.indexOf(which) + 1).find(each => one.rows[each].length === 0)
  return next === undefined ? moveTo(editing, around, index + 1) : moveTo(editing, [...around, [index, next]], 0)
}

// ---- Changes

/** Puts signs in the place of some others. The cursor goes behind them. */
function put({ row, cursor: { path } }: Editing, from: number, to: number, atoms: Row): Editing {
  const here = rowAt(row, path)
  return { row: withRow(row, path, [...here.slice(0, from), ...atoms, ...here.slice(to)]), cursor: cursorAt(path, from + atoms.length) }
}

const rangeOf = ({ cursor: { at, from } }: Editing) => [Math.min(at, from), Math.max(at, from)] as const

/** Letters, numbers and loose pieces. They take the place of what is selected. */
export const insert = (editing: Editing, atoms: Row): Editing => put(editing, ...rangeOf(editing), atoms)

/** Signs that stand behind what is selected, such as a plus. */
export function insertOperator(editing: Editing, text: string): Editing {
  const [, end] = rangeOf(editing)
  return put(editing, end, end, [sign(text)])
}

/** What can go around a part of a formula. `X` is the place for what is selected. */
export type Shape =
  | { kind: 'fraction' | 'root' | 'nthRoot' | 'brackets' | 'bars' | 'integral' | 'definite' | 'total' }
  | { kind: 'power'; exponent?: string }
  | { kind: 'function'; name: string }
  | { kind: 'matrix'; lines: number; columns: number }

/** Where the thing under the powers before `index` begins: a number, one sign, or a function with its input. */
function startOfBase(row: Row, index: number): number {
  let start = index
  while (row[start - 1]?.kind === 'power') start--
  const isDigit = (at: number) => /^[\d.]$/.test(row[at]?.text ?? '')
  if (isDigit(start - 1)) while (isDigit(start - 1)) start--
  else if (row[start - 1] && !isOperator(row[start - 1])) start--
  return row[start]?.kind === 'brackets' && row[start - 1]?.kind === 'function' ? start - 1 : start
}

export function insertShape(editing: Editing, shape: Shape): Editing {
  const { row, cursor: { path } } = editing
  const here = rowAt(row, path)
  let [from] = rangeOf(editing)
  const [, to] = rangeOf(editing)
  if (shape.kind === 'fraction' && from === to) from = startOfOperand(here, from)
  const inside = here.slice(from, to)
  if (shape.kind === 'power') {
    if (from === to && here[to - 1]?.kind === 'power') {
      const start = startOfBase(here, to)
      // The number of sin² has no brackets around it, so it goes on there
      if (here[start].kind === 'function' && here[start + 1].kind === 'power') return moveTo(editing, [...path, [to - 1, 0]], here[to - 1].rows[0].length)
      return insertShape(select(editing, { path, from: start, to }), shape)
    }
    const small = atom('power', [[...shape.exponent ?? ''].map(sign)])
    const isOne = (inside.length < 2 && inside[0]?.kind !== 'power') || inside.every(one => /^[\d.]$/.test(one.text))
    const next = put(editing, from, to, [...(isOne ? inside : [atom('brackets', [inside])]), small])
    return shape.exponent === undefined ? moveTo(next, [...path, [next.cursor.at - 1, 0]], 0) : next
  }
  const atoms = ((): Atom[] => {
    switch (shape.kind) {
      case 'fraction': return [atom('fraction', [inside, []])]
      case 'root': return [atom('root', [inside])]
      case 'nthRoot': return [atom('root', [inside, []])]
      case 'brackets': case 'bars': return [atom(shape.kind, [inside])]
      case 'integral': return [atom('integral', [inside, [sign('x')]])]
      case 'definite': return [atom('integral', [inside, [sign('x')], [], []])]
      case 'total': return [atom('total', [inside, [sign('k')], [], []])]
      case 'function': return [atom('function', [], shape.name), atom('brackets', [inside])]
      case 'matrix': return [atom('matrix', Array.from({ length: shape.lines * shape.columns }, (_, index) => (index === 0 ? inside : [])), '', shape.columns)]
    }
  })()
  const next = put(editing, from, to, atoms)
  const index = next.cursor.at - 1
  const last = atoms.at(-1)!
  const empty = orderOf(last).find(which => last.rows[which].length === 0)
  return empty === undefined ? next : moveTo(next, [...path, [index, empty]], 0)
}

/** Takes away what is selected, or the sign beside the cursor. One with something in it gets selected first. */
export function remove(editing: Editing, by: -1 | 1 = -1): Editing {
  const [from, to] = rangeOf(editing)
  if (from !== to) return put(editing, from, to, [])
  const { row, cursor: { path, at } } = editing
  const here = rowAt(row, path)
  const index = by < 0 ? at - 1 : at
  const one = here[index]
  if (one) {
    if (one.rows.some(inside => inside.length > 0)) return select(editing, { path, from: index, to: index + 1 })
    // The empty brackets of a function go with it
    const isInput = one.kind === 'brackets' && here[index - 1]?.kind === 'function'
    return put(editing, isInput ? index - 1 : index, index + 1, [])
  }
  if (path.length === 0 || by > 0) return editing
  // At the beginning of a row: what is around it goes, and what is in it stays
  const [around, [outer, which]] = [path.slice(0, -1), path.at(-1)!]
  const owner = rowAt(row, around)
  // Its variable is there from the start
  const variable = { integral: 'x', total: 'k' }[owner[outer].kind as string]
  const isPlain = owner[outer].rows.every((inside, each) => each === which || inside.length === 0 || (each === 1 && inside.length === 1 && inside[0].text === variable))
  if (variable && here.length === 0 && !isPlain) return select(editing, { path: around, from: outer, to: outer + 1 })
  if (!isPlain || (variable && here.length > 0)) return moveTo(editing, around, outer)
  const isInput = owner[outer].kind === 'brackets' && owner[outer - 1]?.kind === 'function' && here.length === 0
  const next = put(moveTo(editing, around, outer), isInput ? outer - 1 : outer, outer + 1, here)
  return moveTo(next, around, isInput ? outer - 1 : outer)
}

// ---- Typing

/** Words that become one sign as soon as they are typed. The short Greek names that are also two factors, such as xi, are not here. */
const TYPED: ReadonlySet<string> = new Set('alpha beta gamma delta epsilon theta lambda sigma tau phi psi omega pi'.split(' '))
const SHAPES: Readonly<Record<string, Shape>> = {
  ...Object.fromEntries(Object.keys(COMMANDS).filter(name => !/\d/.test(name)).map((name): [string, Shape] => [name, { kind: 'function', name }])),
  sqrt: { kind: 'root' }, abs: { kind: 'bars' }, int: { kind: 'definite' }, sum: { kind: 'total' }, matrix: { kind: 'matrix', lines: 2, columns: 2 },
}
const CHARACTERS: Readonly<Record<string, string>> = { '−': '-', '–': '-', '·': '*', '×': '*', '⋅': '*', '≤': '<=', '≥': '>=', '≠': '!=' }
const NAMES: Readonly<Record<string, string>> = { 'π': 'pi', 'θ': 'theta', 'φ': 'phi', '∞': 'inf' }
const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹'

/** The longest word that ends at the cursor becomes a function, a Greek letter or a shape. */
function readWord(editing: Editing, isInput = false): Editing {
  const { row, cursor: { path, at } } = editing
  const here = rowAt(row, path)
  // The h of sinh goes into the brackets that sin has opened
  const outer = path.at(-1)
  if (outer && here.length === 1 && here[0].text === 'h' && !isInput) {
    const around = rowAt(row, path.slice(0, -1))
    const [before, one] = [around[outer[0] - 1], around[outer[0]]]
    const longer = `${before?.text}${here[0].text}`
    if (one.kind === 'brackets' && before?.kind === 'function' && isFunction(longer)) {
      const next = put(moveTo(editing, path.slice(0, -1), 0), outer[0] - 1, outer[0] + 1, [atom('function', [], longer), atom('brackets', [[]])])
      return moveTo(next, path, 0)
    }
  }
  let start = at
  while (start > 0 && (isLetter(here[start - 1]) || (here[start - 1].kind === 'name' && GREEK_LETTERS.has(here[start - 1].text)))) start--
  for (; start < at - 1; start++) {
    const word = here.slice(start, at).map(one => one.text).join('')
    const marked: Editing = { row, cursor: cursorAt(path, at, start) }
    if (TYPED.has(word)) return insert(marked, [nameAtom(word)])
    // Its brackets get what comes next, and not the letters of its name
    if (Object.hasOwn(SHAPES, word)) return insertShape(insert(marked, []), SHAPES[word])
  }
  return editing
}

const isIn = (kind: AtomKind, { row, cursor: { path } }: Editing) => {
  for (let depth = path.length - 1; depth >= 0; depth--) if (rowAt(row, path.slice(0, depth))[path[depth][0]].kind === kind) return depth
  return -1
}

/** What a key with this character does. */
export function type(editing: Editing, character: string): Editing {
  const { row, cursor: { path, at, from } } = editing
  const here = rowAt(row, path)
  const before = at === from ? here[at - 1] : undefined
  const operator = CHARACTERS[character] ?? character
  if (Object.hasOwn(NAMES, character)) return insert(editing, [nameAtom(NAMES[character])])
  // A small letter or number below a name
  if (before?.kind === 'name' && /_$|_\d+$/.test(before.text) && (/\d/.test(character) || (before.text.endsWith('_') && /^\p{L}$/u.test(character)))) {
    return put(editing, at - 1, at, [nameAtom(before.text + character)])
  }
  if (character === '_') return before && (isLetter(before) || before.kind === 'name') && !before.text.includes('_') ? put(editing, at - 1, at, [atom('name', [], `${before.text}_`)]) : editing
  // 1,5 as in most of Europe. Between the inputs of a function it stays a comma
  if (character === ',' && /^\d$/.test(before?.text ?? '') && isIn('brackets', editing) < 0) return insert(editing, [sign('.')])
  if (/^[\d.]$/.test(character)) return insert(editing, [sign(character)])
  // x¹² has one exponent
  if (SUPERSCRIPTS.includes(character) && before?.kind === 'power') return moveTo(insert(moveTo(editing, [...path, [at - 1, 0]], before.rows[0].length), [sign(String(SUPERSCRIPTS.indexOf(character)))]), path, at)
  if (SUPERSCRIPTS.includes(character)) return insertShape(editing, { kind: 'power', exponent: String(SUPERSCRIPTS.indexOf(character)) })
  if (/^\p{L}$/u.test(character)) return readWord(insert(editing, [sign(character)]), editing.isInput)
  if (operator === '=' && (before?.text === '<' || before?.text === '>')) return put(editing, at - 1, at, [sign(`${before.text}=`)])
  if (isOperator(sign(operator))) {
    // x^2+1: after a number the plus belongs behind the power
    const isAfterNumber = at === here.length && here.length > 0 && here.every(one => /^\d$/.test(one.text)) && path.length > 0 && rowAt(row, path.slice(0, -1))[path.at(-1)![0]].kind === 'power'
    return insertOperator(isAfterNumber ? moveTo(editing, path.slice(0, -1), path.at(-1)![0] + 1) : editing, operator)
  }
  switch (character) {
    case '/': return insertShape(editing, { kind: 'fraction' })
    case '^': return insertShape(editing, { kind: 'power' })
    case '√': return insertShape(editing, { kind: 'root' })
    case '∫': return insertShape(editing, { kind: 'definite' })
    case '∑': return insertShape(editing, { kind: 'total' })
    case '(': case '[': {
      const outer = path.at(-1)
      const around = outer && rowAt(row, path.slice(0, -1))
      // Those of a function are there already
      const isThere = outer && here.length === 0 && around![outer[0]].kind === 'brackets' && around![outer[0] - 1]?.kind === 'function'
      return isThere ? { ...editing, isInput: true } : insertShape(editing, { kind: 'brackets' })
    }
    case ')': case ']': case '|': {
      const depth = isIn(character === '|' ? 'bars' : 'brackets', editing)
      if (character === '|' && (depth < 0 || here.length === 0)) return insertShape(editing, { kind: 'bars' })
      return depth < 0 ? editing : moveTo(editing, path.slice(0, depth), path[depth][0] + 1)
    }
    default: return editing
  }
}
