import { isFunction } from './row'
import { call, fraction, integral, isSame, matrix, name, number, power, product, relation, root, slot, sum, total, type Tree } from './tree'

/**
 * Formulas in Python, when they have a value, and back. Without an integral, a sum or a matrix it is a formula as
 * `toPython` in `src/core/code/formula.ts` gives it. The integral is the function `quad` of SciPy, and Σ is a loop.
 */

export type Python = { code: string } | { problem: string }

class PythonError extends Error {}
const fail = (problem: string): never => { throw new PythonError(problem) }

const ONE = number('1')
const isWhole = (tree: Tree) => tree.kind === 'number' && /^\d{1,15}$/.test(tree.text!)
/** `lambda` is a word of Python itself. */
const nameInPython = (text: string) => (text === 'lambda' ? 'lam' : text)

/** Whether the value is a matrix, which has a multiplication of its own. */
function isMatrix({ kind, parts }: Tree): boolean {
  if (kind === 'matrix') return true
  return kind === 'sum' || kind === 'product' ? parts.some(isMatrix) : kind === 'fraction' || kind === 'total' ? isMatrix(parts[0]) : false
}

const inBrackets = (tree: Tree, ...kinds: Tree['kind'][]) => (kinds.includes(tree.kind) ? `(${write(tree)})` : write(tree))

function variableOf(tree: Tree): string {
  return tree.kind === 'name' ? nameInPython(tree.text!) : fail('The variable has to be one name.')
}

function write(tree: Tree): string {
  const { kind, parts, text = '', signs = [], columns } = tree
  switch (kind) {
    case 'slot': return fail('A place is still empty.')
    case 'number': return /^(\d+\.?\d*|\.\d+)$/.test(text) ? text.replace(/^0+(?=\d)/, '') : fail(`${text} is not a number.`)
    case 'name': return nameInPython(text)
    case 'sum': return parts.map((term, index) => (index > 0 ? ` ${signs[index]} ` : signs[index] === '-' ? '-' : '') + inBrackets(term, 'sum', 'relation')).join('')
    case 'product': return parts.map((factor, index) => {
      const code = index > 0 ? inBrackets(factor, 'sum', 'relation', 'product', 'fraction') : inBrackets(factor, 'sum', 'relation', 'product')
      if (index === 0) return code
      return (isMatrix(factor) && parts.slice(0, index).some(isMatrix) ? '@' : '*') + code
    }).join('')
    case 'fraction': {
      const [top, bottom] = parts
      if (isMatrix(bottom)) fail('Nothing can be divided by a matrix.')
      return `${inBrackets(top, 'sum', 'relation')}/${inBrackets(bottom, 'sum', 'relation', 'product', 'fraction')}`
    }
    case 'power': {
      const [base, exponent] = parts
      if (parts.some(isMatrix)) fail('The power of a matrix has no sign in Python. Use np.linalg.matrix_power.')
      return `${inBrackets(base, 'sum', 'relation', 'product', 'fraction', 'power')}**${inBrackets(exponent, 'sum', 'relation', 'product', 'fraction', 'power')}`
    }
    case 'root': {
      const [inside, index] = parts
      if (parts.some(isMatrix)) fail('A matrix has no root here.')
      if (!index) return `sqrt(${write(inside)})`
      return index.text === '3' ? `cbrt(${write(inside)})` : `power(${write(inside)}, ${write(fraction(ONE, index))})`
    }
    case 'function': {
      if (parts.some(isMatrix)) fail(`Python would take ${text} of each number in the matrix.`)
      return `${text}(${parts.map(write).join(', ')})`
    }
    case 'integral': {
      const [inside, variable, from, to] = parts
      if (!from || !to) return fail('An integral without limits is a function and not a number.')
      if (isMatrix(inside)) fail('The integral of a matrix cannot be calculated.')
      return `quad(lambda ${variableOf(variable)}: ${write(inside)}, ${write(from)}, ${write(to)})[0]`
    }
    case 'total': {
      const [inside, variable, from, to] = parts
      // Python leaves out the end of a range
      const end = isWhole(to) ? String(Number(to.text) + 1) : `${inBrackets(to, 'relation')} + 1`
      return `sum(${write(inside)} for ${variableOf(variable)} in range(${inBrackets(from, 'relation')}, ${end}))`
    }
    case 'matrix': {
      const lines = Array.from({ length: parts.length / columns! }, (_, line) => `[${parts.slice(line * columns!, (line + 1) * columns!).map(write).join(', ')}]`)
      return `np.array([${lines.join(', ')}])`
    }
    case 'relation':
      if (signs.includes('=')) fail('An equation has no value.')
      if (signs.includes(',')) fail('More than one formula has no value.')
      return parts.map((side, index) => (index > 0 ? ` ${signs[index - 1]} ` : '') + inBrackets(side, 'relation')).join('')
  }
}

/** Runs what can fail with a message for the user. */
function trying<T>(work: () => T): T | { problem: string } {
  try {
    return work()
  } catch (error) {
    if (error instanceof PythonError) return { problem: error.message }
    if (error instanceof RangeError) return { problem: 'The formula has too many levels in each other.' }
    throw error
  }
}

export const pythonOf = (tree: Tree): Python => trying(() => ({ code: write(tree) }))

// ---- Reading

const TOKEN = /\s*(?:(\d+\.?\d*|\.\d+)(?:[eE]([+-]?\d+))?|((?:(?:np|math)\.)?[\p{L}_][\p{L}\p{N}_]*)|(\*\*|\/\/|<=|>=|==|!=|[-+*/%<>()[\],@:&|~])|(\S))/uy
interface Token { kind: 'number' | 'name' | 'sign'; text: string; exponent?: string }
const COMPARISONS = new Set(['<', '>', '<=', '>=', '!='])

function tokensOf(code: string): Token[] {
  const tokens: Token[] = []
  TOKEN.lastIndex = 0
  for (let match = TOKEN.exec(code); match; match = TOKEN.exec(code)) {
    const [, digits, exponent, word, sign, other] = match
    if (other) fail(`The character "${other}" is not known here.`)
    tokens.push(digits ? { kind: 'number', text: digits, exponent } : word ? { kind: 'name', text: word.replace(/^(np|math)\./, '') } : { kind: 'sign', text: sign })
  }
  return tokens
}

function read(code: string): Tree {
  const tokens = tokensOf(code)
  let at = 0
  const isNext = (text: string) => tokens[at]?.text === text && tokens[at].kind !== 'number'
  const take = (text: string) => (isNext(text) ? (at++, true) : false)
  const need = (...all: string[]) => {
    for (const text of all) if (!take(text)) fail(tokens[at] ? `There is ${tokens[at].text} where ${text} has to be.` : `${text} is missing at the end.`)
  }

  function readSides(): Tree {
    const sides = [readSum()]
    const signs: string[] = []
    while (tokens[at]?.kind === 'sign' && COMPARISONS.has(tokens[at].text)) {
      signs.push(tokens[at++].text)
      sides.push(readSum())
    }
    return relation(sides, signs)
  }

  /** The minus before a term is a sign of the sum, as on paper. */
  function readSum(): Tree {
    const terms: Tree[] = []
    const signs: string[] = []
    let sign = '+'
    do {
      while (isNext('+') || isNext('-')) if (tokens[at++].text === '-') sign = sign === '-' ? '+' : '-'
      signs.push(sign)
      terms.push(readProduct())
      sign = '+'
    } while (isNext('+') || isNext('-'))
    return sum(terms, signs)
  }

  function readProduct(): Tree {
    let factors = [readFactor()]
    for (;;) {
      if (take('*') || take('@')) factors.push(readFactor())
      else if (take('/')) factors = [fraction(product(factors), readFactor())]
      else return product(factors)
    }
  }

  function readFactor(): Tree {
    if (take('+')) return readFactor()
    if (take('-')) {
      const inside = readFactor()
      return sum([inside], ['-'])
    }
    const base = readPrimary()
    return take('**') ? power(base, readFactor()) : base
  }

  /** Up to the bracket that closes. */
  function readInputs(): Tree[] {
    const inputs = [readSides()]
    while (take(',')) inputs.push(readSides())
    need(')')
    return inputs
  }

  function readTotal(): Tree {
    const inside = readSides()
    need('for')
    const variable = readName()
    need('in', 'range', '(')
    const from = readSum()
    need(',')
    const end = readSum()
    need(')', ')')
    if (isWhole(end)) return total(inside, variable, from, number(String(Number(end.text) - 1)))
    if (end.kind !== 'sum' || end.signs!.at(-1) !== '+' || !isSame(end.parts.at(-1)!, ONE)) fail('The end of the range has to be a number, or something + 1.')
    return total(inside, variable, from, sum(end.parts.slice(0, -1), end.signs!.slice(0, -1)))
  }

  function readMatrix(): Tree {
    need('(', '[')
    const lines: Tree[][] = []
    do {
      need('[')
      const line = [readSides()]
      while (take(',')) line.push(readSides())
      need(']')
      lines.push(line)
    } while (take(','))
    need(']', ')')
    if (lines.some(line => line.length !== lines[0].length)) fail('Every row of a matrix needs the same number of cells.')
    return matrix(lines[0].length, lines.flat())
  }

  const readName = () => (tokens[at]?.kind === 'name' ? name(tokens[at].text === 'lam' ? (at++, 'lambda') : tokens[at++].text) : fail('A name is missing.'))

  function readIntegral(): Tree {
    need('(', 'lambda')
    const variable = readName()
    need(':')
    const inside = readSides()
    need(',')
    const from = readSides()
    need(',')
    const to = readSides()
    need(')', '[')
    if (tokens[at++]?.text !== '0') fail('quad gives two numbers, and the first one is the integral.')
    need(']')
    return integral(inside, variable, [from, to])
  }

  function readCall(text: string): Tree {
    if (text === 'array') return readMatrix()
    if (text === 'quad') return readIntegral()
    if (text === 'sum') {
      need('(')
      return readTotal()
    }
    need('(')
    const inputs = readInputs()
    const [first, second] = inputs
    const isOne = inputs.length === 1
    if (text === 'sqrt' && isOne) return root(first)
    if (text === 'cbrt' && isOne) return root(first, number('3'))
    if ((text === 'power' || text === 'pow') && inputs.length === 2) {
      return second.kind === 'fraction' && isSame(second.parts[0], ONE) ? root(first, second.parts[1]) : power(first, second)
    }
    return call(text, ...inputs)
  }

  function readPrimary(): Tree {
    const token = tokens[at] ?? fail('Something is missing at the end.')
    if (token.kind === 'number') {
      at++
      if (token.exponent === undefined) return number(token.text)
      const exponent = Number(token.exponent)
      const shift = power(number('10'), exponent < 0 ? sum([number(String(-exponent))], ['-']) : number(String(exponent)))
      return product([number(token.text), shift])
    }
    if (token.kind === 'name') {
      const { text } = token
      if (['if', 'else', 'and', 'or', 'not'].includes(text)) fail(`"${text}" has no sign in a formula.`)
      if (tokens[at + 1]?.text === '(' && (isFunction(text) || ['array', 'quad', 'sum'].includes(text))) {
        at++
        return readCall(text)
      }
      return readName()
    }
    if (take('(')) {
      const inside = readSides()
      need(')')
      return inside
    }
    return fail(`"${token.text}" cannot stand here.`)
  }

  if (tokens.length === 0) return slot()
  const tree = readSides()
  if (at < tokens.length) fail(`"${tokens[at].text}" cannot stand here.`)
  return tree
}

export const treeOfPython = (code: string): Tree | { problem: string } => trying(() => read(code))
