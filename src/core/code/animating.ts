import { numbersOf } from '../board/bounds'
import type { SceneObject } from '../board/scene'
import { EASES, type Ease } from '../board/timeline'
import type { FrameAxes } from './axes'
import { BUILDERS, fieldsOf, startForm, WAYS as FORMS, type Field } from './builders'
import { pythonText, rawText, readCall } from './call'
import { textForForm, toPython, toValue } from './formula'
import { numberCode } from './number'
import { blockOf, edited, endOf, itemsIn, namesSetIn, readCode, withoutLines, type ReadCode } from './movable'

/** What the form for animations writes: a name for the line that draws something, and a `play` that says how it changes. */

export const WAYS = {
  to: 'Goes to another point', move: 'Moves', become: 'Becomes another one', turn: 'Turns', scale: 'Gets larger or smaller',
  color: 'Changes its colour', appear: 'Appears', disappear: 'Disappears',
} as const
export type Way = keyof typeof WAYS

export const EASE_WORDS: Readonly<Record<Ease, string>> = { smooth: 'Smooth', linear: 'Always the same', 'slow start': 'Slow start', 'slow end': 'Slow end' }
export { EASES }

/** What the user has typed. */
export interface Motion {
  way: Way
  /** The new numbers, or how far it moves. */
  numbers: readonly string[]
  /** In degrees. */
  angle: string
  axis: 'x' | 'y' | 'z'
  factor: string
  color: string
  /** The formulas or the words of what it becomes. */
  into: readonly string[]
  time: string
  ease: Ease
  /** At the same time as the last `play` of the code. */
  isTogether: boolean
}

/** What can happen to these objects of one line. The first way is the one that people want most often. */
export function waysFor(objects: readonly SceneObject[], call: string, frame: FrameAxes): Way[] {
  const isInCorner = objects.every(one => (one.type === 'text' || one.type === 'formula') && !one.position)
  const isStraight = !frame.coordinates && !isInCorner
  const isPoint = objects[0].type === 'points'
  return [
    ...(objects.length === 1 && numbersOf(objects[0]) ? ['to' as const] : []),
    // For a point and a text this is the same as going to another point
    ...(isStraight && !(objects.length === 1 && objects[0].type !== 'vector' && numbersOf(objects[0])) ? ['move' as const] : []),
    ...(textsIn(call, frame) ? ['become' as const] : []),
    ...(isStraight && !(isPoint && objects.length === 1 && numbersOf(objects[0])) ? ['turn' as const, 'scale' as const] : []),
    ...(objects.every(({ type }) => type === 'cells' || type === 'legend') ? [] : ['color' as const]),
    'appear', 'disappear',
  ]
}

/** The fields for the formulas or the words of a line, which can become other ones. */
export function fieldsFor(call: string, frame: FrameAxes): Field[] {
  const name = call.slice(0, call.indexOf('('))
  for (const builder of BUILDERS) {
    const [way] = Object.entries(FORMS[builder]).find(([, { call }]) => call === name) ?? []
    if (way) return fieldsOf(startForm(builder, '#000000', way, frame), frame).filter(({ kind }) => kind !== 'number')
  }
  return []
}

/** What stands in these fields now. Null when the line has none, or when it calculates them. */
export function textsIn(call: string, frame: FrameAxes): string[] | null {
  const fields = fieldsFor(call, frame)
  const given = fields.length > 0 ? readCall(call)?.positional : undefined
  const texts = fields.map(({ kind, variables = [] }, index) => {
    const value = given?.[index]?.value
    return typeof value !== 'string' ? null : kind === 'formula' ? textForForm(value, variables) ?? value : value
  })
  return texts.length > 0 && texts.every(text => text !== null) ? texts : null
}

/** The call with other formulas or words. Everything else stays as it is, so it has the same colour, and it lies where the thing is now. */
function withTexts({ call, place: now }: Pick<Named, 'call' | 'place'>, texts: readonly string[], frame: FrameAxes, sliders: readonly string[], problems: Record<string, string>): string {
  const read = readCode(call)
  const found = read.callIn(read.statements[0])!
  const items = itemsIn(read, found.bracket)
  const place = now && items.find(({ name }, index) => (name === null ? index === 1 : name === 'location'))
  const moved = place ? [{ from: read.tokens[place.from].from, to: endOf(read.tokens, place), text: `[${now.map(value => numberCode(value)).join(', ')}]` }] : []
  return edited(call, [...moved, ...fieldsFor(call, frame).map(({ kind, variables = [], result }, index) => {
    const text = texts[index] ?? ''
    const { from } = read.tokens[items[index].from]
    const place = { from, to: endOf(read.tokens, items[index]) }
    if (kind !== 'formula') {
      if (!text.trim()) problems[`text ${index}`] = kind === 'text' ? 'Write some words.' : 'Write a formula.'
      return { ...place, text: kind === 'text' ? pythonText(text) : rawText(text) }
    }
    const { code, problem, unknown } = toPython(text, { variables, sliders, result })
    if (problem ?? unknown.length > 0) problems[`text ${index}`] = problem ?? noValue(unknown)
    return { ...place, text: pythonText(code) }
  })])
}

const noValue = (names: readonly string[]) => `${names.join(' and ')} ${names.length > 1 ? 'have' : 'has'} no value yet.`

export interface Written {
  /** The change for `play`, such as `v.to([1, 3])`, or null while something is wrong. */
  change: string | null
  named: Record<string, string>
  /** What is wrong with a field, by its name. */
  problems: Readonly<Record<string, string>>
}

const AXES = { x: '[1, 0, 0]', y: '[0, 1, 0]', z: '[0, 0, 1]' } as const

/** `name` is what the code calls the thing, and `call` what has drawn it. */
export function writeMotion(motion: Motion, { name, ...drawn }: Pick<Named, 'name' | 'call' | 'place'>, frame: FrameAxes, sliders: readonly string[]): Written {
  const problems: Record<string, string> = {}
  const read = (field: string, text: string, isPositive = false): string => {
    const { code, problem, unknown } = toValue(text, sliders)
    if (problem) problems[field] = problem
    else if (unknown.length > 0) problems[field] = noValue(unknown)
    else if (isPositive && Number(code) <= 0) problems[field] = 'It must be larger than 0.'
    return code
  }
  const change = ((): string => {
    switch (motion.way) {
      case 'to': case 'move': return `${name}.${motion.way}([${motion.numbers.map((text, axis) => read(`number ${axis}`, text)).join(', ')}])`
      case 'turn': return `${name}.rotate(np.radians(${read('angle', motion.angle)})${frame.mode === '3d' && motion.axis !== 'z' ? `, axis=${AXES[motion.axis]}` : ''})`
      case 'scale': return `${name}.scale(${read('factor', motion.factor, true)})`
      case 'color': return `${name}.color('${motion.color}')`
      case 'appear': return `write(${name})`
      case 'disappear': return `fade_out(${name})`
      case 'become': return `${name}.to(${withTexts(drawn, motion.into, frame, sliders, problems)})`
    }
  })()
  const time = motion.isTogether ? '1' : read('time', motion.time, true)
  const named: Record<string, string> = motion.isTogether ? {} : { ...(time !== '1' && { time }), ...(motion.ease !== 'smooth' && { ease: `'${motion.ease}'` }) }
  return { change: Object.keys(problems).length > 0 ? null : change, named, problems }
}

/** The functions that give what they drew. All others can give numbers, and then `with drawing()` gives the name. */
export const GIVE_DRAWN: ReadonlySet<string> = new Set([
  'draw', 'draw_points', 'plot', 'plot_parametric', 'plot_implicit', 'plot_surface', 'plot_implicit_3d', 'show_text', 'show_formula', 'draw_matrix', 'draw_polygon',
])

const LETTERS: Partial<Record<SceneObject['type'], string>> = { vector: 'v', points: 'p', text: 't', formula: 'f', curve: 'c', mesh: 's', determinant: 'a' }

/** A name that nothing of the code or of the frame has. */
function freeName({ tokens }: ReadCode, type: SceneObject['type'], sliders: readonly string[]): string {
  const taken = new Set([...sliders, ...tokens.filter(({ kind }) => kind === 'name').map(({ text }) => text)])
  const letter = LETTERS[type] ?? 'd'
  for (let count = 1; ; count++) {
    const name = count === 1 ? letter : `${letter}${count}`
    if (!taken.has(name)) return name
  }
}

export interface Named {
  code: string
  name: string
  /** Where the line is now that draws it. */
  line: number
  /** The call itself, such as `draw([2, 1])`. */
  call: string
  /** Where a text or a formula is now, when an animation has moved it away from the place in its line. */
  place?: readonly number[]
}

/** Gives what a line draws a name, if it has none. Or says why that is not possible, as a sentence. */
export function withName(code: string, line: number, type: SceneObject['type'], sliders: readonly string[]): Named | { why: string } {
  const read = readCode(code)
  const { tokens, statements, spans, callIn, isApart } = read
  const at = spans.findIndex(([first]) => first === line)
  const call = at < 0 ? null : callIn(statements[at])
  if (!call || !isApart(at) || tokens[call.bracket - 1].text === 'play') return { why: `Line ${line} does more than draw this, so only the code can animate it.` }
  const text = code.slice(tokens[call.bracket - 1].from, endOf(tokens, statements[at]))
  const isOwn = (name: string, but: number) => !namesSetIn(tokens, statements.filter((_, index) => index !== but)).has(name)
  const block = blockOf(read, at)
  if (block && isOwn(block.name, block.at)) return { code, name: block.name, line, call: text }
  if (statements[at].indent > 0) return { why: `Line ${line} is in a loop, a function or another block, so only the code can animate it.` }

  const isKnown = GIVE_DRAWN.has(tokens[call.bracket - 1].text)
  if (isKnown && call.name !== null && isOwn(call.name, at)) return { code, name: call.name, line, call: text }
  const name = freeName(read, type, sliders)
  const { from } = tokens[statements[at].from]
  if (isKnown && call.name === null) return { code: edited(code, [{ from, to: from, text: `${name} = ` }]), name, line, call: text }
  return { code: edited(code, [{ from, to: from, text: `with drawing() as ${name}:\n    ` }]), name, line: line + 1, call: text }
}

/** The last statement, when it is a `play` that can get one more change. The place is right after its last change. */
export function lastPlay(code: string): number | null {
  const read = readCode(code)
  const last = read.statements.at(-1)
  const call = last && last.indent === 0 ? read.callIn(last) : null
  if (!call || call.name !== null || read.tokens[call.bracket - 1].text !== 'play') return null
  const change = itemsIn(read, call.bracket).filter(({ name }) => name === null).at(-1)
  return change ? endOf(read.tokens, change) : null
}

/** The code with one more change, in a `play` of its own or in the last one. */
export function withChange(code: string, { change, named }: Pick<Written, 'change' | 'named'>, isTogether: boolean): string {
  const place = isTogether ? lastPlay(code) : null
  if (place !== null) return edited(code, [{ from: place, to: place, text: `, ${change}` }])
  return `${code.trimEnd()}\nplay(${[change, ...Object.entries(named).map(([name, value]) => `${name}=${value}`)].join(', ')})`
}

/** The code without the `play` of this line, or null when the line has more than that or belongs to a loop. */
export function withoutStep(code: string, line: number): string | null {
  const read = readCode(code)
  const at = read.spans.findIndex(([first]) => first === line)
  const call = at < 0 ? null : read.callIn(read.statements[at])
  if (!call || call.name !== null || read.tokens[call.bracket - 1].text !== 'play' || read.statements[at].indent > 0 || !read.isApart(at)) return null
  return edited(code, [withoutLines(read, at)])
}
