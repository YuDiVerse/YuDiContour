import type { PyodideAPI } from 'pyodide'
import type { PyBufferView, PyCallable, PyProxy } from 'pyodide/ffi'
import { LIMITS } from '../src/core/board/limits'
import { formulaLength, pointCount, type SceneObject } from '../src/core/board/scene'
import { DATASETS } from '../src/core/data/datasets'
import { readKept, type ColumnAbout, type Table } from '../src/core/data/table'
import { reverse } from '../src/core/math/affine'
import { cornersOf } from '../src/core/math/clip'
import { gridLines } from '../src/core/math/evaluate'
import type { CodeError, KnownName, Reply, RunRequest, SampleRequest, SeenIn } from '../src/runtime/protocol'
import { calculate, isEmpty, nameOf, tracedRanges, type Evaluate, type PlotOrder, type Plotted } from './plots'

/**
 * Python and the maths in one place. The code calls a drawing function, which comes here, samples the
 * user's function and adds the result to the scene. It knows nothing about workers and messages, so
 * the tests run it in Node.
 */

type Result = Extract<Reply, { type: 'result' }>
type Sampled = Extract<Reply, { type: 'sampled' | 'changed' }>

/** `Values` in `sandbox/python/yudimath/_evaluate.py`. */
interface PythonValues extends PyProxy {
  fill: PyCallable
  variables: number
  outputs: number
  error: unknown
  problem: string | null
  copy(): PythonValues
}

/** A function of the user that draws a curve, kept to sample it again for another view. */
interface Kept {
  order: PlotOrder
  values: PythonValues
  /** The place of its first curve in the scene. The others follow it. */
  index: number
  /** A few inputs with the values they had, to see that the function still is the same. */
  known: { inputs: readonly Float64Array[]; outputs: Float64Array[] }
  /** The part that an implicit curve was traced on. The same part gives the same curve. */
  part: string
}

const partOf = (order: PlotOrder, { mode, seen }: SeenIn) =>
  (order.type === 'implicit' && mode === '2d' ? JSON.stringify(tracedRanges(order, seen)) : '')

/** The largest coordinate in the visible part of a frame in 2D. What has no end must go farther. */
function farthestSeen(view: SeenIn): number {
  const back = view.mode === '2d' ? reverse(view.seen.toScreen) : null
  const all = view.mode === '2d' && back ? cornersOf(view.seen.visible).flatMap(corner => back.point(corner)).map(Math.abs) : [0]
  return Math.min(LIMITS.coordinate, Math.max(...all))
}

/** What `describe` in `sandbox/python/yudimath/_values.py` gives. `members` is the name of a list, and `own` comes on top of it. */
interface Values { names: (Omit<KnownName, 'members'> & { members?: string; own?: string[] })[]; members: Record<string, string[]> }

/** What a frame has after its run. */
interface FrameState {
  kept: Kept[]
  warnings: { index: number | null; text: string; /** Only for something that is outside of what the user sees */ line?: number | null }[]
  /** The lines of the plots that can be seen, by the index of the plot. */
  seen: Map<number, number | null>
}

/** Thrown through the maths when the user's function has an error. Python knows the error already. */
class CodeFailed extends Error {}

const KNOWN_INPUTS = 8

export interface Session {
  /** Imports the large packages that the code uses. They must be loaded. */
  importPackages(code: string): void
  /** The code can be read, so all its imports are known. */
  isReadable(code: string): boolean
  run(request: Omit<RunRequest, 'type'>): Result
  sample(request: Omit<SampleRequest, 'type'>): Sampled
  forget(frame: string): void
  /** Keeps a table of the board for all runs. The hash says which one it is. */
  keepData(hash: string, text: string, columns: readonly ColumnAbout[]): void
}

/** Python must be loaded with NumPy. `files` are the sources of the package `yudimath`, and `datasets` the tables that everybody has, as CSV. */
export function createSession(python: PyodideAPI, files: Record<string, string>, datasets: Readonly<Record<string, string>>): Session {
  python.registerJsModule('_yudimath_host', { add, plot, note, data })
  install(python, files)
  const runModule = python.pyimport('yudimath._run')
  const evaluateModule = python.pyimport('yudimath._evaluate')
  const capacity = evaluateModule.CAPACITY as number

  const frames = new Map<string, FrameState>()
  let rounds = 0
  /** The run in progress. A task that the code left behind can call us later and finds nothing. */
  let current: { view: SeenIn; draft: boolean; data: NonNullable<RunRequest['data']>; scene: SceneObject[]; points: number; characters: number; state: FrameState } | null = null

  /** By hash, and those that everybody has by their name. */
  const tables = new Map<string, Table | null>()

  /** The table with this name for Python: one of the board, or one that everybody has. */
  function data(name: string) {
    const own = current?.data.find(one => one.name === name)
    const known = own ? undefined : DATASETS.find(one => one.name === name)
    if (known && !tables.has(name)) tables.set(name, readKept(datasets[name], known.columns))
    const table = tables.get(own ? own.hash : known ? name : '')
    const names = [...(current?.data ?? []).map(one => one.name), ...DATASETS.map(one => one.name)].map(one => JSON.stringify(one)).join(', ')
    const problem = table ? undefined
      : own ? `The data ${JSON.stringify(name)} of this board is not here. ${own.why ?? 'It could not be read'}`
        : `There is no data with the name ${JSON.stringify(name.slice(0, 60))}. There are ${names}. When somebody shares a board, the data can stay with them`
    const columns = table?.columns ?? []
    return {
      about: JSON.stringify(problem ? { problem } : { columns: columns.map(one => one.name) }),
      // Python has another word for `null`, but `undefined` is its None
      numbers: columns.map(one => (one.kind === 'number' ? one.values : undefined)),
      words: columns.map(one => (one.kind === 'text' ? one.names : undefined)),
      codes: columns.map(one => (one.kind === 'text' ? one.codes : undefined)),
    }
  }

  const buffers: Partial<Record<'INPUTS' | 'OUTPUTS', PyBufferView>> = {}
  /** The memory of a NumPy array. It moves when the memory of Python grows, and the old view gets empty. */
  function memory(name: 'INPUTS' | 'OUTPUTS'): Float64Array {
    if (!buffers[name]?.data.length) {
      const array = evaluateModule[name] as PyProxy & { getBuffer(type: string): PyBufferView }
      buffers[name]?.release()
      buffers[name] = array.getBuffer('f64')
      array.destroy()
    }
    return buffers[name]!.data as Float64Array
  }

  function evaluatorOf(values: PythonValues): { evaluate: Evaluate; end(): void } {
    const { fill, outputs } = values
    return {
      end: () => fill.destroy(),
      evaluate(inputs) {
        rounds++
        const count = inputs[0].length
        const results = Array.from({ length: outputs }, () => new Float64Array(count))
        for (let from = 0; from < count; from += capacity) {
          const size = Math.min(capacity, count - from)
          const target = memory('INPUTS')
          inputs.forEach((input, row) => target.set(size === count ? input : input.subarray(from, from + size), row * capacity))
          if (!fill(size)) throw new CodeFailed()
          const source = memory('OUTPUTS')
          results.forEach((result, row) => result.set(source.subarray(row * capacity, row * capacity + size), from))
        }
        return results
      },
    }
  }

  /** `arrays` has the large lists of the object, which would take long as JSON. */
  function add(json: string, arrays: PyProxy): string | undefined {
    if (!current) return 'The run has ended, so nothing can be drawn'
    const { line, ...object } = JSON.parse(json) as SceneObject & { line: number | null }
    const large = arrays.toJs({ dict_converter: Object.fromEntries }) as Record<string, Float64Array | Uint32Array>
    return addToScene(withOrigin({ ...object, ...large } as SceneObject, { line }))
  }

  /** Something that the user should know about what a function drew. */
  function note(text: string): void {
    current?.state.warnings.push({ index: null, text })
  }

  const withOrigin = <T extends SceneObject>(object: T, { line, about, endless }: { line: number | null; about?: string; endless?: true }): T =>
    ({ ...object, ...(line !== null && { line }), ...(about !== undefined && { about }), ...(endless && { endless }) })

  function addToScene(object: SceneObject): string | undefined {
    const { scene, view, state } = current!
    if (view.mode === '2d' && object.type === 'determinant' && object.dimension === 3) {
      state.warnings.push({ index: null, text: 'fill_determinant() of a 3x3 matrix is not shown in a 2D frame' })
    }
    current!.points += pointCount(object)
    current!.characters += formulaLength(object)
    if (scene.length >= LIMITS.objectsPerRun) return `One run can draw up to ${LIMITS.objectsPerRun.toLocaleString('en')} objects`
    if (current!.points > LIMITS.pointsPerRun) {
      return `One run can draw up to ${LIMITS.pointsPerRun.toLocaleString('en')} points. Use a lower resolution`
    }
    if (current!.characters > LIMITS.formulaCharacters) {
      return `The formulas of one run can have up to ${LIMITS.formulaCharacters.toLocaleString('en')} characters`
    }
    scene.push(object)
  }

  /** Says why the user does not see all of it, or null. `isOutside`: there is something, but not in the visible part. */
  function warningFor(order: PlotOrder, plotted: Plotted, level: number, hasValues: boolean, problem: string | null, view: SeenIn): { text: string; isOutside?: boolean } | null {
    const place = `${order.line === null ? '' : `Line ${order.line}: `}${nameOf(order)}`
    if (plotted.missing) return { text: `${place} ${plotted.missing}` }
    if (!isEmpty(plotted)) return null
    if (order.type === 'implicit' && view.mode === '2d' && tracedRanges(order, view.seen).isPart) return { text: `${place} has nothing in the visible part of the frame`, isOutside: true }
    if (!hasValues) return { text: `${place} drew nothing, because the function has no value in this range${problem ? ` (${problem})` : ''}` }
    if (order.type === 'implicit' || order.type === 'implicit3d') {
      const which = order.type === 'implicit' && order.levels.length > 1 ? ` for the level ${level}` : ''
      return { text: `${place} drew nothing${which}, because it found no place in this range where the function is ${level === 0 ? 'zero' : level}. Something very small needs a higher resolution` }
    }
    if (order.type === 'surface') return { text: `${place} drew nothing` }
    return { text: `${place} is outside the visible part of the frame`, isOutside: true }
  }

  function noteWarning(state: FrameState, index: number, { line }: PlotOrder, { plotted, warning }: NonNullable<ReturnType<typeof plotWith>>['results'][number]) {
    state.warnings = state.warnings.filter(warning => warning.index !== index)
    state.seen.delete(index)
    if (!isEmpty(plotted)) state.seen.set(index, line)
    if (warning) state.warnings.push({ index, text: warning.text, ...(warning.isOutside && { line }) })
  }

  function plotWith(order: PlotOrder, values: PythonValues, view: SeenIn, draft: boolean) {
    const { evaluate, end } = evaluatorOf(values)
    let known: Kept['known'] | null = null
    let hasValues = false
    try {
      const keep: Evaluate = inputs => {
        const results = evaluate(inputs)
        hasValues ||= results.every(result => result.some(Number.isFinite))
        if (!known) {
          const step = Math.max(1, Math.floor(inputs[0].length / KNOWN_INPUTS))
          const pick = (all: Float64Array) => all.filter((_, index) => index % step === 0)
          known = { inputs: inputs.map(pick), outputs: results.map(pick) }
        }
        return results
      }
      const plotted = calculate(order, keep, view, draft)
      // The whole graph is outside the visible part. Its values now tell later whether the function is the same
      if (plotted && !known && order.type === 'graph') keep([gridLines(order.x, KNOWN_INPUTS - 1)])
      const results = plotted?.map((one, index) => ({
        plotted: { ...one, object: withOrigin(one.object, order) },
        warning: warningFor(order, one, order.type === 'implicit' ? order.levels[index].value : 0, hasValues, values.problem, view),
      }))
      return results ? { results, known } : null
    } finally {
      end()
    }
  }

  function plot(json: string, values: PythonValues): string | undefined {
    if (!current) return 'The run has ended, so nothing can be drawn'
    const { view, draft, state, scene } = current
    const order = JSON.parse(json) as PlotOrder
    let result: ReturnType<typeof plotWith>
    try {
      result = plotWith(order, values, view, draft)
    } catch (error) {
      if (error instanceof CodeFailed) return
      throw error
    }
    const index = scene.length
    if (!result) {
      const what = order.type === 'parametric' ? `${nameOf(order)} with ${order.dimension} coordinates` : nameOf(order)
      state.warnings.push({ index: null, text: `A ${view.mode.toUpperCase()} frame cannot show ${what}` })
      return
    }
    for (const [at, one] of result.results.entries()) {
      const problem = addToScene(one.plotted.object)
      if (problem) return problem
      noteWarning(state, index + at, order, one)
    }
    if ((order.type === 'graph' || order.type === 'parametric' || order.type === 'implicit') && result.known) {
      state.kept.push({ order, values: values.copy(), index, known: result.known, part: draft ? 'draft' : partOf(order, view) })
    }
  }

  function forget(frame: string) {
    for (const { values } of frames.get(frame)?.kept ?? []) values.destroy()
    frames.delete(frame)
  }

  /** A loop that draws a family of curves has some of them outside. One that is seen is enough. */
  const textsOf = ({ warnings, seen }: FrameState) => {
    const lines = new Set(seen.values())
    const texts = [...new Set(warnings.filter(({ line }) => line === undefined || !lines.has(line)).map(({ text }) => text))]
    return texts.length > 20 ? [...texts.slice(0, 20), `There are ${texts.length - 20} more warnings`] : texts
  }

  return {
    forget,
    importPackages: code => { runModule.import_packages(code) },
    isReadable: code => runModule.is_readable(code) as boolean,

    keepData(hash, text, columns) { tables.set(hash, readKept(text, columns)) },

    run({ id, frame, code, sliders, axes, view, draft, data = [] }) {
      forget(frame)
      rounds = 0
      const state: FrameState = { kept: [], warnings: [], seen: new Map() }
      current = { view, draft, data, scene: [], points: 0, characters: 0, state }
      frames.set(frame, state)
      try {
        const { output, error, values } = JSON.parse(runModule.run(code, JSON.stringify({ sliders, ...axes, seen: farthestSeen(view), isDraft: draft }))) as { output: string; error: CodeError | null; values: Values | null }
        const { scene, points, characters } = current
        // The code can catch the error of a limit, but the run still drew too much
        const isTooMuch = scene.length > LIMITS.objectsPerRun || points > LIMITS.pointsPerRun || characters > LIMITS.formulaCharacters
        const tooMuch = isTooMuch && !error ? { message: 'The run drew more than is allowed', line: null, details: '' } : error
        if (tooMuch) forget(frame)
        return {
          type: 'result', id, scene: tooMuch ? [] : scene, warnings: tooMuch ? [] : textsOf(state), output, error: tooMuch, rounds,
          ...(values && !tooMuch && { names: values.names.map(({ members, own = [], ...one }) => ({ ...one, ...(members !== undefined && { ...(members.length <= 200 && { type: members }), members: [...own, ...values.members[members]] }) })) }),
        }
      } finally {
        current = null
      }
    },

    sample({ id, frame, view, isExport = false }) {
      const state = frames.get(frame)
      if (!state) return { type: 'changed', id }
      rounds = 0
      const curves: Extract<Sampled, { type: 'sampled' }>['curves'] = []
      try {
        for (const kept of state.kept) {
          const { order, values, index, known } = kept
          const part = partOf(order, view)
          if (part !== '' && part === kept.part) continue
          if (!isStillTheSame(values, known)) return { type: 'changed', id }
          const result = plotWith(order, values, view, false)
          if (!result) return { type: 'changed', id }
          for (const [at, one] of result.results.entries()) {
            if (one.plotted.object.type !== 'curve') return { type: 'changed', id }
            curves.push({ index: index + at, curve: one.plotted.object })
            if (!isExport) noteWarning(state, index + at, order, one)
          }
          if (!isExport) kept.part = part
        }
      } catch (error) {
        // The run shows the error to the user, with its line
        if (error instanceof CodeFailed) return { type: 'changed', id }
        throw error
      }
      return { type: 'sampled', id, curves, warnings: textsOf(state) }
    },
  }

  /**
   * A function in a loop, such as `lambda x: k * x`, uses the last `k` when it is called after the run.
   * Then the code must run again, because the picture has the older values.
   */
  function isStillTheSame(values: PythonValues, { inputs, outputs }: Kept['known']): boolean {
    const { evaluate, end } = evaluatorOf(values)
    try {
      return evaluate(inputs).every((result, row) => result.every((value, index) => {
        const before = outputs[row][index]
        // One call for all values and one for a few can round in another way
        return Object.is(value, before) || Math.abs(value - before) <= 1e-9 * Math.abs(before)
      }))
    } finally {
      end()
    }
  }
}

export function install(python: PyodideAPI, files: Record<string, string>) {
  const sites = python.runPython('import site; site.getsitepackages()[0]') as string
  python.FS.mkdirTree(`${sites}/yudimath`)
  for (const [name, source] of Object.entries(files)) python.FS.writeFile(`${sites}/yudimath/${name}`, source)
  python.runPython('import importlib; importlib.invalidate_caches()')
}
