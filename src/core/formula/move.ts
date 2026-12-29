import type { Path, Reading, Span } from './row'
import { negative, product, replaced, slot, sum, wayTo, type Tree } from './tree'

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
  return { rest: replaced(tree, part, slot()), piece: part }
}

/**
 * The same, with every place still where it is in the formula before. So the picture can stand still while a piece is on its
 * way, and nothing moves away from the hand.
 */
export function takeFrom({ tree, spans, signs }: Reading, part: Tree): { rest: Reading; piece: Tree } {
  const { rest, piece } = take(tree, part)
  const known = new Map(spans)
  const now = new Map<Tree, Tree>()
  const way = wayTo(tree, part)
  // Only the parts around the piece can be new, one for each that was there
  let next: Tree | undefined = rest
  for (const [depth, before] of way.entries()) {
    if (!next) break
    now.set(before, next)
    if (spans.has(next)) break
    known.set(next, spans.get(before)!)
    next = next.parts[before.parts.indexOf(way[depth + 1])]
  }
  return { rest: { tree: rest, spans: known, signs: signs.map(one => ({ ...one, term: now.get(one.term!) ?? one.term })) }, piece }
}

/** Where a piece can go. */
export interface Place {
  kind: 'slot' | 'term' | 'factor'
  /** The empty place, or the sum or product that gets one more part. It can also be one term or one factor. */
  of: Tree
  index: number
  /** Where it is in the row: on the sign with this index, or before it. A term at an end stands farther out than a factor. */
  path: Path
  at: number
  /** The end of what is there now, for a place that the piece itself has left. */
  to?: number
  on: 'slot' | 'sign' | 'before' | 'start' | 'end'
}

export function placesOf({ tree, spans, signs }: Reading, piece: Tree): Place[] {
  const places: Place[] = []
  const isWhole = piece.kind === 'relation'

  const addSlot = (of: Tree) => {
    const { path, from, to } = spans.get(of) ?? { path: [], from: 0, to: 0 }
    places.push({ kind: 'slot', of, index: 0, path, at: from, to, on: 'slot' })
  }
  /** Something with its own room: a side, an exponent, the inside of brackets. */
  function visit(all: Tree, room: Span): void {
    if (all.kind === 'slot') return addSlot(all)
    if (all.kind === 'relation') return visitSides(all)
    const terms = all.kind === 'sum' ? all.parts : [all]
    const { path, from, to } = room
    if (!isWhole) {
      places.push({ kind: 'term', of: all, index: 0, path, at: from, on: 'start' })
      terms.slice(1).forEach((term, index) => places.push({ kind: 'term', of: all, index: index + 1, path, at: signs.find(one => one.term === term)!.at, on: 'sign' }))
      places.push({ kind: 'term', of: all, index: terms.length, path, at: to, on: 'end' })
    }
    terms.forEach(visitTerm)
  }
  function visitTerm(term: Tree): void {
    if (term.kind === 'slot') return addSlot(term)
    const factors = term.kind === 'product' ? term.parts : [term]
    const { path, to } = spans.get(term)!
    if (!isWhole) {
      factors.forEach((factor, index) => places.push({ kind: 'factor', of: term, index, path, at: spans.get(factor)!.from, on: 'before' }))
      places.push({ kind: 'factor', of: term, index: factors.length, path, at: to, on: 'before' })
    }
    factors.forEach(visitFactor)
  }
  /** The room inside of brackets. */
  const inBrackets = (tree: Tree) => {
    const first = spans.get(tree.kind === 'sum' ? tree.parts[0] : tree)!
    const last = spans.get(tree.parts.at(-1)!)!
    const { path } = first
    const isSigned = tree.kind === 'sum' && tree.signs![0] === '-'
    return { path, from: first.from - (isSigned ? 1 : 0), to: last.to }
  }
  function visitFactor(factor: Tree): void {
    if (factor.kind === 'slot') return addSlot(factor)
    if (factor.kind === 'relation') return visitSides(factor)
    if (factor.kind === 'sum') return visit(factor, inBrackets(factor))
    if (factor.kind === 'product') return visitTerm(factor)
    factor.parts.forEach((part, index) => {
      if (factor.kind === 'power' && index === 0) return visitFactor(part)
      // The variable is a name and nothing else
      if ((factor.kind === 'integral' || factor.kind === 'total') && index === 1) return part.kind === 'slot' ? addSlot(part) : undefined
      visit(part, part.kind === 'sum' ? inBrackets(part) : spans.get(part)!)
    })
  }
  const visitSides = (all: Tree) => all.parts.forEach(side => visit(side, side.kind === 'sum' ? inBrackets(side) : spans.get(side)!))

  visit(tree, tree.kind === 'slot' ? { path: [], from: 0, to: 0 } : tree.kind === 'relation' ? spans.get(tree)! : tree.kind === 'sum' ? inBrackets(tree) : spans.get(tree)!)
  return places
}

const between = <T>(all: readonly T[], index: number, more: readonly T[]) => [...all.slice(0, index), ...more, ...all.slice(index)]

export function drop(tree: Tree, { kind, of, index }: Place, piece: Tree): Tree {
  if (kind === 'slot') return replaced(tree, of, piece)
  if (kind === 'term') {
    const [terms, signs] = of.kind === 'sum' ? [of.parts, of.signs!] : [[of], ['+']]
    const [more, before] = piece.kind === 'sum' ? [piece.parts, piece.signs!] : [[piece], ['+']]
    return replaced(tree, of, sum(between(terms, index, more), between(signs, index, before)))
  }
  const factors = of.kind === 'product' ? of.parts : [of]
  return replaced(tree, of, product(between(factors, index, piece.kind === 'product' ? piece.parts : [piece])))
}

