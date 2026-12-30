/** Which call the cursor is in, so that the editor can explain it while the user writes. */

export interface CallAtCursor {
  name: string
  /** The number of the argument, or its name in `color='red'`. Null on the name of the function itself. */
  argument: number | string | null
}

/** A call around the cursor, of whatever function. */
export interface CallAround extends CallAtCursor {
  /** `np.linspace`, or `.mean` when something else than names stands before the point, as in `f(1).mean(`. */
  name: string
  argument: number | string
  /** Right after the bracket. */
  open: number
}

interface Open {
  /** The name before the bracket, or null for any other bracket. */
  name: string | null
  commas: number
  /** Where the argument starts. */
  start: number
  open: number
}

const NAME_BEFORE = /((?:[\p{L}_][\p{L}\p{N}_]*\.)*[\p{L}_][\p{L}\p{N}_]*)[ \t]*$/u
/** After these a bracket belongs to a formula and not to a call. */
const NO_CALL = /^(and|as|assert|await|del|elif|else|except|for|from|if|import|in|is|lambda|not|or|raise|return|while|with|yield)$/
const isLetter = (letter: string | undefined) => letter !== undefined && /\w/.test(letter)

/** The end of a text or comment that starts here, or the start itself when there is none. */
function skip(code: string, at: number, end: number): number {
  if (code[at] === '#') {
    const line = code.indexOf('\n', at)
    return line === -1 ? end : line
  }
  if (code[at] !== '"' && code[at] !== "'") return at
  const quote = code.startsWith(code[at].repeat(3), at) ? code[at].repeat(3) : code[at]
  let index = at + quote.length
  while (index < end && !code.startsWith(quote, index)) {
    // A text with one quote ends with its line, so a forgotten quote does not hide the rest of the code
    if (quote.length === 1 && code[index] === '\n') return index
    index += code[index] === '\\' ? 2 : 1
  }
  return index + quote.length
}

/** The name of the function whose bracket is at this place. `def f(` is no call. */
function nameBefore(code: string, at: number): string | null {
  const text = code.slice(Math.max(0, at - 120), at)
  const name = NAME_BEFORE.exec(text)
  if (!name || NO_CALL.test(name[1]) || /\b(def|class)[ \t]+$/.test(text.slice(0, name.index))) return null
  // A method, and not our function with the same name
  return /\.\s*$/.test(text.slice(0, name.index)) ? `.${name[1]}` : name[1]
}

/** The brackets that are open at the cursor, from the outside in. */
function openAt(code: string, cursor: number): Open[] {
  const open: Open[] = []
  for (let at = 0; at < cursor;) {
    const next = skip(code, at, cursor)
    if (next !== at) {
      at = next
      continue
    }
    const letter = code[at]
    if (letter === '(') open.push({ name: nameBefore(code, at), commas: 0, start: at + 1, open: at + 1 })
    else if (letter === '[' || letter === '{') open.push({ name: null, commas: 0, start: at + 1, open: at + 1 })
    else if (letter === ')' || letter === ']' || letter === '}') open.pop()
    else if (letter === ',' && open.length > 0) {
      const last = open[open.length - 1]
      last.commas++
      last.start = at + 1
    }
    at++
  }
  return open
}

/** The number of the argument in this bracket, or its name. The name can go on after the cursor. */
function argumentIn(code: string, cursor: number, { start, commas }: Open): number | string {
  let end = cursor
  while (isLetter(code[end])) end++
  const [, named] = /^\s*([\p{L}_][\p{L}\p{N}_]*)\s*=(?!=)/u.exec(code.slice(start, Math.max(end + 3, start))) ?? []
  return named ?? commas
}

/** The calls around the cursor, from the outside in. */
export const callsAround = (code: string, cursor: number): CallAround[] =>
  openAt(code, cursor).flatMap(one => (one.name === null ? [] : [{ name: one.name, argument: argumentIn(code, cursor, one), open: one.open }]))

/** The call of one of these functions, or the function whose name the cursor touches. Null outside of them. */
export function callAt(code: string, cursor: number, functions: ReadonlySet<string>): CallAtCursor | null {
  let [from, to] = [cursor, cursor]
  while (isLetter(code[from - 1])) from--
  while (isLetter(code[to])) to++
  const word = code.slice(from, to)
  if (functions.has(word) && code[from - 1] !== '.') return { name: word, argument: null }
  const call = callsAround(code, cursor).filter(({ name }) => functions.has(name)).at(-1)
  return call ? { name: call.name, argument: call.argument } : null
}

export interface Argument {
  name: string
  /** As one writes it, such as `num=50`. */
  label: string
  /** `many` takes all that follow, `named` needs its name, and `others` takes every other name. */
  place: 'any' | 'many' | 'named' | 'others'
  about: string
}

/** Which of the arguments the user writes now, or -1. */
export function activeArgument(list: readonly Argument[], argument: number | string): number {
  if (typeof argument === 'string') {
    const index = list.findIndex(({ name, place }) => name === argument && (place === 'any' || place === 'named'))
    return index === -1 ? list.findIndex(({ place }) => place === 'others') : index
  }
  const many = list.findIndex(({ place }) => place === 'many')
  if (many !== -1 && argument >= many) return many
  return list[argument]?.place === 'any' ? argument : -1
}

/** A place as Python counts: lines from 1, and whole characters where JavaScript has two units for some. */
export function placeOf(code: string, offset: number): { line: number; column: number } {
  const before = code.slice(0, offset).split('\n')
  return { line: before.length, column: [...before.at(-1)!].length }
}

/** The other way, as a place in this line. */
export const unitsOf = (line: string, column: number): number => [...line].slice(0, column).join('').length
