import { ringBetween, type RingPair } from '../math/rings'
import type { Vec2 } from '../math/vec'
import { boxOfGlyph, polygonShape, type FormulaOutline, type Glyph, type Shape } from './outline'
import { bareLatex, partsNamed, signsIn } from './parts'
import { alignRingsOf } from './rings'

/**
 * One formula on its way to another. Signs that both have move to their new places, as long rows as possible, and what
 * the author has named belongs together too. Of the rest, a sign turns into another one of its kind, and what is left
 * fades. The picture of a moment is an outline like every other one.
 */

export interface GlyphPair {
  from: number
  to: number
  /** What moves together has the same number. */
  group: number
  /** The rings between two signs that do not look the same. */
  rings?: readonly RingPair[]
}

export interface Pairing {
  pairs: readonly GlyphPair[]
  leaving: readonly number[]
  arriving: readonly number[]
  /** How far a group goes up on its way, so that it does not run through another one. By its number. */
  lifts: readonly number[]
}

/** Two texts of LaTeX: what is called so in the first formula becomes the other one in the second. */
export type Names = readonly (readonly [from: string, to: string])[]

/** Longer formulas fade. Their signs are too small to follow, and comparing them would take longer than a picture may. */
const MOST_SIGNS = 400
/** Of the size of the text. */
const LIFT = 0.75

function areSameShape(a: Shape, b: Shape): boolean {
  if (a === b) return true
  return a.commands.length === b.commands.length && a.points.length === b.points.length &&
    a.commands.every((value, index) => value === b.commands[index]) && a.points.every((value, index) => value === b.points[index])
}

const areSame = (a: Glyph, b: Glyph) => a.role === b.role && areSameShape(a.shape, b.shape)

const middleOf = (glyph: Glyph): Vec2 => {
  const box = boxOfGlyph(glyph)
  return box ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2] : glyph.at
}

/** Finds rows of equal signs in two lists, the longest first and then the nearest. `take` gets each pair. */
function takeRows(a: FormulaOutline, b: FormulaOutline, from: readonly number[], to: readonly number[], take: (one: number, other: number) => void) {
  const [restA, restB] = [new Set(from), new Set(to)]
  const isSame = from.map(one => to.map(other => areSame(a.glyphs[one], b.glyphs[other])))
  for (;;) {
    let best = { length: 0, far: Infinity, first: 0, second: 0 }
    /** How long the row is that ends here. */
    let before = new Int32Array(to.length + 1)
    for (let first = 0; first < from.length; first++) {
      const row = new Int32Array(to.length + 1)
      for (let second = 0; second < to.length; second++) {
        if (!isSame[first][second] || !restA.has(from[first]) || !restB.has(to[second])) continue
        const length = row[second + 1] = before[second] + 1
        if (length < best.length) continue
        const [one, other] = [a.glyphs[from[first]], b.glyphs[to[second]]]
        // Not only the place counts: an exponent rather stays one
        const far = Math.abs(one.at[0] - a.width / 2 - other.at[0] + b.width / 2) + 4 * Math.abs(one.at[1] - other.at[1]) + 10 * Math.abs(Math.log(one.scale[1] / other.scale[1] || 1))
        if (length > best.length || far < best.far) best = { length, far, first: first - length + 1, second: second - length + 1 }
      }
      before = row
    }
    if (best.length === 0) return
    for (let index = 0; index < best.length; index++) {
      const [one, other] = [from[best.first + index], to[best.second + index]]
      restA.delete(one)
      restB.delete(other)
      take(one, other)
    }
  }
}

/** The parts of a formula with more than one sign, by their LaTeX. */
function partsOf(formula: FormulaOutline): Map<string, number[][]> {
  const found = new Map<string, number[][]>()
  formula.parts.forEach(({ latex }, index) => {
    const signs = signsIn(formula, [index])
    const name = bareLatex(latex)
    if (signs.length > 1) found.set(name, [...(found.get(name) ?? []), signs])
  })
  return found
}

const all = ({ glyphs }: FormulaOutline) => glyphs.map((_, index) => index)

export function matchFormulas(a: FormulaOutline, b: FormulaOutline, names: Names = []): Pairing {
  const pairs: GlyphPair[] = []
  const [usedA, usedB] = [new Set<number>(), new Set<number>()]
  const take = (from: number, to: number, rings?: readonly RingPair[]) => {
    usedA.add(from)
    usedB.add(to)
    pairs.push({ from, to, group: 0, ...(rings && { rings }) })
  }
  const isFree = (used: ReadonlySet<number>, glyphs: readonly Glyph[]) => (index: number) => !used.has(index) && glyphs[index].role !== 'frame'
  /** What does not look the same turns into another sign, in the order of reading. */
  const turn = (from: readonly number[], to: readonly number[]) => {
    const role = (glyphs: readonly Glyph[], index: number) => glyphs[index].role
    const rest = [...to]
    for (const one of from) {
      const at = rest.findIndex(other => role(a.glyphs, one) === role(b.glyphs, other))
      if (at < 0) continue
      const [other] = rest.splice(at, 1)
      const rings = alignRingsOf(a.glyphs[one], b.glyphs[other])
      if (!rings) continue
      take(one, other, rings)
    }
  }

  if (Math.max(a.glyphs.length, b.glyphs.length) <= MOST_SIGNS) {
    for (const [from, to] of names) {
      const [ones, others] = [partsNamed(a, from), partsNamed(b, to)]
      ones.forEach((one, index) => {
        // Two of them can become the same one
        const other = others[Math.min(index, others.length - 1)] as readonly number[] | undefined
        if (!other || one.some(sign => usedA.has(sign))) return
        const before = pairs.length
        takeRows(a, b, one, other, take)
        turn(one.filter(isFree(usedA, a.glyphs)), other.filter(sign => !pairs.slice(before).some(pair => pair.to === sign)))
      })
    }
    // A whole part stays together. Without this, the 2 of a^2 could go with the = behind it
    const [partsA, partsB] = [partsOf(a), partsOf(b)]
    const shared = [...partsA].flatMap(([name, ones]) => ones.map(one => ({ one, others: partsB.get(name) ?? [] }))).sort((one, other) => other.one.length - one.one.length)
    for (const { one, others } of shared) {
      if (one.some(sign => usedA.has(sign))) continue
      const other = others.find(signs => signs.length === one.length && !signs.some(sign => usedB.has(sign)))
      if (other?.every((sign, index) => areSame(a.glyphs[one[index]], b.glyphs[sign]))) one.forEach((sign, index) => { take(sign, other[index]) })
    }
    takeRows(a, b, all(a).filter(isFree(usedA, a.glyphs)), all(b).filter(isFree(usedB, b.glyphs)), take)
    turn(all(a).filter(isFree(usedA, a.glyphs)), all(b).filter(isFree(usedB, b.glyphs)))
  }
  // What stays beside each other moves as one
  pairs.sort((one, other) => one.from - other.from)
  pairs.forEach((pair, index) => {
    const before = pairs[index - 1] as GlyphPair | undefined
    pair.group = before ? before.group + Number(pair.from !== before.from + 1 || pair.to !== before.to + 1) : 0
  })
  return {
    pairs, lifts: liftsOf(a, b, pairs),
    leaving: all(a).filter(index => !usedA.has(index)), arriving: all(b).filter(index => !usedB.has(index)),
  }
}

/** Of two groups that change their sides, the smaller one goes over the other, and of two equal ones the first. */
function liftsOf(a: FormulaOutline, b: FormulaOutline, pairs: readonly GlyphPair[]): number[] {
  const groups = Array.from({ length: (pairs.at(-1)?.group ?? -1) + 1 }, (_, index) => {
    const own = pairs.filter(({ group }) => group === index)
    const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
    return { size: own.length, from: average(own.map(({ from }) => middleOf(a.glyphs[from])[0])), to: average(own.map(({ to }) => middleOf(b.glyphs[to])[0])) }
  })
  return groups.map((one, index) => {
    const crosses = groups.some((other, second) => second !== index && (one.from - other.from) * (one.to - other.to) < -1e-9 &&
      (one.size < other.size || (one.size === other.size && index < second)))
    return crosses ? LIFT : 0
  })
}

/** A colour between two others. Undefined is that of the whole formula. */
export type MixColour = (from: string | undefined, to: string | undefined, part: number) => string | undefined

/** What lies between two formulas. */
export function formulaBetween(a: FormulaOutline, b: FormulaOutline, { pairs, leaving, arriving, lifts }: Pairing, part: number, mixColour: MixColour): FormulaOutline {
  if (part <= 0) return a
  if (part >= 1) return b
  const between = (from: number, to: number) => from + part * (to - from)
  const width = between(a.width, b.width)
  // Both stand around the same middle
  const [shiftA, shiftB] = [(width - a.width) / 2, (width - b.width) / 2]
  const moved = ({ at, ...rest }: Glyph, shift: number, opacity: number): Glyph => ({ ...rest, at: [at[0] + shift, at[1]], opacity: opacity * (rest.opacity ?? 1) })
  const together = pairs.map(({ from, to, group, rings }): Glyph => {
    const [one, other] = [a.glyphs[from], b.glyphs[to]]
    const color = mixColour(one.color, other.color, part)
    const rest = { part: -1, ...(one.role && { role: one.role }), ...(color !== undefined && { color }) }
    const up = -4 * part * (1 - part) * lifts[group]
    if (rings) return { ...rest, shape: polygonShape(...rings.map(pair => ringBetween(pair, part))), scale: [1, 1], at: [between(shiftA, shiftB), up] }
    return {
      ...rest, shape: one.shape, scale: [between(one.scale[0], other.scale[0]), between(one.scale[1], other.scale[1])],
      at: [between(one.at[0] + shiftA, other.at[0] + shiftB), between(one.at[1], other.at[1]) + up],
    }
  })
  // The old ones are gone before the new ones are there, so that they do not lie on each other
  const [gone, come] = [Math.max(0, 1 - 2 * part), Math.max(0, 2 * part - 1)]
  return {
    width, ascent: between(a.ascent, b.ascent), descent: between(a.descent, b.descent), parts: [], meaning: part < 0.5 ? a.meaning : b.meaning,
    glyphs: [
      ...(gone > 0 ? leaving.map(index => moved(a.glyphs[index], shiftA, gone)) : []),
      ...(come > 0 ? arriving.map(index => moved(b.glyphs[index], shiftB, come)) : []), ...together,
    ],
    letters: [
      ...(gone > 0 ? a.letters.map(one => ({ ...one, at: [one.at[0] + shiftA, one.at[1]] as Vec2, opacity: gone })) : []),
      ...(come > 0 ? b.letters.map(one => ({ ...one, at: [one.at[0] + shiftB, one.at[1]] as Vec2, opacity: come })) : []),
    ],
  }
}
