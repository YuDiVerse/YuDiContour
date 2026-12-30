import { atom, isFunction, isLetter, isMissing, isOperator, nameAtom, rowOf, sign, startOfOperand, treeOf, type Atom, type Path, type Row } from './row'
import type { Tree } from './tree'
import { COMMANDS, GREEK_LETTERS, RELATIONS } from './words'

/** Formulas in LaTeX, and back. */

/** An empty place, which `readLatex` knows too. */
const EMPTY = '\\square'

function latexOfName(name: string): string {
  // While somebody types what is below it
  if (/^[^_]+_$/.test(name)) return `${latexOfName(name.slice(0, -1))}_{${EMPTY}}`
  const [, base, below] = /^([^_]+)_([^_]+)$/.exec(name) ?? []
  if (base) return `${latexOfName(base)}_{${/^\d+$/.test(below) ? below : latexOfName(below)}}`
  if (GREEK_LETTERS.has(name)) return `\\${name}`
  if (name === 'inf') return '\\infty'
  return [...name].length === 1 ? name : `\\mathrm{${name.replaceAll('_', '\\_')}}`
}

const latexOfFunction = (name: string) => COMMANDS[name] ?? `\\operatorname{${name}}`

/** Around the LaTeX of a sign, or of an empty place before the sign with this index. */
export type Marker = (latex: string, path: Path, index: number, isEmpty: boolean) => string

/** `mark` can put something around each sign, so that one finds it again in the picture. */
export function latexOfRow(row: Row, mark: Marker = latex => latex, path: Path = []): string {
  let text = ''
  const add = (latex: string) => { text += (/\\[A-Za-z]+$/.test(text) && /^[\p{L}]/u.test(latex) ? ' ' : '') + latex }
  for (let index = 0; index <= row.length; index++) {
    if (isMissing(row, index)) add(mark(EMPTY, path, index, true))
    const one = row[index]
    if (!one) break
    const inside = (which: number) => latexOfRow(one.rows[which], mark, [...path, [index, which]])
    /** With brackets when the formula would mean something else without. They are not in the row, so they look the same as those that are. */
    const body = () => (one.rows[0].some(isOperatorOfSum) ? `\\left(${inside(0)}\\right)` : inside(0))
    const latexOf = (): string => {
      switch (one.kind) {
        case 'sign': return one.text === '*' ? ' \\cdot ' : isOperator(one) ? ` ${RELATIONS[one.text] ?? one.text} ` : latexOfName(one.text)
        case 'name': return latexOfName(one.text)
        case 'function': return latexOfFunction(one.text)
        case 'brackets': return `\\left(${inside(0)}\\right)`
        case 'bars': return `\\left|${inside(0)}\\right|`
        case 'fraction': return `\\frac{${inside(0)}}{${inside(1)}}`
        // Two small numbers in a row are an error in LaTeX
        case 'power': return `${row[index - 1]?.kind === 'power' ? '{}' : ''}^{${inside(0)}}`
        case 'root': return one.rows.length > 1 ? `\\sqrt[${inside(1)}]{${inside(0)}}` : `\\sqrt{${inside(0)}}`
        case 'integral': return `\\int${one.rows.length > 2 ? `_{${inside(2)}}^{${inside(3)}}` : ''} ${body()}\\,\\mathrm{d}{${inside(1)}}`
        case 'total': {
          const all = `\\sum_{${inside(1)}=${inside(2)}}^{${inside(3)}} ${body()}`
          // What stands behind it would be added up too
          return row[index + 1] && !isOperatorOfSum(row[index + 1]) ? `\\left(${all}\\right)` : all
        }
        case 'matrix': {
          const lines = Array.from({ length: one.rows.length / one.columns! }, (_, line) => Array.from({ length: one.columns! }, (_, column) => inside(line * one.columns! + column)).join(' & '))
          return `\\begin{bmatrix}${lines.join(' \\\\ ')}\\end{bmatrix}`
        }
      }
    }
    // The base has to stand before the small number, and nothing around both
    add(one.kind === 'power' ? latexOf() : mark(latexOf(), path, index, false))
  }
  return text.trim().replace(/ {2,}/g, ' ')
}
const isOperatorOfSum = (one: Atom) => isOperator(one) && one.text !== '*'

export const latexOf = (tree: Tree): string => latexOfRow(rowOf(tree))

// ---- Reading

class LatexError extends Error {}

const TOKEN = /\\[A-Za-z]+|\\[^]|[^\s]/gu
const NOTHING = new Set(['\\,', '\\;', '\\:', '\\!', '\\ ', '~', '\\quad', '\\qquad', '\\displaystyle', '\\textstyle', '\\limits', EMPTY])
const SIGNS: Readonly<Record<string, string>> = {
  '+': '+', '-': '-', '−': '-', '*': '*', '\\cdot': '*', '\\times': '*', '·': '*', ...Object.fromEntries(Object.entries(RELATIONS).map(([text, latex]) => [latex, text])),
  '\\leq': '<=', '\\geq': '>=', '\\neq': '!=', '\\lt': '<', '\\gt': '>', '≤': '<=', '≥': '>=', '≠': '!=',
}
const FUNCTIONS = new Map(Object.entries(COMMANDS).filter(([name]) => !name.startsWith('log')).map(([name, latex]) => [latex, name]))
const LETTERS: Readonly<Record<string, string>> = { 'π': 'pi', 'θ': 'theta', 'φ': 'phi', '∞': 'inf', '\\infty': 'inf' }
const MATRICES = new Set(['bmatrix', 'pmatrix', 'matrix'])
const CLOSING: Readonly<Record<string, string>> = { '(': ')', '[': ']' }

function read(latex: string): Row {
  const tokens = latex.match(TOKEN) ?? []
  let at = 0
  const fail = (problem: string): never => { throw new LatexError(problem) }
  const take = (token: string) => (tokens[at] === token ? (at++, true) : false)
  const need = (token: string) => { if (!take(token)) fail(tokens[at] ? `There is ${tokens[at]} where ${token} has to be.` : `${token} is missing at the end.`) }
  // A formula that writes it upright can use d as a name too
  const isUpright = /\\mathrm\s*\{\s*d\s*\}/.test(latex)
  const isDifferential = () => (tokens[at] === '\\mathrm' && tokens.slice(at + 1, at + 4).join('') === '{d}') || (!isUpright && tokens[at] === 'd' && /^(\p{L}|\\[A-Za-z]+)$/u.test(tokens[at + 1] ?? ''))

  /** The words in `\mathrm{...}`. */
  function readWord(): string {
    need('{')
    let word = ''
    while (at < tokens.length && tokens[at] !== '}') word += tokens[at++].replace('\\_', '_')
    need('}')
    if (!/^[\p{L}\p{N}_]+$/u.test(word)) fail(`"${word.slice(0, 40)}" is not a name.`)
    return word
  }

  /** One sign, or everything in braces. */
  function readGroup(isInIntegral: boolean): Row {
    if (!take('{')) return tokens[at] === undefined ? fail('Something is missing at the end.') : readOne([], isInIntegral)
    const row = readRow(() => tokens[at] === '}', false)
    need('}')
    return row
  }

  function readFence(open: string, isLeft: boolean): Atom {
    const close = open === '|' ? '|' : CLOSING[open] ?? fail(`The bracket ${open} is not known here.`)
    const row = readRow(() => (isLeft ? tokens[at] === '\\right' : tokens[at] === close), false)
    if (isLeft) need('\\right')
    need(close)
    return atom(open === '|' ? 'bars' : 'brackets', [row])
  }

  /** `_{...}^{...}` in any order. */
  function readLimits(): { below?: Row; above?: Row } {
    const limits: { below?: Row; above?: Row } = {}
    for (;;) {
      while (NOTHING.has(tokens[at]) && tokens[at] !== EMPTY) at++
      if (!limits.below && take('_')) limits.below = readGroup(false)
      else if (!limits.above && take('^')) limits.above = readGroup(false)
      else return limits
    }
  }

  const withoutBrackets = (row: Row): Row => (row.length === 1 && row[0].kind === 'brackets' && row[0].rows[0].some(isOperatorOfSum) ? row[0].rows[0] : row)

  /** Reads what the next token begins. `before` is what already stands in the row. */
  function readOne(before: readonly Atom[], isInIntegral: boolean): Row {
    const token = tokens[at++]
    if (NOTHING.has(token)) return []
    if (/^[\d.]$/.test(token)) return [sign(token)]
    if (Object.hasOwn(SIGNS, token)) return [sign(SIGNS[token])]
    if (FUNCTIONS.has(token)) return [atom('function', [], FUNCTIONS.get(token))]
    if (Object.hasOwn(LETTERS, token)) return [nameAtom(LETTERS[token])]
    if (GREEK_LETTERS.has(token.slice(1)) || /^\p{L}$/u.test(token)) return [nameAtom(token.replace('\\', ''))]
    if (token in CLOSING || token === '|') return [readFence(token, false)]
    switch (token) {
      case '{': {
        at--
        const row = readGroup(isInIntegral)
        return row.length > 1 && tokens[at] === '^' ? [atom('brackets', [row])] : row
      }
      case '^': return [atom('power', [readGroup(isInIntegral)])]
      case '_': {
        const last = before.at(-1)
        const below = readGroup(isInIntegral)
        const text = below.map(one => one.text).join('')
        if (!last || !(isLetter(last) || last.kind === 'name') || !/^[\p{L}\p{N}]+$/u.test(text)) return fail('Only a name can have something small below it.')
        return [nameAtom(`${last.text}_${text}`)]
      }
      case '\\left': return [readFence(tokens[at++] ?? '', true)]
      case '\\frac': case '\\dfrac': case '\\tfrac': return [atom('fraction', [readGroup(isInIntegral), readGroup(isInIntegral)])]
      case '\\sqrt': {
        if (!take('[')) return [atom('root', [readGroup(isInIntegral)])]
        const which = readRow(() => tokens[at] === ']', false)
        need(']')
        return [atom('root', [readGroup(isInIntegral), which])]
      }
      case '\\log': {
        if (!take('_')) return [atom('function', [], 'log')]
        const base = readGroup(isInIntegral).map(one => one.text).join('')
        return base === '2' || base === '10' ? [atom('function', [], `log${base}`)] : fail(`The logarithm to the base ${base} is not known. Write \\frac{\\ln x}{\\ln ${base}}.`)
      }
      case '\\operatorname': case '\\mathrm': case '\\text': {
        const word = readWord()
        return [isFunction(word) ? atom('function', [], word) : nameAtom(word)]
      }
      case '\\int': {
        const { below, above } = readLimits()
        const body = withoutBrackets(readRow(isDifferential, true))
        if (at >= tokens.length) fail('The integral needs its variable at the end, such as \\,\\mathrm{d}x.')
        at += tokens[at] === 'd' ? 1 : 4
        const variable = readGroup(isInIntegral)
        return [atom('integral', [body, variable, ...(below || above ? [below ?? [], above ?? []] : [])])]
      }
      case '\\sum': {
        const { below = [], above = [] } = readLimits()
        const equals = below.findIndex(one => one.text === '=')
        if (equals < 0) fail('Below the sum there has to be where it begins, such as k=1.')
        const body = withoutBrackets(readRow(() => (isInIntegral && isDifferential()) || /^\\(right|end)$|^\\\\$|^[})\]|&]$/.test(tokens[at]) || (Object.hasOwn(SIGNS, tokens[at]) && SIGNS[tokens[at]] !== '*'), isInIntegral))
        return [atom('total', [body, below.slice(0, equals), below.slice(equals + 1), above])]
      }
      case '\\begin': {
        const name = readWord()
        if (!MATRICES.has(name)) fail(`\\begin{${name.slice(0, 40)}} is not known here.`)
        const lines: Row[][] = [[]]
        for (;;) {
          lines.at(-1)!.push(readRow(() => ['&', '\\\\', '\\end'].includes(tokens[at]), false))
          if (take('&')) continue
          if (!take('\\\\')) break
          lines.push([])
        }
        need('\\end')
        readWord()
        const columns = lines[0].length
        if (lines.some(line => line.length !== columns)) fail('Every row of a matrix needs the same number of cells.')
        return [atom('matrix', lines.flat(), '', columns)]
      }
      default: return fail(`${token} is not known here.`)
    }
  }

  function readRow(isEnd: () => boolean, isInIntegral: boolean): Row {
    const row: Atom[] = []
    while (at < tokens.length && !isEnd()) {
      if (take('/')) {
        const top = row.splice(startOfOperand(row, row.length))
        const bottom = [...readOne([], isInIntegral)]
        while (tokens[at] === '^') bottom.push(...readOne(bottom, isInIntegral))
        row.push(atom('fraction', [top, bottom]))
        continue
      }
      const replaces = tokens[at] === '_'
      const next = readOne(row, isInIntegral)
      if (replaces) row.pop()
      row.push(...next)
    }
    return row
  }

  return readRow(() => false, false)
}

/** The formula, or why it cannot be read. */
export function readLatex(latex: string): Row | { problem: string } {
  try {
    return read(latex)
  } catch (error) {
    if (error instanceof LatexError) return { problem: error.message }
    if (error instanceof RangeError) return { problem: 'The formula has too many levels in each other.' }
    throw error
  }
}

export function treeOfLatex(latex: string): Tree | { problem: string } {
  const row = readLatex(latex)
  return 'problem' in row ? row : treeOf(row).tree
}
