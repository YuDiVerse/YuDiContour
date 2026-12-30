import type { Path, Reading, Span } from './row'
import { fraction, negative, number, product, replaced, slot, sum, wayTo, type Tree } from './tree'

/**
 * Taking a part out of a formula and putting it somewhere else. It moves what is written and calculates nothing: a term
 * keeps its sign, also on the other side of an equation.
 */

const isInside = ({ path, from, to }: Span, place: Path, at: number): boolean => {
  const next = place[path.length]
  const index = next ? next[0] : at
  return place.length >= path.length && path.every(([atom, row], depth) => atom === place[depth][0] && row === place[depth][1]) && index >= from && index < to
}

/**
 * What can be taken at a sign of the formula, from the smallest part to the whole. A term, a factor, a side, and
 * everything that fills a place of its own, such as an exponent.
 */
export function partsAt({ tree, spans, signs }: Reading, path: Path, at: number): Tree[] {
  const sign = signs.find(one => one.at === at && one.path.length === path.length && isInside({ path: one.path, from: one.at, to: one.at + 1 }, path, at))
  if (sign?.term) return partsOf(tree, sign.term)
  let part = tree
  for (;;) {
    const next = part.parts.find(one => spans.has(one) && isInside(spans.get(one)!, path, at))
    if (!next) return partsOf(tree, part)
    part = next
  }
}

function partsOf(tree: Tree, part: Tree): Tree[] {
  const way = wayTo(tree, part)
  // What stands under an exponent goes together with it
  return way.filter((one, index) => one.kind !== 'slot' && !(way[index - 1]?.kind === 'power' && way[index - 1].parts[0] === one)).reverse()
}

export interface Taken { rest: Tree; piece: Tree }

export function take(tree: Tree, part: Tree): Taken {
  const around = wayTo(tree, part).at(-2)
  const index = around?.parts.indexOf(part) ?? -1
  if (around?.kind === 'sum') {
    const others = <T>(all: readonly T[]) => all.filter((_, at) => at !== index)
    // With one term there is a sign, and it goes too
    return { rest: replaced(tree, around, sum(others(around.parts), others(around.signs!))), piece: around.signs![index] === '-' ? negative(part) : part }
  }
  if (around?.kind === 'product') return { rest: replaced(tree, around, product(around.parts.filter((_, at) => at !== index))), piece: part }
  // Without one side there is no fraction. Below or above the other side the piece makes it again
  if (around?.kind === 'fraction') return { rest: replaced(tree, around, around.parts[1 - index]), piece: part }
  return { rest: replaced(tree, part, slot()), piece: part }
}

/** One digit of a number with several. */
export function takeDigit(tree: Tree, part: Tree, index: number): Taken {
  const digits = [...part.text!]
  return { rest: replaced(tree, part, number(digits.filter((_, at) => at !== index).join(''))), piece: number(digits[index]) }
}

/** Where a piece can go. */
export interface Place {
  kind: 'slot' | 'term' | 'factor' | 'digit' | 'top' | 'bottom'
  /** The empty place, the sum or product that gets one more part, the number that gets digits, or the other side of a new fraction. */
  of: Tree
  index: number
  /** Where it is in the row: on the sign with this index, or before it. A term at an end stands farther out than a factor. */
  path: Path
  at: number
  on: 'slot' | 'sign' | 'before' | 'start' | 'end' | 'span'
  /** For a fraction: where its other side ends, and how many smaller parts are nearer. The farther away, the more goes into it. */
  to?: number
  level?: number
  /** So far beside it, in letters, because digits already have the place itself. */
  by?: number
}

export function placesOf({ tree, spans, signs }: Reading, piece: Tree): Place[] {
  const places: Place[] = []
  const isWhole = piece.kind === 'relation'
  const isNumber = piece.kind === 'number'

  const addSlot = (of: Tree) => {
    const { path, from } = spans.get(of) ?? { path: [], from: 0 }
    places.push({ kind: 'slot', of, index: 0, path, at: from, on: 'slot' })
  }
  function addFraction(of: Tree, { path, from, to }: Span, level: number): void {
    if (isWhole || of.kind === 'slot' || of.kind === 'fraction') return
    for (const kind of ['top', 'bottom'] as const) places.push({ kind, of, index: 0, path, at: from, to, on: 'span', level })
  }
  /**
   * Something with its own room: a side, an exponent, the inside of brackets. `isOpen`: above and below it is room for
   * a fraction. In a fraction there is none, because above and below its sides are the sides themselves.
   */
  function visit(all: Tree, room: Span, isOpen: boolean): void {
    if (all.kind === 'slot') return addSlot(all)
    if (all.kind === 'relation') return visitSides(all, isOpen)
    const terms = all.kind === 'sum' ? all.parts : [all]
    const { path, from, to } = room
    if (!isWhole) {
      places.push({ kind: 'term', of: all, index: 0, path, at: from, on: 'start' })
      terms.slice(1).forEach((term, index) => places.push({ kind: 'term', of: all, index: index + 1, path, at: signs.find(one => one.term === term)!.at, on: 'sign' }))
      places.push({ kind: 'term', of: all, index: terms.length, path, at: to, on: 'end' })
    }
    terms.forEach(term => visitTerm(term, isOpen))
    if (isOpen && all.kind === 'sum') addFraction(all, room, terms.some(term => term.kind === 'product') ? 2 : 1)
  }
  function visitTerm(term: Tree, isOpen: boolean): void {
    if (term.kind === 'slot') return addSlot(term)
    const factors = term.kind === 'product' ? term.parts : [term]
    const { path, to } = spans.get(term)!
    if (!isWhole) {
      const isAfterNumber = (index: number) => isNumber && factors[index - 1]?.kind === 'number'
      factors.forEach((factor, index) => {
        const at = spans.get(factor)!.from
        const place = { kind: 'factor', of: term, index, path } as const
        const hasDot = isNumber && (factor.kind === 'number' || (factor.kind === 'power' && factor.parts[0].kind === 'number'))
        // Beside a number, digits go into it. For a factor there is the dot, or a little room
        if (hasDot && index > 0) places.push({ ...place, at: at - 1, on: 'sign' })
        else places.push({ ...place, at, on: 'before', by: hasDot ? -0.28 : isAfterNumber(index) ? 0.15 : 0 })
      })
      places.push({ kind: 'factor', of: term, index: factors.length, path, at: to, on: 'before', by: isAfterNumber(factors.length) ? 0.28 : 0 })
    }
    if (isOpen) {
      for (const factor of factors) addFraction(factor, spans.get(factor)!, 0)
      if (term.kind === 'product') addFraction(term, spans.get(term)!, 1)
    }
    factors.forEach(factor => visitFactor(factor, isOpen))
  }
  /** The room inside of brackets. */
  const inBrackets = (tree: Tree) => {
    const first = spans.get(tree.kind === 'sum' ? tree.parts[0] : tree)!
    const last = spans.get(tree.parts.at(-1)!)!
    const { path } = first
    const isSigned = tree.kind === 'sum' && tree.signs![0] === '-'
    return { path, from: first.from - (isSigned ? 1 : 0), to: last.to }
  }
  function visitFactor(factor: Tree, isOpen: boolean): void {
    if (factor.kind === 'slot') return addSlot(factor)
    if (factor.kind === 'relation') return visitSides(factor, isOpen)
    if (factor.kind === 'sum') return visit(factor, inBrackets(factor), isOpen)
    if (factor.kind === 'product') return visitTerm(factor, isOpen)
    // With two points it would not be a number
    if (factor.kind === 'number' && isNumber && !(factor.text!.includes('.') && piece.text!.includes('.'))) {
      const { path, from } = spans.get(factor)!
      for (let index = 0; index <= factor.text!.length; index++) places.push({ kind: 'digit', of: factor, index, path, at: from + index, on: 'before' })
    }
    factor.parts.forEach((part, index) => {
      if (factor.kind === 'power' && index === 0) return visitFactor(part, isOpen)
      // The variable is a name and nothing else
      if ((factor.kind === 'integral' || factor.kind === 'total') && index === 1) return part.kind === 'slot' ? addSlot(part) : undefined
      // Exponents, limits and the number of a root are too small for it
      const hasRoom = factor.kind === 'function' || factor.kind === 'matrix' || (index === 0 && ['root', 'integral', 'total'].includes(factor.kind))
      visit(part, part.kind === 'sum' ? inBrackets(part) : spans.get(part)!, isOpen && hasRoom)
    })
  }
  const visitSides = (all: Tree, isOpen: boolean) => all.parts.forEach(side => visit(side, side.kind === 'sum' ? inBrackets(side) : spans.get(side)!, isOpen))

  visit(tree, tree.kind === 'slot' ? { path: [], from: 0, to: 0 } : tree.kind === 'relation' ? spans.get(tree)! : tree.kind === 'sum' ? inBrackets(tree) : spans.get(tree)!, true)
  return places
}

const between = <T>(all: readonly T[], index: number, more: readonly T[]) => [...all.slice(0, index), ...more, ...all.slice(index)]

export function drop(tree: Tree, { kind, of, index }: Place, piece: Tree): Tree {
  if (kind === 'slot') return replaced(tree, of, piece)
  if (kind === 'top') return replaced(tree, of, fraction(piece, of))
  if (kind === 'bottom') return replaced(tree, of, fraction(of, piece))
  if (kind === 'digit') return replaced(tree, of, number(of.text!.slice(0, index) + piece.text! + of.text!.slice(index)))
  if (kind === 'term') {
    const [terms, signs] = of.kind === 'sum' ? [of.parts, of.signs!] : [[of], ['+']]
    const [more, before] = piece.kind === 'sum' ? [piece.parts, piece.signs!] : [[piece], ['+']]
    return replaced(tree, of, sum(between(terms, index, more), between(signs, index, before)))
  }
  const factors = of.kind === 'product' ? of.parts : [of]
  return replaced(tree, of, product(between(factors, index, piece.kind === 'product' ? piece.parts : [piece])))
}

