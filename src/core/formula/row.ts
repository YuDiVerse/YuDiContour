import { FORMULA_FUNCTIONS } from '../code/formula'
import { call, fraction, integral, matrix, name, number, power, product, relation, root, slot, sum, total, type Tree } from './tree'
import { INVERSE, RELATIONS, WITH_POWER } from './words'

/**
 * A formula as one sees it: signs in a row, some of which have rows of their own. A cursor stands between two signs, so
 * typing changes rows. They can be unfinished in every way, and what they say is a tree, see `treeOf`.
 */

export type AtomKind =
  /** A digit, the point, a letter, or one of + - * and the signs of `RELATIONS`. */
  | 'sign'
  /** A name with more than one letter. */
  | 'name'
  /** Only the name of the function. What stands behind it is its input. */
  | 'function'
  | 'brackets' | 'bars'
  /** Top, bottom. */
  | 'fraction'
  /** The small number above what stands before it. */
  | 'power'
  /** What is in it, and which root. */
  | 'root'
  /** What is integrated, the variable, and from and to. */
  | 'integral'
  | 'total'
  | 'matrix'

export interface Atom {
  readonly kind: AtomKind
  readonly text: string
  readonly rows: readonly Row[]
  readonly columns?: number
}
export type Row = readonly Atom[]

/** Where a row is: from the whole formula down, each time the sign and which of its rows. */
export type Path = readonly (readonly [atom: number, row: number])[]
/** Some signs beside each other in one row. */
export interface Span { readonly path: Path; readonly from: number; readonly to: number }

const EMPTY: Row = []
export const sign = (text: string): Atom => ({ kind: 'sign', text, rows: [] })
export const atom = (kind: AtomKind, rows: readonly Row[], text = '', columns?: number): Atom => ({ kind, text, rows, ...(columns && { columns }) })
export const nameAtom = (text: string): Atom => ([...text].length === 1 ? sign(text) : atom('name', [], text))

const isDigit = (one: Atom | undefined) => one?.kind === 'sign' && /^[\d.]$/.test(one.text)
export const isLetter = (one: Atom | undefined) => one?.kind === 'sign' && /^\p{L}$/u.test(one.text)
const isPlusMinus = (one: Atom | undefined) => one?.kind === 'sign' && (one.text === '+' || one.text === '-')
const isRelation = (one: Atom | undefined) => one?.kind === 'sign' && Object.hasOwn(RELATIONS, one.text)
/** A sign that needs something on both sides. */
export const isOperator = (one: Atom | undefined) => one !== undefined && (isPlusMinus(one) || isRelation(one) || (one.kind === 'sign' && one.text === '*'))

// ---- From a row to a tree

export interface Reading {
  tree: Tree
  /** Where each part of the tree is, with its brackets. */
  spans: ReadonlyMap<Tree, Span>
  /** The plus or minus before a term, and the term. Null for a sign between two sides. */
  signs: readonly { path: Path; at: number; term: Tree | null }[]
}

export function treeOf(formula: Row): Reading {
  const spans = new Map<Tree, Span>()
  const signs: { path: Path; at: number; term: Tree | null }[] = []

  const readRow = (row: Row, path: Path): Tree => {
    let at = 0
    const mark = (tree: Tree, from: number, to = at): Tree => {
      spans.set(tree, { path, from, to })
      return tree
    }
    const inside = (index: number, which: number) => readRow(row[index].rows[which] ?? EMPTY, [...path, [index, which]])
    const all = (index: number) => row[index].rows.map((_, which) => inside(index, which))

    function readPowers(base: Tree, from: number): Tree {
      let tree = base
      while (row[at]?.kind === 'power') {
        const exponent = inside(at, 0)
        at++
        tree = mark(power(tree, exponent), from)
      }
      return tree
    }

    function readFunction(): Tree {
      const from = at
      const { text } = row[at++]
      let exponent: Tree | null = null
      if (row[at]?.kind === 'power') exponent = inside(at++, 0)
      const readInputs = (): Tree[] => {
        if (row[at]?.kind !== 'brackets') {
          if (row[at]?.kind === 'function') return [readFunction()]
          // sin 2x cos x: up to the next operator or function
          const start = at
          const factors: Tree[] = []
          while (at < row.length && !isOperator(row[at]) && row[at].kind !== 'function') factors.push(readFactor())
          const input = product(factors)
          if (!spans.has(input)) mark(input, start)
          return [input]
        }
        const list = inside(at++, 0)
        return list.kind === 'relation' && list.signs!.every(one => one === ',') ? [...list.parts] : [list]
      }
      const inputs = readInputs()
      const isInverse = exponent?.kind === 'sum' && exponent.parts.length === 1 && exponent.parts[0].text === '1' && Object.hasOwn(INVERSE, text)
      const tree = mark(call(isInverse ? INVERSE[text] : text, ...inputs), from)
      return exponent && !isInverse ? mark(power(tree, exponent), from) : tree
    }

    function readFactor(): Tree {
      const from = at
      const one = row[at]
      if (one.kind === 'function') return readPowers(readFunction(), from)
      if (one.kind === 'power') return readPowers(mark(slot(), at), from)
      let tree: Tree
      if (isDigit(one)) {
        let text = ''
        while (isDigit(row[at])) text += row[at++].text
        tree = number(text)
      } else {
        at++
        switch (one.kind) {
          case 'brackets': tree = inside(from, 0); break
          case 'bars': tree = call('abs', inside(from, 0)); break
          case 'fraction': tree = fraction(inside(from, 0), inside(from, 1)); break
          case 'root': tree = root(inside(from, 0), one.rows.length > 1 ? inside(from, 1) : undefined); break
          case 'integral': {
            const [body, variable, start, end] = all(from)
            tree = integral(body, variable, start && end ? [start, end] : undefined)
            break
          }
          case 'total': {
            const [body, variable, start, end] = all(from)
            tree = total(body, variable, start, end)
            break
          }
          case 'matrix': tree = matrix(one.columns!, all(from)); break
          default: tree = name(one.text.replace(/_$/, ''))
        }
      }
      return readPowers(mark(tree, from), from)
    }

    function readTerm(): Tree {
      const from = at
      const factors: Tree[] = []
      /** After a dot there has to be something. */
      let isOpen = true
      while (at < row.length && !isPlusMinus(row[at]) && !isRelation(row[at])) {
        if (row[at].text === '*' && row[at].kind === 'sign') {
          if (isOpen) factors.push(mark(slot(), at))
          at++
          isOpen = true
        } else {
          factors.push(readFactor())
          isOpen = false
        }
      }
      if (isOpen) factors.push(mark(slot(), at))
      return factors.length === 1 ? factors[0] : mark(product(factors), from)
    }

    function readSide(): Tree {
      const from = at
      const terms: Tree[] = []
      const before: string[] = []
      const places: number[] = []
      do {
        const hasSign = isPlusMinus(row[at])
        before.push(hasSign ? row[at].text : '+')
        places.push(hasSign ? at++ : -1)
        terms.push(readTerm())
      } while (isPlusMinus(row[at]))
      places.forEach((place, index) => { if (place >= 0) signs.push({ path, at: place, term: terms[index] }) })
      const tree = sum(terms, before)
      return tree === terms[0] ? tree : mark(tree, from)
    }

    const sides = [readSide()]
    const between: string[] = []
    while (at < row.length) {
      signs.push({ path, at, term: null })
      between.push(row[at++].text)
      sides.push(readSide())
    }
    const tree = relation(sides, between)
    return sides.length === 1 ? tree : mark(tree, 0)
  }

  return { tree: readRow(formula, []), spans, signs }
}

// ---- From a tree to a row

/** Whether a dot has to be before a factor. Without it, 2 · 3 would be 23. */
const needsDot = (next: Atom | undefined) => next === undefined || next.kind === 'power' || isDigit(next)

const isPositiveWhole = (tree: Tree) => tree.kind === 'number' && /^\d+$/.test(tree.text!)

/** `made` gets the signs of each part, to find them again in the row. */
export function rowOf(tree: Tree, made?: Map<Tree, Row>): Row {
  const row = writeRow(tree, part => rowOf(part, made))
  made?.set(tree, row)
  return row
}

function writeRow(tree: Tree, rowOf: (part: Tree) => Row): Row {
  const inBrackets = (part: Tree): Atom => atom('brackets', [rowOf(part)])
  /** A part that nothing beside it can break up. */
  const closed = (part: Tree, isInPower = false): Row => {
    const isLoose = part.kind === 'sum' || part.kind === 'product' || part.kind === 'relation'
      || (isInPower && ['fraction', 'power', 'function', 'integral', 'total'].includes(part.kind) && part.text !== 'abs')
    return isLoose ? [inBrackets(part)] : rowOf(part)
  }
  const { kind, parts, text = '', signs = [], columns } = tree
  switch (kind) {
    case 'slot': return EMPTY
    case 'number': return [...text].map(sign)
    case 'name': return [nameAtom(text)]
    case 'sum': return parts.flatMap((term, index) => [
      ...(index > 0 || signs[index] === '-' ? [sign(signs[index])] : []), ...(term.kind === 'sum' || term.kind === 'relation' ? [inBrackets(term)] : rowOf(term)),
    ])
    case 'product': return parts.reduce<Row>((row, factor, index) => {
      const next = closed(factor)
      const isApart = index > 0 && (needsDot(next[0]) || parts[index - 1].kind === 'slot')
      return [...row, ...(isApart ? [sign('*')] : []), ...next]
    }, EMPTY)
    case 'fraction': return [atom('fraction', parts.map(part => rowOf(part)))]
    case 'power': {
      const [base, exponent] = parts
      if (base.kind === 'function' && WITH_POWER.has(base.text!) && base.parts.length === 1 && isPositiveWhole(exponent)) {
        const [first, ...input] = rowOf(base)
        return [first, atom('power', [rowOf(exponent)]), ...input]
      }
      return [...closed(base, true), atom('power', [rowOf(exponent)])]
    }
    case 'root': return [atom('root', parts.map(part => rowOf(part)))]
    case 'function':
      if (text === 'abs') return [atom('bars', parts.map(part => rowOf(part)))]
      return [atom('function', [], text), atom('brackets', [rowOf(relation(parts, parts.slice(1).map(() => ',')))])]
    case 'integral': return [atom('integral', parts.map(part => rowOf(part)))]
    case 'total': return [atom('total', parts.map(part => rowOf(part)))]
    case 'matrix': return [atom('matrix', parts.map(part => rowOf(part)), '', columns)]
    case 'relation': return parts.flatMap((side, index) => [...(index > 0 ? [sign(signs[index - 1])] : []), ...(side.kind === 'relation' ? [inBrackets(side)] : rowOf(side))])
  }
}

export const isFunction = (text: string) => FORMULA_FUNCTIONS.has(text)

/** Whether something has to stand before the sign with this index and does not. It is shown as an empty place. */
export function isMissing(row: Row, index: number): boolean {
  const [before, next] = [row[index - 1], row[index]]
  if (next?.kind === 'power') return before === undefined || isOperator(before)
  const needsInput = before?.kind === 'function' || (before?.kind === 'power' && row[index - 2]?.kind === 'function')
  if (before !== undefined && !isOperator(before) && !needsInput) return false
  return next === undefined || (isOperator(next) && !((before === undefined || isRelation(before)) && isPlusMinus(next)))
}

/** What a fraction takes as its top: everything from `index` back to the last operator. */
export function startOfOperand(row: Row, index: number): number {
  let start = index
  while (start > 0 && !isOperator(row[start - 1])) start--
  return start
}
