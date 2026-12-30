/**
 * Formulas as people write them, such as `x²`, `2x`, `y = sin x` or `x^2 + y^2 = 4`, and the same in Python.
 * This file only rewrites text. Python still checks the result, so what is not understood here gets a
 * message there.
 */

import { fromPython, GREEK, SUPERSCRIPTS } from './fromPython'

/** What `sandbox/python/yudimath/_formula.py` knows. A test compares both. */
export const FORMULA_FUNCTIONS: ReadonlySet<string> = new Set((
  'sin cos tan arcsin arccos arctan arctan2 sinh cosh tanh arcsinh arccosh arctanh exp exp2 expm1 log log2 log10 log1p ' +
  'sqrt cbrt abs floor ceil trunc round sign minimum maximum hypot mod power where sinc heaviside deg2rad rad2deg square ' +
  'asin acos atan atan2 asinh acosh atanh ln min max pow cot sec csc').split(' '))
export const FORMULA_CONSTANTS: ReadonlySet<string> = new Set(['pi', 'e', 'tau', 'inf', 'nan'])
const WORDS = new Set(['if', 'else', 'and', 'or', 'not', 'np', 'math'])

export interface Formula {
  /** In Python. */
  code: string
  /** Names that are no variable, slider or function, in the order in which they appear. */
  unknown: string[]
  /** Why the text cannot be used. */
  problem?: string
}

export interface FormulaNames {
  variables: readonly string[]
  sliders?: readonly string[]
  /** The name that may stand on the left, as y in `y = x²`. Without one, an equation means left minus right. */
  result?: string
}

const REPLACED: readonly [RegExp, string][] = [
  [/[−–—]/g, '-'], [/[×·⋅∙]/g, '*'], [/÷/g, '/'], [/π/g, ' pi '], [/τ/g, ' tau '], [/√/g, ' sqrt '], [/∞/g, ' inf '],
  [/≤/g, '<='], [/≥/g, '>='], [/≠/g, '!='],
  [/\^/g, '**'],
]

const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|((?:(?:np|math)\.)?[\p{L}_][\p{L}\p{N}_]*)|(\*\*|\/\/|<=|>=|==|!=|[-+*/%<>()[\],|=&~.:])|(\S))/uy

interface Token {
  kind: 'number' | 'name' | 'function' | 'sign' | 'open' | 'close'
  text: string
}

const plain = (text: string, greek: typeof GREEK) => [...REPLACED, ...greek.map(([name, letter]): [RegExp, string] => [new RegExp(letter, 'g'), ` ${name} `])].reduce(
  (result, [from, to]) => result.replace(from, to),
  text.replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, power => `**(${[...power].map(digit => (digit === '⁻' ? '-' : SUPERSCRIPTS.indexOf(digit))).join('')})`))

/** `kx` means k·x when it has a variable or slider in it. A longer word is a name. */
function lettersOf(name: string, known: ReadonlySet<string>): string[] | null {
  if (name.length < 2 || name.length > 3 || /\d|_/.test(name)) return null
  const letters = [...name]
  return letters.some(letter => known.has(letter)) ? letters : null
}

function tokensOf(text: string, known: ReadonlySet<string>, unknown: Set<string>): Token[] | string {
  const tokens: Token[] = []
  /** For each open `|` or bracket: which one it is. */
  const open: string[] = []
  const endsValue = () => {
    const last = tokens.at(-1)
    return last !== undefined && (last.kind === 'number' || last.kind === 'name' || last.kind === 'close')
  }
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < text.length) {
    const match = TOKEN.exec(text)
    if (!match) break
    const [, number, name, sign, other] = match
    if (other) return `The character "${other}" has no meaning in a formula.`
    if (number) tokens.push({ kind: 'number', text: number })
    else if (name) {
      const short = name.replace(/^(np|math)\./, '')
      if (known.has(name) || FORMULA_CONSTANTS.has(short)) tokens.push({ kind: 'name', text: name })
      else if (FORMULA_FUNCTIONS.has(short)) tokens.push({ kind: 'function', text: name })
      else if (WORDS.has(name)) tokens.push({ kind: 'sign', text: name })
      else for (const part of lettersOf(name, known) ?? [name]) {
        tokens.push({ kind: 'name', text: part })
        if (!known.has(part) && !FORMULA_CONSTANTS.has(part)) unknown.add(part)
      }
    } else if (sign === '|') {
      if (open.at(-1) === '|' && endsValue()) {
        open.pop()
        tokens.push({ kind: 'close', text: ')' })
      } else {
        open.push('|')
        tokens.push({ kind: 'function', text: 'abs' }, { kind: 'open', text: '(' })
      }
    } else if (sign === '(' || sign === '[') {
      open.push(sign)
      tokens.push({ kind: 'open', text: '(' })
    } else if (sign === ')' || sign === ']') {
      if (open.pop() !== (sign === ')' ? '(' : '[')) return 'A bracket is closed that was not opened.'
      tokens.push({ kind: 'close', text: ')' })
    } else tokens.push({ kind: 'sign', text: sign })
  }
  if (open.length > 0) return open.at(-1) === '|' ? 'The second | is missing.' : 'A closing bracket is missing.'
  return tokens
}

/** What somebody has not finished typing. Python would say it too, but with words that are not about the formula. */
function missingIn(tokens: readonly Token[]): string | null {
  for (const [index, { kind, text }] of tokens.entries()) {
    const next = tokens[index + 1]
    if (next && next.kind !== 'close') continue
    if (kind === 'sign' && text !== ',') return `Something is missing after ${text === '**' ? 'the power sign' : text === '-' ? 'the minus sign' : `"${text}"`}.`
    if (kind === 'function') return `Write in brackets what ${text} is of.`
  }
  return null
}

const SPACED = new Set(['+', '-', '=', '==', '<', '>', '<=', '>=', '!=', 'if', 'else', 'and', 'or', 'not', '&'])

/** What `sin⁻¹` means. Of the other functions the power -1 is one divided by the value. */
const INVERSES: Record<string, (inside: string, prefix: string) => string> = {
  ...Object.fromEntries(['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh'].map(name =>
    [name, (inside: string, prefix: string) => `${prefix}arc${name}(${inside})`])),
  sec: inside => `arccos(1/(${inside}))`,
  csc: inside => `arcsin(1/(${inside}))`,
  // From 0 to pi, so it has no jump
  cot: inside => `(pi/2 - arctan(${inside}))`,
}

/** Writes the tokens as Python: `*` where it was left out, and brackets around the argument of `sin 2x`. */
function write(tokens: readonly Token[]): string {
  let at = 0
  let text = ''
  let isAfterValue = false

  function skipBrackets(): string {
    const start = at
    let depth = 0
    do {
      if (tokens[at].kind === 'open') depth++
      if (tokens[at].kind === 'close') depth--
      at++
    } while (depth > 0 && at < tokens.length)
    return write(tokens.slice(start + 1, at - 1))
  }

  /** What belongs to a function without brackets: `2x` in `sin 2x + 1`. */
  function readArgument(): string {
    const start = at
    if (tokens[at]?.text === '-') at++
    // `sin cos x`
    if (tokens[at]?.kind === 'function') {
      skipFunction()
      return write(tokens.slice(start, at))
    }
    while (at < tokens.length) {
      const { kind, text: sign } = tokens[at]
      if (kind === 'open') skipBrackets()
      else if (kind === 'number' || kind === 'name') at++
      else if (sign === '**') {
        at++
        if (tokens[at]?.text === '-') at++
      } else break
    }
    return write(tokens.slice(start, at))
  }

  function skipFunction() {
    at++
    if (tokens[at]?.kind === 'open') skipBrackets()
    else readArgument()
  }

  function readFunction(): string {
    const { text: name } = tokens[at++]
    let power = ''
    // sin²(x) is (sin x)²
    const isNegative = tokens[at]?.text === '**' && tokens[at + 1]?.text === '-' && tokens[at + 2]?.kind === 'number'
    if (isNegative || (tokens[at]?.text === '**' && (tokens[at + 1]?.kind === 'number' || tokens[at + 1]?.kind === 'open'))) {
      at += isNegative ? 2 : 1
      power = (isNegative ? '-' : '') + (tokens[at].kind === 'open' ? skipBrackets() : tokens[at++].text)
    }
    const inside = tokens[at]?.kind === 'open' ? skipBrackets() : readArgument()
    const [, prefix, short] = /^((?:np|math)\.)?(.*)$/.exec(name)!
    if (power === '-1' && Object.hasOwn(INVERSES, short)) return INVERSES[short](inside, prefix ?? '')
    if (power && !/^\w+$/.test(power)) power = `(${power})`
    return `${name}(${inside})${power && `**${power}`}`
  }

  while (at < tokens.length) {
    const token = tokens[at]
    if (token.kind === 'sign') {
      at++
      const isUnary = !isAfterValue && (token.text === '-' || token.text === '+')
      const isWord = /^[a-z]/.test(token.text)
      if (token.text === ',') text += ', '
      else if (isUnary) text += token.text
      else text += SPACED.has(token.text) || isWord ? `${text === '' || text.endsWith(' ') ? '' : ' '}${token.text} ` : token.text
      isAfterValue = false
      continue
    }
    if (isAfterValue) text += '*'
    if (token.kind === 'function') text += readFunction()
    else if (token.kind === 'open') {
      const inside = skipBrackets()
      // `x**(2)` comes from x², and needs no brackets
      text += text.endsWith('**') && /^\w+$/.test(inside) ? inside : `(${inside})`
    } else {
      text += token.text
      at++
    }
    isAfterValue = true
  }
  return text.trim()
}

/** The two sides of an equation. `==`, `<=` and the like are no equals signs. */
const sidesOf = (text: string) => text.split(/(?<![<>=!])=(?!=)/)

const isSum = (code: string) => {
  let depth = 0
  for (let index = 0; index < code.length; index++) {
    if ('(['.includes(code[index])) depth++
    else if (')]'.includes(code[index])) depth--
    else if (depth === 0 && code[index] === ' ') return true
  }
  return false
}

export function toPython(text: string, { variables, sliders = [], result }: FormulaNames): Formula {
  const known = new Set([...variables, ...sliders])
  const unknown = new Set<string>()
  const failed = (problem: string): Formula => ({ code: '', unknown: [], problem })
  if (!text.trim()) return failed('Write a formula.')

  const convert = (part: string): string | { problem: string } => {
    const tokens = tokensOf(part, known, unknown)
    if (typeof tokens === 'string') return { problem: tokens }
    if (tokens.length === 0) return { problem: 'One side of the equation is empty.' }
    const missing = missingIn(tokens)
    if (missing) return { problem: missing }
    return write(tokens)
  }

  const sides = sidesOf(plain(text, GREEK.filter(([name]) => known.has(name)))).map(side => side.trim())
  if (sides.length > 2) return failed('There is more than one equals sign.')
  if (sides.length === 2 && result) {
    const [left, right] = sides
    const isResult = (side: string) => side === result || /^[fgh]\s*\([\p{L}, ]*\)$/u.test(side)
    if (!isResult(left) && !isResult(right)) {
      return failed(`This is an equation, and here ${result} has to stand alone on one side. For other equations choose "Equation" above.`)
    }
    const code = convert(isResult(left) ? right : left)
    return typeof code === 'string' ? { code, unknown: [...unknown] } : failed(code.problem)
  }
  const codes: string[] = []
  for (const side of sides) {
    const code = convert(side)
    if (typeof code !== 'string') return failed(code.problem)
    codes.push(code)
  }
  const [left, right] = codes
  const code = right === undefined || right === '0' ? left : left === '0' ? right : `${left} - ${isSum(right) ? `(${right})` : right}`
  return { code, unknown: [...unknown] }
}

/** A formula or a number without the spaces, brackets and prefixes that `toPython` changes and that mean nothing. */
const bare = (code: string) => code.replace(/\s+|\b(np|math)\./g, '').replace(/\*\*\((\w+)\)/g, '**$1')

/** The text for a form, or null when the form would write something else back than what the code says. */
export function textForForm(code: string, variables: readonly string[] = []): string | null {
  const text = fromPython(code, variables)
  const back = toPython(text, { variables })
  return back.problem === undefined && bare(back.code) === bare(code) ? text : null
}

/** The names of NumPy for the short names of a formula. */
const IN_NUMPY: Record<string, string> = { asin: 'arcsin', acos: 'arccos', atan: 'arctan', atan2: 'arctan2', asinh: 'arcsinh', acosh: 'arccosh', atanh: 'arctanh', ln: 'log' }
const OF_PYTHON = new Set(['min', 'max', 'pow'])
const ONLY_IN_FORMULAS = new Set(['cot', 'sec', 'csc'])

/**
 * A number for the code itself, such as `2`, `2a` or `π/4`. There the functions belong to NumPy, while a
 * formula in quotes knows them by their short names.
 */
export function toValue(text: string, sliders: readonly string[] = []): Formula {
  // A comma in the place of the point, as in most of Europe
  const { code, unknown, problem } = toPython(text.trim() ? text.replace(/^(\s*[-−]?\d+),(\d+\s*)$/, '$1.$2') : '', { variables: [], sliders })
  if (problem) return { code, unknown, problem: text.trim() ? problem : 'Write a number.' }
  const missing = code.match(/[A-Za-z_]\w*/g)?.find(name => ONLY_IN_FORMULAS.has(name) && !sliders.includes(name))
  if (missing) return { code: '', unknown: [], problem: `${missing} can only be used in a formula.` }
  return {
    unknown,
    code: code.replace(/(?<![\w.])[A-Za-z_]\w*/g, name => {
      if (sliders.includes(name) || OF_PYTHON.has(name)) return name
      if (name === 'tau') return 'math.tau'
      return FORMULA_FUNCTIONS.has(name) || FORMULA_CONSTANTS.has(name) ? `np.${IN_NUMPY[name] ?? name}` : name
    }),
  }
}
