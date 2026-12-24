import type { Scene, SceneObject } from '../board/scene'
import type { Frame } from '../board/schema'
import type { Vec } from '../math/vec'
import { lineOf, readCall, type Call } from './call'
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

function rangeOf(call: Call | null, names: readonly string[]): string {
  const rest = (call?.positional ?? []).filter(({ value }) => typeof value !== 'string')
  if (rest.length < 2 * names.length) return ''
  return names.map((name, index) => `${name} from ${fromPython(rest[2 * index].text)} to ${fromPython(rest[2 * index + 1].text)}`).join(', ').replaceAll('-', '−')
}

export interface Description {
  title: string
  detail: string
}

/** `call` is the code that drew the object, when it is known. */
export function describeObject(object: SceneObject, call: Call | null = null): Description {
  const [first, second, third] = formulasOf(call)
  const titled = (title: string, detail = ''): Description => ({ title: shorter(title), detail: shorter(detail) })
  switch (object.type) {
    case 'vector': return titled(`Vector ${tuple(object.end)}`)
    case 'determinant': return titled(`${object.dimension === 2 ? 'Area' : 'Volume'} of ${object.vectors.map(tuple).join(' and ')}`, `Determinant ${number(object.determinant)}`)
    case 'points': {
      const count = object.points.length / object.dimension
      return titled(count === 1 ? `Point ${tuple([...object.points] as unknown as Vec)}` : `${count} points`)
    }
    case 'formula': return call?.name === 'draw_matrix' ? titled('Matrix as numbers', `At ${tuple(object.position)}`) : titled(`Text ${object.formula}`, `At ${tuple(object.position)}`)
    case 'curve': switch (object.source) {
      case 'plot': return titled(first ? `y = ${first}` : 'Function', rangeOf(call, ['x']))
      case 'plot_implicit': return titled(first ? `${first} = 0` : 'Curve of an equation', rangeOf(call, ['x', 'y']))
      default: return titled(second ? `Path (${[first, second, third].filter(Boolean).join(', ')})` : 'Path', rangeOf(call, ['t']))
    }
    case 'mesh': return object.source === 'plot_surface'
      ? titled(first ? `z = ${first}` : 'Surface', rangeOf(call, ['x', 'y']))
      : titled(first ? `${first} = 0` : 'Surface of an equation', rangeOf(call, ['x', 'y', 'z']))
  }
}

export interface ListedObject extends Description {
  object: SceneObject
  /** The line that drew only this object, so that it can be changed and deleted. */
  line: number | null
}

/**
 * The objects of a frame, in the order in which they were drawn. `code` is the code that drew them, or
 * null when the user changed it since then, because its lines can be others now.
 */
export function listObjects(scene: Scene, code: string | null): ListedObject[] {
  const counts = new Map<number, number>()
  for (const { line } of scene) if (line) counts.set(line, (counts.get(line) ?? 0) + 1)
  return scene.map(object => {
    const isAlone = object.line !== undefined && counts.get(object.line) === 1
    const text = code !== null && isAlone ? lineOf(code, object.line!) : undefined
    // A line in a loop or an `if` can be alone and still belong to more
    const call = text !== undefined && !/^\s/.test(text) ? readCall(text) : null
    return { object, ...describeObject(object, call), line: call ? object.line! : null }
  })
}

export const nameOfFrame = ({ name, mode }: Pick<Frame, 'name' | 'mode'>) => name ?? `${mode.toUpperCase()} frame`

/** One sentence for a screen reader. */
export function describeFrame(frame: Frame, objects: readonly Description[]): string {
  const shown = objects.slice(0, 5).map(({ title }) => title)
  const more = objects.length - shown.length
  const what = shown.length === 0 ? 'Empty' : shown.join('; ') + (more > 0 ? `; and ${more} more` : '')
  return `${nameOfFrame(frame)}, ${frame.mode.toUpperCase()}. ${what}`
}
