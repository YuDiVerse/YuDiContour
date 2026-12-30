import { call, fraction, integral, matrix, name, number, power, product, relation, root, sum, total, type Tree } from '../../../src/core/formula/tree'

/** Random formulas, the same ones in every run. */
export function randomFormulas(seed: number, canBeEquation = false) {
  let state = seed
  const random = () => {
    // The generator "mulberry32"
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
  const below = (count: number) => Math.floor(random() * count)
  const oneOf = <T>(all: readonly T[]) => all[below(all.length)]
  const many = <T>(least: number, most: number, make: () => T) => Array.from({ length: least + below(most - least + 1) }, make)

  const variable = () => name(oneOf(['x', 'y', 't', 'k', 'd', 'theta', 'lambda', 'x_1']))
  const leaf = () => (random() < 0.45 ? number(oneOf(['0', '1', '2', '3', '10', '2.5', '.5', '144'])) : name(oneOf(['x', 'y', 'a', 'd', 'e', 'pi', 'theta', 'lambda', 'inf', 'speed', 'x_1', 'x_max', 'v_theta'])))
  const signs = (count: number, first = random() < 0.25 ? '-' : '+') => [first, ...Array.from({ length: count - 1 }, () => oneOf(['+', '-']))]

  /** `isNumber`: without a matrix, for the places where Python has none. */
  function make(depth: number, isNumber: boolean): Tree {
    if (depth === 0 || random() < 0.12) return leaf()
    const part = () => make(depth - 1, true)
    switch (below(isNumber ? 11 : 13)) {
      case 0: case 1: { const terms = many(2, 4, part); return sum(terms, signs(terms.length)) }
      case 2: return sum([part()], ['-'])
      case 3: case 4: return product(many(2, 4, part))
      case 5: return fraction(part(), part())
      case 6: return power(part(), part())
      case 7: return random() < 0.6 ? root(part()) : root(part(), random() < 0.5 ? number('3') : part())
      case 8: return random() < 0.2 ? call(oneOf(['hypot', 'min', 'arctan2']), part(), part()) : call(oneOf(['sin', 'cos', 'tan', 'exp', 'ln', 'log10', 'arcsin', 'sinh', 'abs', 'floor']), part())
      case 9: return integral(part(), variable(), [part(), part()])
      case 10: return total(part(), variable(), part(), part())
      case 11: { const columns = 1 + below(3); return matrix(columns, Array.from({ length: columns * (1 + below(3)) }, part)) }
      default: return product([part(), make(depth - 1, false), make(depth - 1, false)])
    }
  }
  return (depth = 1 + below(4)): Tree => {
    if (canBeEquation && random() < 0.5) {
      const sides = many(2, 3, () => make(depth, false))
      return relation(sides, sides.slice(1).map(() => oneOf(['=', '=', '<', '<=', '!=', ','])))
    }
    return make(depth, false)
  }
}
