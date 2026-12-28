import { drawnOf, type DrawnObject, type Scene } from '../board/scene'
import type { Frame } from '../board/schema'
import type { Vec } from '../math/vec'
import { isName, lineOf, readCall, type Call } from './call'
import { fromPython } from './formula'

/** What a frame shows, in words. For the object list, and for people who cannot see the board. */

const number = (value: number) => {
  const text = Math.abs(value) >= 1e6 || (value !== 0 && Math.abs(value) < 1e-3) ? value.toExponential(2) : String(Math.round(value * 1000) / 1000)
  return text.replace('-', '−')
}
const tuple = (vector: Vec) => `(${[...vector].map(number).join(', ')})`
const shorter = (text: string, most = 60) => (text.length > most ? `${text.slice(0, most - 1)}…` : text)

/** The formulas that a call has as texts. A function of Python has none that can be shown. */
const formulasOf = (call: Call | null) => (call?.positional ?? []).flatMap(({ value }) => (typeof value === 'string' ? [fromPython(value).replaceAll('-', '−')] : []))

/** The ends come after the functions, and only a colour comes after them. */
function rangeOf(call: Call | null, names: readonly string[]): string {
  const list = [...(call?.positional ?? [])]
  while (typeof list.at(-1)?.value === 'string') list.pop()
  const start = list.length - 2 * names.length
  if (start < 1) return ''
  return names.map((name, index) => `${name} from ${fromPython(list[start + 2 * index].text)} to ${fromPython(list[start + 2 * index + 1].text)}`).join(', ').replaceAll('-', '−')
}

/** `wave(x, y)` for a function of Python that has a name. */
function namedFunction(call: Call | null, variables: string): string | undefined {
  const text = call?.positional[0]?.text
  return text !== undefined && isName(text) ? `${text}(${variables})` : undefined
}

export interface Description {
  title: string
  detail: string
}

/** `call` is the code that drew the object, when it is known. */
export function describeObject(object: DrawnObject, call: Call | null = null): Description {
  const [first, second, third] = formulasOf(call)
  const titled = (title: string, detail = ''): Description => ({ title: shorter(title), detail: shorter(detail) })
  if (object.about !== undefined) return titled(object.about)
  switch (object.type) {
    case 'vector': {
      const { start, end } = object
      const from = start.some(value => value !== 0) ? ` from ${tuple(start)}` : ''
      return titled(`Vector ${tuple(end.map((value, axis) => value - (start[axis] ?? 0)) as unknown as Vec)}${from}`)
    }
    case 'determinant': return titled(`${object.dimension === 2 ? 'Area' : 'Volume'} of ${object.vectors.map(tuple).join(' and ')}`, `Determinant ${number(object.determinant)}`)
    case 'points': {
      const count = object.points.length / object.dimension
      return titled(count === 1 ? `Point ${tuple([...object.points] as unknown as Vec)}` : `${count} points`)
    }
    case 'arrows': return titled(`${object.points.length / object.dimension / 2} arrows`)
    case 'area': return titled('Area')
    case 'cells': return titled(`${object.columns * object.rows} coloured cells`)
    case 'legend': return titled(`Legend${object.title && ` of ${object.title}`}`, (object.axes ?? object.entries.map(({ text }) => text)).join(', ') || object.scale?.texts.join(' to '))
    case 'formula': case 'text': {
      const place = object.position ? `At ${tuple(object.position)}` : `In the ${object.corner} corner`
      if (object.type === 'text') return titled(`Text ${object.text}`, place)
      return titled(call?.name === 'draw_matrix' ? 'Matrix as numbers' : `Formula ${object.formula}`, place)
    }
    case 'curve': switch (object.source) {
      case 'plot': {
        const formula = first ?? namedFunction(call, 'x')
        return titled(formula ? `y = ${formula}` : 'Function', rangeOf(call, ['x']))
      }
      case 'plot_implicit': return titled(first ? `${first} = 0` : 'Curve of an equation', rangeOf(call, ['x', 'y']))
      default: return titled(second ? `Path (${[first, second, third].filter(Boolean).join(', ')})` : 'Path', rangeOf(call, ['t']))
    }
    case 'mesh': {
      if (object.source !== 'plot_surface') return titled(first ? `${first} = 0` : 'Surface of an equation', rangeOf(call, ['x', 'y', 'z']))
      const formula = first ?? namedFunction(call, 'x, y')
      return titled(formula ? `z = ${formula}` : 'Surface', rangeOf(call, ['x', 'y']))
    }
  }
}

/** What many objects of one line are called together. */
function manyOf(object: DrawnObject): string {
  switch (object.type) {
    case 'vector': return 'vectors'
    case 'determinant': return object.dimension === 2 ? 'areas' : 'volumes'
    case 'points': return 'groups of points'
    case 'arrows': return 'groups of arrows'
    case 'area': return 'areas'
    case 'cells': return 'groups of cells'
    case 'legend': return 'legends'
    case 'formula': return 'formulas'
    case 'text': return 'texts'
    case 'curve': return object.source === 'plot' ? 'functions' : object.source === 'plot_implicit' ? 'curves of an equation' : 'paths'
    case 'mesh': return 'surfaces'
  }
}

export interface ListedObject extends Description {
  /** The first one, when there are many from the same line. */
  object: DrawnObject
  /** The line that drew it, as long as the code is still the same. */
  line: number | null
  /** The line draws only this, so it can be changed and deleted. */
  isAlone: boolean
}

/**
 * The objects of a frame, in the order in which they were drawn. Many from the same line, such as from a loop, are
 * one item. `code` is the code that drew them, or null when the user changed it since then, because its lines can be
 * others now. The objects of one call that belong together are one item too.
 */
export function listObjects(all: Scene, code: string | null): ListedObject[] {
  const scene = drawnOf(all)
  const keyOf = (object: DrawnObject) => `${object.line} ${object.about ?? manyOf(object)}`
  const counts = new Map<string, number>()
  const onLine = new Map<number | undefined, number>()
  for (const object of scene) {
    counts.set(keyOf(object), (counts.get(keyOf(object)) ?? 0) + 1)
    // One item, however many objects it has
    if (object.about !== undefined && counts.get(keyOf(object))! > 1) continue
    onLine.set(object.line, (onLine.get(object.line) ?? 0) + 1)
  }
  const isListed = new Set<string>()
  return scene.flatMap((object): ListedObject[] => {
    const line = code !== null && object.line ? object.line : null
    const count = object.line || object.about !== undefined ? counts.get(keyOf(object))! : 1
    if (count > 1) {
      if (isListed.has(keyOf(object))) return []
      isListed.add(keyOf(object))
      if (object.about === undefined) return [{ object, title: `${count} ${manyOf(object)}`, detail: '', line, isAlone: false }]
    }
    const text = line !== null && onLine.get(object.line) === 1 ? lineOf(code!, line) : undefined
    // A line in a loop or an `if` can be alone and still belong to more
    const call = text !== undefined && !/^\s/.test(text) ? readCall(text) : null
    return [{ object, ...describeObject(object, call), line, isAlone: call !== null }]
  })
}

export const nameOfFrame = ({ name, mode }: Pick<Frame, 'name' | 'mode'>) => name ?? `${mode.toUpperCase()} frame`

/** What a frame has in it, in one sentence. */
export function describeObjects(objects: readonly Description[]): string {
  const shown = objects.slice(0, 5).map(({ title }) => title)
  const more = objects.length - shown.length
  return shown.length === 0 ? 'Empty' : shown.join('; ') + (more > 0 ? `; and ${more} more` : '')
}

/** For a screen reader. */
export const describeFrame = (frame: Frame, objects: readonly Description[]) => `${nameOfFrame(frame)}, ${frame.mode.toUpperCase()}. ${describeObjects(objects)}`
