import { statementsOf, tokensOf, type Statement, type Token } from './rename'
import { numberCode, readNumber } from './number'

/**
 * Which numbers of the code say where an object is, so that the pointer can move it and the code follows. It finds them by
 * their places in the text, and everything around them stays as it is: spaces, comments and other arguments.
 */

/** One coordinate, as it stands in the code. */
export interface Term {
  /** Its place in the code. */
  readonly from: number
  readonly to: number
  readonly text: string
  /** Of a number such as `2`, `-1.5` or `np.pi/4`. Null for everything else. */
  readonly value: number | null
  /** The slider that it is. */
  readonly slider: string | null
}

export type Part = 'tip' | 'start' | 'point' | 'column' | 'place'

/** One point of an object that can be moved. */
export interface Grip {
  readonly part: Part
  /** Which of the points or columns. */
  readonly index: number
  readonly terms: readonly Term[]
  /** Its place counts from here: the tip of a vector from its start. */
  readonly base?: readonly Term[]
  /** The code does not have this argument yet, and it is written here. The terms are zeros. */
  readonly insertAt?: number
}

export interface Movable {
  readonly grips: readonly Grip[]
  /** How many points the list has. When fewer or more are drawn, nobody knows which is which. */
  readonly count?: number
  /** The code keeps what the line gives, such as `size = fill_determinant(…)`, so a move can change more than this object. */
  readonly isUsed: boolean
}
/** Why nothing of it can be moved, as a sentence. */
export interface Fixed { readonly why: string }

/** The functions, by the type of what they draw. */
const FUNCTIONS: Readonly<Record<string, readonly string[]>> = {
  vector: ['draw'], points: ['draw_points'], determinant: ['fill_determinant'], text: ['show_text'], formula: ['show_formula', 'draw_matrix'],
}
/** The names of the arguments that say where something is, and their places. */
const ARGUMENTS: Readonly<Record<string, readonly [name: string, place: number]>> = {
  draw: ['vector', 0], draw_points: ['points', 0], fill_determinant: ['matrix', 0], show_text: ['location', 1], show_formula: ['location', 1], draw_matrix: ['location', 1],
}
/** The third argument of `draw`. */
const START: readonly [string, number] = ['start', 2]

const REPEATS = new Set(['for', 'while', 'async'])

export interface Item { name: string | null; from: number; to: number }

/** The end of some tokens. A text with fields ends after the last of them. */
export const endOf = (tokens: readonly Token[], { from, to }: Pick<Item, 'from' | 'to'>) =>
  tokens.slice(from, to).reduce((end, token) => Math.max(end, token.to ?? token.from + token.text.length), 0)

/** What stands between the commas of a bracket. */
export function itemsIn({ tokens, closing }: ReturnType<typeof tokensOf>, bracket: number): Item[] {
  const end = closing.get(bracket)!
  const items: Item[] = []
  let start = bracket + 1
  for (let index = start; index <= end; index++) {
    if (index < end && !(tokens[index].bracket === bracket && tokens[index].text === ',')) continue
    const isNamed = tokens[start + 1]?.text === '=' && tokens[start].kind === 'name'
    if (index > start) items.push(isNamed ? { name: tokens[start].text, from: start + 2, to: index } : { name: null, from: start, to: index })
    start = index + 1
  }
  return items
}

const calculated = (line: number, text: string) => `Line ${line} calculates its place from ${text}, so only the code can move it.`

/** The value of a number that stands in the code. */
export const constantOf = (text: string): number | null => readNumber(text.replace(/\b(?:np|numpy|math)\s*\.\s*(?=(?:pi|tau|e)\b)/g, ''))

/** The names that the code gives a value itself, so that they are no sliders any more. */
export function namesSetIn(tokens: readonly Token[], statements: readonly Statement[]): Set<string> {
  const names = new Set<string>()
  for (const { from, to } of statements) {
    const first = tokens[from].text
    const isImport = first === 'import' || first === 'from'
    let end = isImport ? to : ['def', 'class'].includes(first) ? from + 2 : from
    for (let index = from; index < to && !isImport; index++) {
      const { text, bracket } = tokens[index]
      if (bracket === -1 && ((first === 'for' && text === 'in') || (first === 'with' && text === ':') || /^([-+*/%@&|^]|\*\*|\/\/|<<|>>|:)?=$/.test(text))) end = Math.max(end, index)
    }
    for (let index = from; index < end; index++) if (tokens[index].kind === 'name') names.add(tokens[index].text)
  }
  // `(a := 2)`
  tokens.forEach(({ text }, index) => { if (text === ':=' && index > 0) names.add(tokens[index - 1].text) })
  return names
}

/** The number of the line that a place in the code is in. */
function lineAt(code: string, offset: number): number {
  let count = 1
  for (let at = code.indexOf('\n'); at !== -1 && at < offset; at = code.indexOf('\n', at + 1)) count++
  return count
}

/** The code read once, with the lines of each statement. */
export function readCode(code: string) {
  const { tokens, closing } = tokensOf(code)
  const statements = statementsOf(code, tokens)
  const spans = statements.map(one => [lineAt(code, tokens[one.from].from), lineAt(code, endOf(tokens, one) - 1)] as const)
  return {
    code, tokens, closing, statements, spans,
    /** The place of the bracket when the whole statement is one call, which can have a name: `v = draw(…)`. */
    callIn({ from, to }: Statement): { name: string | null; bracket: number } | null {
      const isNamed = tokens[from + 1]?.text === '='
      const first = isNamed ? from + 2 : from
      if (tokens[from].kind !== 'name' || tokens[first]?.kind !== 'name' || tokens[first + 1]?.text !== '(' || closing.get(first + 1) !== to - 1) return null
      return { name: isNamed ? tokens[from].text : null, bracket: first + 1 }
    },
    /** No other statement has a part of its lines. */
    isApart: (at: number) => !spans.some(([begin, end], index) => index !== at && begin <= spans[at][1] && end >= spans[at][0]),
  }
}
export type ReadCode = ReturnType<typeof readCode>

export interface Edit { from: number; to: number; text: string }

/** The code with other text at these places, which do not touch each other. When the last line goes, so does the end of the one before it. */
export function edited(code: string, edits: readonly Edit[]): string {
  const text = [...edits].sort((a, b) => b.from - a.from).reduce((now, { from, to, text }) => now.slice(0, from) + text + now.slice(to), code)
  return code.endsWith('\n') ? text : text.replace(/\n$/, '')
}

/** Takes the whole lines of a statement away. */
export function withoutLines({ code, spans }: ReadCode, at: number): Edit {
  const lines = code.split('\n')
  const start = (line: number) => lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0)
  return { from: start(spans[at][0]), to: Math.min(code.length, start(spans[at][1] + 1)), text: '' }
}

/** The header `with drawing() as v:` right before this statement, whose block has only this. */
export function blockOf({ tokens, statements }: ReadCode, at: number): { at: number; name: string } | null {
  const { from, to, indent } = statements[at - 1] ?? { from: 0, to: 0, indent: 0 }
  const words = tokens.slice(from, to).map(({ text }) => text)
  const isBlock = words.length === 7 && words.slice(0, 5).join(' ') === 'with drawing ( ) as' && words[6] === ':'
  return isBlock && indent === 0 && statements[at].indent > 0 && !((statements[at + 1]?.indent ?? 0) > 0) ? { at: at - 1, name: words[5] } : null
}

/**
 * The code without the call that begins in this line, or null when the line has more than that, or belongs to a loop, a function
 * or an animation. What an animation does with it goes too.
 */
export function withoutCall(code: string, line: number): string | null {
  const read = readCode(code)
  const { tokens, statements, spans, callIn, isApart } = read
  const at = spans.findIndex(([first]) => first === line)
  const call = at < 0 ? null : callIn(statements[at])
  if (!call || tokens[call.bracket - 1].text === 'play' || !isApart(at)) return null
  const block = blockOf(read, at)
  if ((statements[at].indent > 0 && !block) || (block && !isApart(block.at))) return null
  const names = [call.name, block?.name].filter(name => name != null)
  const isMeant = (from: number, to: number) => tokens.slice(from, to).some(({ kind, text }, index) => kind === 'name' && names.includes(text) && tokens[from + index - 1]?.text !== '.')
  const edits = [withoutLines(read, at), ...(block ? [withoutLines(read, block.at)] : [])]
  for (const [index, { from, to, indent }] of statements.entries()) {
    if (index === at || index === block?.at || !isMeant(from, to)) continue
    const other = callIn(statements[index])
    if (!other || other.name !== null || indent > 0 || tokens[other.bracket - 1].text !== 'play' || !isApart(index)) return null
    const items = itemsIn(read, other.bracket)
    const kept = items.filter(item => !isMeant(item.from, item.to))
    if (kept.every(({ name }) => name !== null)) edits.push(withoutLines(read, index))
    else {
      const texts = kept.map(({ name, from, to }) => `${name === null ? '' : `${name}=`}${code.slice(tokens[from].from, endOf(tokens, { from, to }))}`)
      edits.push({ from: tokens[other.bracket].from + 1, to: tokens[to - 1].from, text: texts.join(', ') })
    }
  }
  return edited(code, edits)
}

/**
 * What of an object the code can move. `line` is the one that drew it, and `type` the type of the object in the scene.
 * The caller knows that this line draws only this object.
 */
export function movableAt(code: string, line: number, type: string, sliders: readonly string[]): Movable | Fixed {
  const { tokens, closing } = tokensOf(code)
  const statements = statementsOf(code, tokens)
  const functions = FUNCTIONS[type]
  /** `size = fill_determinant(…)` */
  const callOf = ({ from }: Statement) => (tokens[from + 1]?.text === '=' && tokens[from].kind === 'name' ? from + 2 : from)
  // Another statement can stand before it, such as the header of a loop
  const at = statements.findIndex(one => functions?.includes(tokens[callOf(one)]?.text) && lineAt(code, tokens[one.from].from) === line)
  if (!functions || at < 0) return { why: `Line ${line} calculates its place, so only the code can move it.` }

  // The headers of the blocks around it, from the inside out
  let { indent } = statements[at]
  for (let before = at - 1; before >= 0 && indent > 0; before--) {
    if (statements[before].indent >= indent) continue
    ;({ indent } = statements[before])
    const word = tokens[statements[before].from].text
    if (REPEATS.has(word)) return { why: `Line ${line} is in a loop, so only the code can move it.` }
    if (word === 'def' || word === 'class') return { why: `Line ${line} is in a function, so only the code can move it.` }
  }

  const from = callOf(statements[at])
  const { to } = statements[at]
  const name = tokens[from].text
  if (tokens[from + 1]?.text !== '(' || closing.get(from + 1) !== to - 1) return { why: `Line ${line} calculates its place, so only the code can move it.` }

  const set = namesSetIn(tokens, statements)
  if (set.has(name)) return { why: `Line ${line} calls a function of this code, so only the code can move it.` }
  const itemsOf = (bracket: number) => itemsIn({ tokens, closing }, bracket)
  const textOf = (item: Item) => code.slice(tokens[item.from].from, endOf(tokens, item))
  const all = itemsOf(from + 1)
  if (all.some(item => item.name === null && tokens[item.from].text.startsWith('*'))) return { why: calculated(line, textOf(all[0])) }
  const argument = ([wanted, place]: readonly [string, number]) => all.find(item => item.name === wanted) ?? (all[place]?.name === null ? all[place] : undefined)

  /** The items of `[…]`, `(…)` and `np.array([…])`. Null for everything else. */
  const listOf = (item: Item): Item[] | null => {
    const { from: first, to: last } = item
    const opening = tokens[first].text
    if ((opening === '[' || opening === '(') && closing.get(first) === last - 1) {
      const items = itemsOf(first)
      // `(2)` is a number, and `[x for x in …]` is calculated
      const isList = opening === '[' || tokens.slice(first, last).some(token => token.bracket === first && token.text === ',')
      return isList && !tokens.slice(first, last).some(token => token.bracket === first && token.text === 'for') ? items : null
    }
    // Anything else before it, such as in `2*array(…)`, changes the numbers
    const isOfModule = tokens[first].kind === 'name' && tokens[first + 1]?.text === '.'
    const array = isOfModule ? first + 2 : first
    const bracket = array + 1
    if (tokens[array]?.text !== 'array' || tokens[bracket]?.text !== '(' || closing.get(bracket) !== last - 1) return null
    const inside = itemsOf(bracket)
    return inside.length === 1 && inside[0].name === null ? listOf(inside[0]) : null
  }
  const termOf = (item: Item): Term => {
    const text = textOf(item)
    const isSlider = item.to === item.from + 1 && sliders.includes(text) && !set.has(text)
    // `e = 2` makes a number of its own of `e`
    const isConstant = !tokens.slice(item.from, item.to).some((token, index) => token.kind === 'name' && set.has(token.text) && tokens[item.from + index + 1]?.text !== '.' && tokens[item.from + index - 1]?.text !== '.')
    return { from: tokens[item.from].from, to: tokens[item.from].from + text.length, text, value: isSlider || !isConstant ? null : constantOf(text), slider: isSlider ? text : null }
  }
  const pointOf = (item: Item): Term[] | null => {
    const items = listOf(item)
    return items && items.length >= 2 && items.length <= 3 ? items.map(termOf) : null
  }

  const place = argument(ARGUMENTS[name])
  if (!place) return { why: `Line ${line} says no place, so only the code can move it.` }
  const grips: Grip[] = []
  let count: number | undefined
  if (type === 'vector') {
    const terms = pointOf(place)
    if (!terms) return { why: calculated(line, textOf(place)) }
    const given = argument(START)
    const isNone = given && textOf(given) === 'None'
    const start = given && !isNone ? pointOf(given) : null
    if (given && !isNone && start?.length !== terms.length) return { why: calculated(line, textOf(given)) }
    const zeros = terms.map((): Term => ({ from: -1, to: -1, text: '0', value: 0, slider: null }))
    grips.push({ part: 'tip', index: 0, terms, ...(start && { base: start }) })
    if (start) grips.push({ part: 'start', index: 0, terms: start })
    else if (!isNone) grips.push({ part: 'start', index: 0, terms: zeros, insertAt: endOf(tokens, all[all.length - 1]) })
  } else if (type === 'points') {
    const items = listOf(place)
    // `draw_points([1, 2])` is one point
    const single = items && items.length > 0 && items.every(item => !listOf(item)) ? pointOf(place) : null
    if (items?.some(item => tokens[item.from].text.startsWith('*'))) return { why: calculated(line, textOf(place)) }
    count = single ? 1 : items?.length
    if (single) grips.push({ part: 'point', index: 0, terms: single })
    else items?.forEach((item, index) => {
      const terms = pointOf(item)
      if (terms) grips.push({ part: 'point', index, terms })
    })
  } else if (type === 'determinant') {
    const rows = listOf(place)?.map(row => listOf(row)?.map(termOf))
    if (rows && rows.length >= 2 && rows.length <= 3 && rows.every(row => row?.length === rows.length)) {
      rows.forEach((_, index) => grips.push({ part: 'column', index, terms: rows.map(row => row![index]) }))
    }
  } else {
    if (tokens[place.from].kind === 'text' && place.to === place.from + 1) return { why: 'It stands in a corner of the frame. Choose a point in its form to move it.' }
    const terms = pointOf(place)
    if (terms) grips.push({ part: 'place', index: 0, terms })
  }

  const free = grips.filter(({ terms }) => terms.some(canChange))
  if (free.length === 0 || (type === 'vector' && !free.some(({ insertAt }) => insertAt === undefined))) {
    const [first] = grips
    return { why: calculated(line, first ? first.terms.filter(term => !canChange(term)).map(({ text }) => text).join(' and ') : textOf(place)) }
  }
  return { grips: free, isUsed: from !== statements[at].from, ...(count !== undefined && { count }) }
}

export const canChange = ({ value, slider }: Term) => value !== null || slider !== null

// The numbers after a move

/** New numbers for terms, and new values of sliders. */
export interface Moved {
  readonly numbers: ReadonlyMap<Term, number>
  readonly sliders: Readonly<Record<string, number>>
}

/** The value of a term, or undefined when only Python can calculate it. */
export const valueOf = (term: Term, { numbers, sliders }: Moved): number | undefined =>
  (term.slider !== null ? sliders[term.slider] : numbers.get(term) ?? term.value ?? undefined)

/** The code with the new numbers. Everything else stays as it is. `isAngle` says it for a coordinate by its place. */
export function withNumbers(code: string, { grips }: Movable, { numbers }: Moved, isAngle: (axis: number) => boolean = () => false): string {
  const edits: Edit[] = []
  for (const { terms, insertAt } of grips) {
    const isMoved = terms.some(term => numbers.has(term) && numbers.get(term) !== term.value)
    if (!isMoved) continue
    if (insertAt !== undefined) edits.push({ from: insertAt, to: insertAt, text: `, start=[${terms.map((term, axis) => numberCode(numbers.get(term) ?? 0, isAngle(axis))).join(', ')}]` })
    else terms.forEach((term, axis) => {
      const value = numbers.get(term)
      if (value !== undefined && value !== term.value) edits.push({ from: term.from, to: term.to, text: numberCode(value, isAngle(axis)) })
    })
  }
  return edited(code, edits)
}
