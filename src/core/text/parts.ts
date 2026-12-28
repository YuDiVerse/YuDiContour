import type { FormulaOutline } from './outline'

/** Finds a part of a formula by its LaTeX. */

/** Spaces between commands say nothing, but the one after `\sin` in `\sin x` ends the command. */
export const plainLatex = (latex: string): string => latex.replace(/(\\[A-Za-z]+)\s+(?=[A-Za-z])/g, '$1\u0000').replace(/\s+/g, '').replaceAll('\u0000', ' ')

/** Without braces around the whole: `{a+b}` is `a+b`. */
export function bareLatex(latex: string): string {
  let text = plainLatex(latex)
  while (text.startsWith('{') && text.endsWith('}')) {
    let open = 0
    const end = [...text].findIndex(one => (open += one === '{' ? 1 : one === '}' ? -1 : 0) === 0)
    if (end !== text.length - 1) break
    text = text.slice(1, -1)
  }
  return text
}

/**
 * The signs of every place where the formula has this LaTeX, in the order of reading. It is a part of its own, such as `b^2`,
 * or several beside each other, such as `a + b` in `a + b = c`.
 */
export function partsNamed({ parts, glyphs }: FormulaOutline, latex: string): number[][] {
  const wanted = bareLatex(latex)
  if (!wanted) return []
  const children = new Map<number, number[]>()
  parts.forEach(({ parent }, index) => children.set(parent, [...(children.get(parent) ?? []), index]))
  const texts = parts.map(part => bareLatex(part.latex))
  const found: number[][] = []
  const visit = (parent: number) => {
    const all = children.get(parent) ?? []
    for (let first = 0; first < all.length; first++) {
      let last = first
      let text = texts[all[first]]
      while (text.length < wanted.length && wanted.startsWith(text) && last + 1 < all.length) text = plainLatex(`${text} ${texts[all[++last]]}`)
      if (text === wanted) {
        found.push(all.slice(first, last + 1))
        first = last
      } else visit(all[first])
    }
  }
  visit(-1)
  return found.map(roots => signsIn({ parts, glyphs }, roots)).filter(({ length }) => length > 0)
}

/** The signs of some parts and of everything in them. */
export function signsIn({ parts, glyphs }: Pick<FormulaOutline, 'parts' | 'glyphs'>, roots: readonly number[]): number[] {
  const isInside = (part: number): boolean => part >= 0 && (roots.includes(part) || isInside(parts[part].parent))
  return glyphs.flatMap(({ part }, index) => (isInside(part) ? [index] : []))
}
