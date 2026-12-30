/**
 * A formula as a tree: what it says, and not how it looks. Brackets are not in it, because where they have to be follows
 * from the tree. Nothing here changes a tree. Each function gives a new one.
 */

export type Kind =
  | 'number' | 'name'
  /** A place that is still empty. */
  | 'slot'
  /** Terms with their signs. One term with a minus is a sum too. */
  | 'sum'
  | 'product'
  /** Top, bottom. */
  | 'fraction'
  /** Base, exponent. */
  | 'power'
  /** What is in it, and which root when it is not the square root. */
  | 'root'
  /** `text` is its name in Python. The parts are its inputs. */
  | 'function'
  /** What is integrated, the variable, and from and to when it has limits. */
  | 'integral'
  /** Σ: what is added up, the variable, from, to. */
  | 'total'
  /** Its cells, row by row. */
  | 'matrix'
  /** Sides with the signs between them, such as `=` or `<=`. */
  | 'relation'

export interface Tree {
  readonly kind: Kind
  readonly parts: readonly Tree[]
  /** The digits of a number, or a name as Python writes it: `theta`, `x_1`, `sin`. */
  readonly text?: string
  /** For a sum one before each term, `+` or `-`. For a relation one between two sides. */
  readonly signs?: readonly string[]
  readonly columns?: number
}

/** A new one each time, because a place is found by its identity. */
export const slot = (): Tree => ({ kind: 'slot', parts: [] })
export const number = (text: string): Tree => ({ kind: 'number', text, parts: [] })
export const name = (text: string): Tree => ({ kind: 'name', text, parts: [] })
export const fraction = (top: Tree, bottom: Tree): Tree => ({ kind: 'fraction', parts: [top, bottom] })
export const power = (base: Tree, exponent: Tree): Tree => ({ kind: 'power', parts: [base, exponent] })
export const root = (inside: Tree, index?: Tree): Tree => ({ kind: 'root', parts: index ? [inside, index] : [inside] })
export const call = (text: string, ...inputs: Tree[]): Tree => ({ kind: 'function', text, parts: inputs })
export const integral = (inside: Tree, variable: Tree, limits?: readonly [Tree, Tree]): Tree => ({ kind: 'integral', parts: [inside, variable, ...limits ?? []] })
export const total = (inside: Tree, variable: Tree, from: Tree, to: Tree): Tree => ({ kind: 'total', parts: [inside, variable, from, to] })
export const matrix = (columns: number, cells: readonly Tree[]): Tree => ({ kind: 'matrix', columns, parts: cells })

/** One term with a plus is the term itself, and nothing is an empty place. */
export function sum(terms: readonly Tree[], signs: readonly string[]): Tree {
  if (terms.length === 0) return slot()
  return terms.length === 1 && signs[0] === '+' ? terms[0] : { kind: 'sum', parts: terms, signs }
}
export const negative = (term: Tree): Tree => sum([term], ['-'])

export function product(factors: readonly Tree[]): Tree {
  if (factors.length === 0) return slot()
  return factors.length === 1 ? factors[0] : { kind: 'product', parts: factors }
}

export const relation = (sides: readonly Tree[], signs: readonly string[]): Tree => (sides.length === 1 ? sides[0] : { kind: 'relation', parts: sides, signs })

export function isSame(one: Tree, other: Tree): boolean {
  return one.kind === other.kind && one.text === other.text && one.columns === other.columns && one.parts.length === other.parts.length
    && (one.signs ?? []).every((sign, index) => sign === other.signs?.[index]) && one.parts.every((part, index) => isSame(part, other.parts[index]))
}

/** The parts from the whole tree down to `part`, or an empty list when it is not in the tree. */
export function wayTo(tree: Tree, part: Tree): Tree[] {
  if (tree === part) return [tree]
  for (const one of tree.parts) {
    const way = wayTo(one, part)
    if (way.length > 0) return [tree, ...way]
  }
  return []
}

const withPart = (tree: Tree, index: number, part: Tree): Tree => ({ ...tree, parts: tree.parts.map((one, at) => (at === index ? part : one)) })

/** Joins sums in sums where no bracket has to be, and products in products. */
function put(around: Tree, index: number, now: Tree): Tree {
  if (around.kind === 'sum' && now.kind === 'sum' && around.signs![index] === '+') {
    return sum([...around.parts.slice(0, index), ...now.parts, ...around.parts.slice(index + 1)], [...around.signs!.slice(0, index), ...now.signs!, ...around.signs!.slice(index + 1)])
  }
  if (around.kind === 'product' && now.kind === 'product') return product([...around.parts.slice(0, index), ...now.parts, ...around.parts.slice(index + 1)])
  return withPart(around, index, now)
}

/** The tree with something else in the place of `part`. */
export function replaced(tree: Tree, part: Tree, now: Tree): Tree {
  if (tree === part) return now
  const index = tree.parts.findIndex(one => wayTo(one, part).length > 0)
  if (index < 0) return tree
  const before = tree.parts[index]
  const after = replaced(before, part, now)
  return before === part || before.kind !== after.kind ? put(tree, index, after) : withPart(tree, index, after)
}
