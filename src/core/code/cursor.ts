/** Which call the cursor is in, so that the editor can explain it while the user writes. */

export interface CallAtCursor {
  name: string
  /** The number of the argument, or its name in `color='red'`. Null on the name of the function itself. */
  argument: number | string | null
}

interface Open {
  /** The name before the bracket, or null for any other bracket. */
  name: string | null
  commas: number
  /** Where the argument starts. */
  start: number
}

const NAME_BEFORE = /(?<![\w.])([A-Za-z_]\w*)\s*$/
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

/** Null outside of the calls of these functions. */
export function callAt(code: string, cursor: number, functions: ReadonlySet<string>): CallAtCursor | null {
  let [from, to] = [cursor, cursor]
  while (isLetter(code[from - 1])) from--
  while (isLetter(code[to])) to++
  const word = code.slice(from, to)
  if (functions.has(word) && code[from - 1] !== '.') return { name: word, argument: null }

  const open: Open[] = []
  for (let at = 0; at < cursor;) {
    const next = skip(code, at, cursor)
    if (next !== at) {
      at = next
      continue
    }
    const letter = code[at]
    if (letter === '(') open.push({ name: NAME_BEFORE.exec(code.slice(Math.max(0, at - 60), at))?.[1] ?? null, commas: 0, start: at + 1 })
    else if (letter === '[' || letter === '{') open.push({ name: null, commas: 0, start: at + 1 })
    else if (letter === ')' || letter === ']' || letter === '}') open.pop()
    else if (letter === ',' && open.length > 0) {
      const last = open[open.length - 1]
      last.commas++
      last.start = at + 1
    }
    at++
  }
  const call = open.filter(({ name }) => name !== null && functions.has(name)).at(-1)
  if (!call) return null
  const [, named] = /^\s*([A-Za-z_]\w*)\s*=(?!=)/.exec(code.slice(call.start, Math.max(to + 3, call.start))) ?? []
  return { name: call.name!, argument: named ?? call.commas }
}

/**
 * The code with another name for one of its variables, also in formulas that are texts. A name after a point belongs to
 * something else, and `size=` in a call is the name of an argument.
 */
export const renamed = (code: string, from: string, to: string): string =>
  code.replace(new RegExp(`(?<![\\w.#])${from}(?!\\w)(?!\\s*=(?!=))`, 'g'), () => to)
