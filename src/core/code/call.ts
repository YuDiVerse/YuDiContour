/**
 * Reads and writes one line of code that calls a function, such as `draw([2, 1], color='#ff0000')`. The
 * forms and the object list use it. A line that is anything else is left to the code editor.
 */

export type Literal = number | string | boolean | null | Literal[]

export interface Argument {
  /** As it stands in the code. */
  text: string
  /** Undefined when it has to be calculated, such as `2*a`. */
  value: Literal | undefined
}

export interface Call {
  name: string
  positional: Argument[]
  named: ReadonlyMap<string, Argument>
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const NUMBER = /^[-+]?(?:\d[\d_]*\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/
const STRING = /^(r|R)?(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")$/
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', '\\': '\\', "'": "'", '"': '"' }

/** The parts between the commas that are in no bracket and no text. Null when the brackets do not fit. */
function split(text: string): string[] | null {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < text.length; index++) {
    const letter = text[index]
    if (letter === "'" || letter === '"') {
      do index += text[index] === '\\' ? 2 : 1
      while (index < text.length && text[index] !== letter)
      if (index >= text.length) return null
    } else if ('([{'.includes(letter)) depth++
    else if (')]}'.includes(letter)) {
      if (--depth < 0) return null
    } else if (letter === '#') return null
    else if (letter === ',' && depth === 0) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }
  if (depth !== 0) return null
  const last = text.slice(start)
  // A comma at the end is allowed
  if (last.trim() !== '') parts.push(last)
  return parts.map(part => part.trim())
}

function literalOf(text: string): Literal | undefined {
  if (NUMBER.test(text)) return Number(text.replaceAll('_', ''))
  if (text === 'True' || text === 'False') return text === 'True'
  if (text === 'None') return null
  const string = STRING.exec(text)
  if (string) {
    const inside = string[2] ?? string[3]
    return string[1] ? inside : inside.replace(/\\(.)/g, (whole, letter: string) => ESCAPES[letter] ?? whole)
  }
  if (!text.startsWith('[') || !text.endsWith(']')) return undefined
  const values = split(text.slice(1, -1))?.map(literalOf)
  return values?.every(value => value !== undefined) ? values : undefined
}

/** The parts of a list as they stand in the code: `[a, 2*b]` has the parts `a` and `2*b`. */
export const partsOf = ({ text }: Argument): string[] | null =>
  text.startsWith('[') && text.endsWith(']') ? split(text.slice(1, -1)) : null

/** Null when the line is not exactly one call. */
export function readCall(line: string): Call | null {
  const match = /^([A-Za-z_][A-Za-z0-9_]*)\((.*)\)$/s.exec(line.trim())
  const parts = match && split(match[2])
  if (!parts || parts.includes('')) return null
  const positional: Argument[] = []
  const named = new Map<string, Argument>()
  for (const part of parts) {
    const [, name, text] = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)\s*(.*)$/s.exec(part) ?? []
    if (name) named.set(name, { text, value: literalOf(text) })
    else if (named.size > 0 || part.startsWith('*')) return null
    else positional.push({ text: part, value: literalOf(part) })
  }
  return { name: match[1], positional, named }
}

/** `v = draw([2, 1])` is a drawing with a name. The first part is empty when it has none. */
export function splitName(line: string): [name: string, call: string] {
  const [, name, call] = /^([A-Za-z_][A-Za-z0-9_]*\s*=(?!=)\s*)(.*)$/s.exec(line) ?? []
  return name === undefined ? ['', line] : [name, call]
}

/** The call of a function that stands somewhere in a line, such as in `play(p.to(plot('sin(x)', -5, 5)))`. Null when there is none, or more than one. */
export function findCall(line: string, name: string): Call | null {
  const places = [...line.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, 'g'))]
  if (places.length !== 1) return null
  const [{ index }] = places
  for (let end = line.indexOf(')', index); end !== -1; end = line.indexOf(')', end + 1)) {
    const call = readCall(line.slice(index, end + 1))
    if (call) return call
  }
  return null
}

/** A text of Python. Backslashes are doubled, so every formula stays as it is. */
export const pythonText = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`

/** The same for LaTeX, which has many backslashes. After an r they stand alone. */
export const rawText = (text: string) => (text.includes('\\') && !/['\n]|\\$/.test(text) ? `r'${text}'` : pythonText(text))

export function writeCall(name: string, positional: readonly string[], named: Readonly<Record<string, string | undefined>> = {}): string {
  const extra = Object.entries(named).flatMap(([key, value]) => (value === undefined ? [] : [`${key}=${value}`]))
  return `${name}(${[...positional, ...extra].join(', ')})`
}

export const isName = (text: string) => NAME.test(text)

// Lines. They count from 1, as in the messages of Python

export const lineOf = (code: string, line: number): string | undefined => code.split('\n')[line - 1]

/** The code with other text in the place of a line. Null takes the line away. */
export function replaceLine(code: string, line: number, text: string | null): string {
  const lines = code.split('\n')
  lines.splice(line - 1, 1, ...(text === null ? [] : [text]))
  return lines.join('\n')
}

/** Adds a line at the end, without empty lines before it. */
export function appendLine(code: string, text: string): string {
  const before = code.trimEnd()
  return before ? `${before}\n${text}` : text
}
