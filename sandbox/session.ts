import type { PyodideAPI } from 'pyodide'
import type { PyBufferView, PyCallable, PyProxy } from 'pyodide/ffi'
import { gridOf } from '../src/core/board/bentGrid'
import { bendingOf, planeSeen, straightAxes, usualRanges, type ShownCoordinates } from '../src/core/board/coordinates'
import { LIMITS } from '../src/core/board/limits'
import { pointCount, textLength, type GridObject, type SceneObject } from '../src/core/board/scene'
import type { Timeline } from '../src/core/board/timeline'
import { DATASETS } from '../src/core/data/datasets'
import { readKept, type ColumnAbout, type Table } from '../src/core/data/table'
import { reverse } from '../src/core/math/affine'
import type { Bending } from '../src/core/math/bend'
import { cornersOf } from '../src/core/math/clip'
import { ANGLES, type Straight } from '../src/core/math/coordinates'
import { gridLines } from '../src/core/math/evaluate'
import { coordinatesFor } from '../src/core/math/locate'
import { usualRange } from '../src/core/math/usualRange'
import type { Vec, Vec2 } from '../src/core/math/vec'
import { MOST_ANSWERS, type CodeError, type KnownName, type LocateRequest, type Reply, type RunRequest, type SampleRequest, type SeenIn } from '../src/runtime/protocol'
import { createAnimator, Impossible, type Animator } from './animate'
import { bendObject } from './bend'
import { calculate, isEmpty, nameOf, tracedRanges, type Evaluate, type PlotOrder, type Plotted } from './plots'
import { CHANGES, widened, widerOf, type Wider } from './wider'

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
  /** What the error says, for one that Python does not raise again itself. */
  reason(): string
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
  /** An animation moves it or turns it into something else, so more of it can be seen than now. */
  wider?: Wider
  /** The axes are bent this much there, on the way from straight ones. */
  bend?: number
  /** It is there again for other axes, so the next picture is near. Another one has the same function and frees it. */
  isTwin?: true
  /** Only this one of the curves of the plot. */
  only?: number
}

/** Something in bent coordinates as Python drew it, kept to bend it again for another view. */
interface KeptObject { object: SceneObject; isTurned: boolean; index: number; bend?: number }

/** The coordinates of a frame, with the values of its own mapping. */
interface Shape { coordinates: ShownCoordinates; mapping?: PythonValues }

const partOf = (order: PlotOrder, { mode, seen }: SeenIn, bending?: Bending) =>
  (order.type === 'implicit' && mode === '2d' && !bending ? JSON.stringify(tracedRanges(order, seen)) : '')

/** The largest coordinate in the visible part of a frame in 2D. What has no end must go farther. */
function farthestSeen(view: SeenIn, coordinates?: ShownCoordinates): number {
  // The app ends a line without an end where one stops seeing it. On a logarithmic axis a short one is more exact near zero
  if (coordinates?.type === 'logarithmic') return 0
  if (coordinates) return Math.min(LIMITS.coordinate, Math.max(...usualRanges(coordinates, view.mode).flat().map(Math.abs)))
  const back = view.mode === '2d' ? reverse(view.seen.toScreen) : null
  const all = view.mode === '2d' && back ? cornersOf(view.seen.visible).flatMap(corner => back.point(corner)).map(Math.abs) : [0]
  return Math.min(LIMITS.coordinate, Math.max(...all))
}

/** What `describe` in `sandbox/python/yudimath/_values.py` gives. `members` is the name of a list, and `own` comes on top of it. */
interface Values { names: (Omit<KnownName, 'members'> & { members?: string; own?: string[] })[]; members: Record<string, string[]> }

/** What a frame has after its run. */
interface FrameState {
  kept: Kept[]
  keptObjects: KeptObject[]
  shape: Shape | null
  /** The place of the grid of an own mapping in the scene. */
  grid: number | null
  /** Where the axes lie when an animation straightens them, and the places of the grids of an own mapping on the way. */
  straight?: Straight
  grids?: number[]
  /** For what an animation shows later, and how many objects the code has drawn. */
  timeline?: { timeline: Timeline; count: number }
  warnings: { index: number | null; text: string; /** Only for something that is outside of what the user sees */ line?: number | null }[]
  /** The lines of the plots that can be seen, by the index of the plot. */
  seen: Map<number, number | null>
}

interface Current {
  view: SeenIn
  bending?: Bending
  draft: boolean
  data: NonNullable<RunRequest['data']>
  scene: SceneObject[]
  points: number
  characters: number
  state: FrameState
  animator: Animator
  /** The axes are bent this much now. Without it nothing has bent them. */
  bend?: number
  /** The code draws the pictures of a `change`. */
  isChanging: boolean
  /** What was drawn in bent coordinates, as the code gave it. */
  originals: Map<number, { object: SceneObject; isTurned: boolean }>
  /** What was drawn with a function in bent coordinates, by the place in the scene. `at` is which of its curves it is. */
  plots: Map<number, { order: PlotOrder; values: PythonValues; at: number }>
  /** Freed when the run ends. */
  copies: PythonValues[]
}

/** Thrown through the maths when the user's function has an error. Python knows the error already. */
class CodeFailed extends Error {}
/** The formulas of an own mapping have an error. No function of the user is running, so Python cannot raise it. */
class MappingFailed extends CodeFailed {}

const KNOWN_INPUTS = 8
/** Cells between the values of a graph that tell where its middle is. */
const MIDDLE_INPUTS = 400

const TOO_MANY_POINTS = `One run can draw up to ${LIMITS.pointsPerRun.toLocaleString('en')} points. Use a lower resolution`

const NOWHERE = (isMany = false) => `cannot be shown, because ${isMany ? 'they have' : 'it has'} no place in these coordinates. On a logarithmic axis only positive numbers have one`


export interface Session {
  /** Imports the large packages that the code uses. They must be loaded. */
  importPackages(code: string): void
  /** The code can be read, so all its imports are known. */
  isReadable(code: string): boolean
  run(request: Omit<RunRequest, 'type'>): Result
  sample(request: Omit<SampleRequest, 'type'>): Sampled
  /** The coordinates of an own mapping at a place. */
  locate(request: Omit<LocateRequest, 'type'>): Extract<Reply, { type: 'located' | 'changed' }>
  forget(frame: string): void
  /** Keeps a table of the board for all runs. The hash says which one it is. */
  keepData(hash: string, text: string, columns: readonly ColumnAbout[]): void
}

/** Python must be loaded with NumPy. `files` are the sources of the package `yudimath`, and `datasets` the tables that everybody has, as CSV. */
export function createSession(python: PyodideAPI, files: Record<string, string>, datasets: Readonly<Record<string, string>>): Session {
  python.registerJsModule('_yudimath_host', { add, plot, note, data, mapping, count: () => current?.scene.length ?? 0, animate, states })
  install(python, files)
  const runModule = python.pyimport('yudimath._run')
  const evaluateModule = python.pyimport('yudimath._evaluate')
  const capacity = evaluateModule.CAPACITY as number

  const frames = new Map<string, FrameState>()
  let rounds = 0
  /** The run in progress. A task that the code left behind can call us later and finds nothing. */
  let current: Current | null = null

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

  /** The bending of a frame for a view. Only Python knows the places of an own mapping. */
  function bendingFor({ coordinates, mapping: values }: Shape, view: SeenIn): Bending {
    return bendingOf(coordinates, view, values && (given => {
      const { evaluate, end } = evaluatorOf(values)
      try {
        return evaluate(given)
      } catch (error) {
        throw error instanceof CodeFailed ? new MappingFailed(values.reason()) : error
      } finally {
        end()
      }
    }))
  }

  /** The same with axes that are bent only a part of the way. */
  function bendingAt({ coordinates, mapping }: Shape, view: SeenIn, straight: Straight, part: number): Bending {
    return bendingFor({ coordinates: { ...coordinates, straight: { shift: [...straight.shift], scale: [...straight.scale] }, bend: part }, ...(mapping && { mapping }) }, view)
  }

  /** The formulas of an own mapping, before the code of the frame starts. */
  function mapping(values: PythonValues): void {
    const { state, view } = current!
    state.shape!.mapping = values.copy()
    current!.bending = bendingFor(state.shape!, view)
  }

  /** `arrays` has the large lists of the object, which would take long as JSON. */
  function add(json: string, arrays: PyProxy): string | undefined {
    if (!current) return 'The run has ended, so nothing can be drawn'
    const { line, isTurned = false, ...object } = JSON.parse(json) as SceneObject & { line: number | null; isTurned?: boolean }
    const large = arrays.toJs({ dict_converter: Object.fromEntries }) as Record<string, Float64Array | Uint32Array>
    const whole = withOrigin({ ...object, ...large } as SceneObject, { line })
    const { bending, view, draft, state, scene } = current
    if (!bending) return addToScene(whole)
    if (pointCount(whole) > LIMITS.pointsPerRun) return TOO_MANY_POINTS
    let result: ReturnType<typeof bendObject>
    try {
      result = bendObject(whole, isTurned, bending, view, draft)
    } catch (error) {
      if (error instanceof MappingFailed) return error.message
      throw error
    }
    const { object: bent, lost, followsView } = result
    if (lost) {
      const place = `${line === null ? '' : `Line ${line}: `}`
      state.warnings.push({ index: null, text: `${place}${lost === 'a part' ? 'a part of what it draws' : lost.of === 1 ? 'what it draws' : `${lost.count.toLocaleString('en')} of ${lost.of.toLocaleString('en')} points`} ${NOWHERE(lost !== 'a part' && lost.of > 1)}` })
    }
    if (!bent) return
    if (followsView) state.keptObjects.push({ object: whole, isTurned, index: scene.length, ...(current.bend !== undefined && { bend: current.bend }) })
    current.originals.set(scene.length, { object: whole, isTurned })
    return addToScene(bent)
  }

  /** One step of `play`. Gives a number, or the text of a problem. */
  function animate(json: string): number | string | undefined {
    return current ? current.animator.animate(JSON.parse(json) as Parameters<Animator['animate']>[0]) : 'The run has ended, so nothing can change'
  }

  /** Whether the code draws the pictures of a `change` now. True for a draft, which needs only the first one and the last one. */
  function states(isChanging: boolean): boolean {
    if (current) current.isChanging = isChanging
    return current?.draft ?? false
  }

  /** The middle of the graph of a function over its whole range, whatever the user sees of it. */
  function middleOfGraph(state: FrameState, index: number): Vec2 | null {
    const kept = state.kept.find(one => one.index === index)
    if (kept?.order.type !== 'graph') return null
    const { evaluate, end } = evaluatorOf(kept.values)
    try {
      const range = usualRange(evaluate([gridLines(kept.order.x, MIDDLE_INPUTS)])[0].filter(Number.isFinite))
      return range && [(kept.order.x[0] + kept.order.x[1]) / 2, (range[0] + range[1]) / 2]
    } catch (error) {
      // It gives no value any more, so what was drawn has to do
      if (error instanceof CodeFailed) return null
      throw error
    } finally {
      end()
    }
  }

  function animatorFor(scene: SceneObject[], state: FrameState, isDraft: boolean, center: RunRequest['center']): Animator {
    return createAnimator({
      scene, isDraft,
      add: addToScene,
      center: (center as Vec | undefined) ?? null,
      middleOf: index => (state.shape ? null : middleOfGraph(state, index)),
      bent: state.shape && {
        original: index => current!.originals.get(index)?.object,
        shape: shapeNow,
        again: drawnAgain,
        bend(object) {
          const { bending, view, draft, originals } = current!
          const { object: bent } = bendObject(object, false, bending!, view, draft)
          if (bent) originals.set(scene.length, { object, isTurned: false })
          return bent
        },
      },
    })
  }

  /** How the axes are bent from now on, and with `isStart` everything that is there already. */
  function shapeNow(part: number, isStart: boolean): void {
    const run = current!
    const shape = run.state.shape!
    run.state.straight ??= shape.coordinates.straight ?? straightAxes(shape.coordinates, run.view.mode, run.view.mode === '2d' ? planeSeen(run.view.seen) : null)
    run.bending = bendingAt(shape, run.view, run.state.straight, part)
    run.bend = part
    if (!isStart) return
    const { scene, state } = run
    for (let index = 0; index < scene.length; index++) {
      const now = bentTo(index, part)
      if (!now) continue
      run.points += pointCount(now) - pointCount(scene[index])
      scene[index] = now
    }
    for (const one of state.kept) Object.assign(one, { bend: part, isTwin: true })
    for (const one of state.keptObjects) one.bend = part
  }

  /** An object as it is with axes that are bent this much, or null when it has no place there. */
  function bentTo(index: number, part: number): SceneObject | null {
    const { state, view, draft, originals, plots } = current!
    const bending = bendingAt(state.shape!, view, state.straight!, part)
    const plot = plots.get(index)
    const isBetween = part > 0 && part < 1
    // Both ends stay for longer, so they are as good as other plots
    const orderOf = (order: PlotOrder) => (isBetween && order.type === 'surface' ? { ...order, cells: Math.min(order.cells, CELLS_BETWEEN) } : order)
    if (plot) return plotWith(orderOf(plot.order), plot.values, view, draft || isBetween, bending)?.results[plot.at]?.plotted.object ?? null
    const original = originals.get(index)
    return original ? bendObject(original.object, original.isTurned, bending, view, draft).object : null
  }

  function drawnAgain(index: number, part: number): number | null {
    const { scene, state, originals, plots } = current!
    const object = bentTo(index, part)
    if (!object) return null
    const at = scene.length
    const problem = addToScene(object)
    if (problem !== undefined) throw new Impossible(problem)
    const [plot, original] = [plots.get(index), originals.get(index)]
    if (original) originals.set(at, original)
    if (plot) plots.set(at, plot)
    const isImplicit = plot?.order.type === 'implicit'
    const kept = state.kept.find(one => (isImplicit && one.only === undefined ? one.index + plot.at : one.index) === index)
    const keptObject = state.keptObjects.find(one => one.index === index)
    // Tracing an implicit curve again takes long, so only those that stay follow the view
    if (kept && (!isImplicit || part === 0 || part === 1)) state.kept.push({ ...kept, index: at, bend: part, isTwin: true, ...(isImplicit && { only: plot.at, part: '' }) })
    if (keptObject) state.keptObjects.push({ ...keptObject, index: at, bend: part })
    return at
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
    current!.characters += textLength(object)
    if (scene.length >= LIMITS.objectsPerRun) return `One run can draw up to ${LIMITS.objectsPerRun.toLocaleString('en')} objects`
    if (current!.points > LIMITS.pointsPerRun) {
      return current!.isChanging ? `${TOO_MANY_POINTS}, or fewer states in change()` : TOO_MANY_POINTS
    }
    if (current!.characters > LIMITS.textCharacters) {
      return `The texts and formulas of one run can have up to ${LIMITS.textCharacters.toLocaleString('en')} characters`
    }
    scene.push(object)
  }

  /** Says why the user does not see all of it, or null. `isOutside`: there is something, but not in the visible part. */
  function warningFor(order: PlotOrder, plotted: Plotted, level: number, hasValues: boolean, problem: string | null, view: SeenIn, bending?: Bending): { text: string; isOutside?: boolean } | null {
    const place = `${order.line === null ? '' : `Line ${order.line}: `}${nameOf(order)}`
    if (plotted.missing) return { text: `${place} ${plotted.missing}` }
    if (!isEmpty(plotted)) return null
    if (order.type === 'implicit' && view.mode === '2d' && tracedRanges(order, view.seen, bending).isPart) return { text: `${place} has nothing in the visible part of the frame`, isOutside: true }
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

  function plotWith(given: PlotOrder, values: PythonValues, seen: SeenIn, draft: boolean, bending?: Bending, wider?: Wider) {
    const { order, view } = wider ? widened(given, seen, wider, bending !== undefined) : { order: given, view: seen }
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
      const plotted = calculate(order, keep, view, draft, bending)
      // The whole graph is outside the visible part. Its values now tell later whether the function is the same
      if (plotted && !known && order.type === 'graph') keep([gridLines(order.x, KNOWN_INPUTS - 1)])
      const results = plotted?.map((one, index) => ({
        plotted: { ...one, object: withOrigin(one.object, order) },
        warning: warningFor(order, one, order.type === 'implicit' ? order.levels[index].value : 0, hasValues, values.problem, view, bending),
      }))
      return results ? { results, known } : null
    } finally {
      end()
    }
  }

  function plot(json: string, values: PythonValues): string | undefined {
    if (!current) return 'The run has ended, so nothing can be drawn'
    const { view, draft, state, scene, bending, isChanging } = current
    const wider = isChanging ? CHANGES : undefined
    const order = JSON.parse(json) as PlotOrder
    let result: ReturnType<typeof plotWith>
    try {
      result = plotWith(order, values, view, draft, bending, wider)
    } catch (error) {
      if (error instanceof MappingFailed) return error.message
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
    if (bending) {
      const copy = values.copy()
      current.copies.push(copy)
      result.results.forEach((_, at) => current!.plots.set(index + at, { order, values: copy, at }))
    }
    if ((order.type === 'graph' || order.type === 'parametric' || order.type === 'implicit') && result.known) {
      state.kept.push({ order, values: values.copy(), index, known: result.known, part: draft ? 'draft' : partOf(order, view, bending), ...(wider && { wider }), ...(current.bend !== undefined && { bend: current.bend }) })
    }
  }

  function forget(frame: string) {
    for (const values of new Set(frames.get(frame)?.kept.map(one => one.values))) values.destroy()
    frames.get(frame)?.shape?.mapping?.destroy()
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

    run({ id, frame, code, sliders, axes, view, center, middle = center, draft, data = [], coordinates }) {
      forget(frame)
      rounds = 0
      const state: FrameState = { kept: [], keptObjects: [], shape: coordinates ? { coordinates } : null, grid: null, warnings: [], seen: new Map() }
      const isOwn = coordinates?.type === 'own'
      const drawn: SceneObject[] = []
      current = { view, draft, data, scene: drawn, points: 0, characters: 0, state, animator: animatorFor(drawn, state, draft, center), isChanging: false, originals: new Map(), plots: new Map(), copies: [], ...(state.shape && !isOwn && { bending: bendingFor(state.shape, view) }) }
      frames.set(frame, state)
      try {
        const { output, error, values } = JSON.parse(runModule.run(code, JSON.stringify({ sliders, ...axes, seen: farthestSeen(view, coordinates), isDraft: draft, coordinates: coordinates ? aboutOf(coordinates, view) : null }))) as { output: string; error: CodeError | null; values: Values | null }
        const { scene, characters, animator } = current
        const timeline = error ? null : animator.timeline()
        if (timeline?.frame?.bend) timeline.frame.bend.straight = state.straight!
        if (timeline) {
          state.timeline = { timeline, count: scene.length }
          sampleWider(state, scene, current, middle)
        }
        const { points } = current
        // The code can catch the error of a limit, but the run still drew too much
        const isTooMuch = scene.length > LIMITS.objectsPerRun || points > LIMITS.pointsPerRun || characters > LIMITS.textCharacters
        let tooMuch = isTooMuch && !error ? { message: 'The run drew more than is allowed', line: null, details: '' } : error
        let grid: SceneObject | null = null
        try {
          // Its grid is also there when the code has a mistake, because the frame would be empty without it
          if (isOwn && current.bending) {
            grid = gridOf(bendingFor(state.shape!, view), coordinates, view)
            const bend = error ? undefined : timeline?.frame?.bend
            if (bend) {
              // The picture of a moment has one of them, so none is the grid of the whole frame
              grid = null
              bend.grids = state.grids = gridsBetween(state, view).map(one => scene.push(one) - 1)
            }
          }
        } catch (failure) {
          if (!(failure instanceof MappingFailed)) throw failure
          tooMuch ??= { message: failure.message, line: null, details: '' }
        }
        if (!tooMuch && grid) {
          state.grid = scene.length
          scene.push(grid)
        }
        if (tooMuch) forget(frame)
        return {
          type: 'result', id, scene: !tooMuch ? scene : grid ? [grid] : [], ...(timeline && !tooMuch && { timeline }), warnings: tooMuch ? [] : textsOf(state), output, error: tooMuch, rounds,
          ...(values && !tooMuch && { names: values.names.map(({ members, own = [], ...one }) => ({ ...one, ...(members !== undefined && { ...(members.length <= 200 && { type: members }), members: [...own, ...values.members[members]] }) })) }),
        }
      } finally {
        for (const values of current?.copies ?? []) values.destroy()
        current = null
      }
    },

    sample({ id, frame, view, middle, isExport = false }) {
      const state = frames.get(frame)
      if (!state) return { type: 'changed', id }
      rounds = 0
      const objects: Extract<Sampled, { type: 'sampled' }>['objects'] = []
      try {
        const bending = state.shape ? bendingFor(state.shape, view) : undefined
        const bendings = new Map<number, Bending>()
        const bendingOfKept = ({ bend }: { bend?: number }) => {
          if (bend === undefined || !state.straight) return bending
          if (!bendings.has(bend)) bendings.set(bend, bendingAt(state.shape!, view, state.straight, bend))
          return bendings.get(bend)!
        }
        // How far one sees later depends on where the user is now
        const all = state.timeline?.timeline.frame?.look && widerOf(state.timeline.timeline, state.timeline.count, middle)
        for (const kept of state.kept) {
          const { order, values, index, known, only } = kept
          const wider = all && widerFor(kept, all)
          if (kept.wider && wider) kept.wider = { ...kept.wider, places: wider.places }
          const part = kept.wider ? '' : partOf(order, view, bending)
          if (part !== '' && part === kept.part) continue
          if (!isStillTheSame(values, known)) return { type: 'changed', id }
          const result = plotWith(order, values, view, false, bendingOfKept(kept), kept.wider)
          if (!result) return { type: 'changed', id }
          for (const [at, one] of result.results.entries()) {
            if (one.plotted.object.type !== 'curve') return { type: 'changed', id }
            if (only !== undefined && only !== at) continue
            const place = only === undefined ? index + at : index
            objects.push({ index: place, object: one.plotted.object })
            if (!isExport) noteWarning(state, place, order, one)
          }
          if (!isExport) kept.part = part
        }
        if (bending) {
          for (const { object, isTurned, index, bend } of state.keptObjects) {
            const bent = bendObject(object, isTurned, bendingOfKept({ ...(bend !== undefined && { bend }) })!, view, false).object
            if (bent) objects.push({ index, object: bent })
          }
          if (state.grids) gridsBetween(state, view).forEach((object, at) => objects.push({ index: state.grids![at], object }))
          if (state.grid !== null) objects.push({ index: state.grid, object: gridOf(bending, state.shape!.coordinates, view) })
        }
      } catch (error) {
        // The run shows the error to the user, with its line
        if (error instanceof CodeFailed) return { type: 'changed', id }
        throw error
      }
      return { type: 'sampled', id, objects, warnings: textsOf(state) }
    },

    locate({ id, frame, at }) {
      const shape = frames.get(frame)?.shape
      if (!shape?.mapping || shape.coordinates.type !== 'own') return { type: 'changed', id }
      const { evaluate, end } = evaluatorOf(shape.mapping)
      try {
        const answers = coordinatesFor(evaluate, usualRanges(shape.coordinates, at.length === 2 ? '2d' : '3d'), at)
        return { type: 'located', id, answers: answers.slice(0, MOST_ANSWERS) }
      } catch (error) {
        if (error instanceof CodeFailed) return { type: 'changed', id }
        throw error
      } finally {
        end()
      }
    },
  }

  /** The grid of an own mapping on its way from straight axes. The same lines each time, with the same number of points. */
  function gridsBetween({ shape, straight }: FrameState, view: SeenIn): GridObject[] {
    const { coordinates } = shape!
    const chosen = bendingFor(shape!, view)
    return Array.from({ length: GRIDS }, (_, step) => evenGrid(gridOf(bendingAt(shape!, view, straight!, step / (GRIDS - 1)), coordinates, view, 'pi', chosen)))
  }

  /** Where an animation brings a plot. All levels of an implicit one are sampled together. */
  function widerFor({ order, index, only }: Kept, all: ReturnType<typeof widerOf>): Wider | undefined {
    const count = order.type === 'implicit' && only === undefined ? order.levels.length : 1
    return Array.from({ length: count }, (_, level) => all.get(index + level)).find(one => one)
  }

  /** Samples more of the plots that an animation moves or turns into something else. */
  function sampleWider(state: FrameState, scene: SceneObject[], run: Current, middle: RunRequest['middle']) {
    const { timeline, count } = state.timeline!
    const all = widerOf(timeline, count, middle)
    for (const kept of state.kept) {
      const wider = widerFor(kept, all)
      // Where the axes bend, the next picture is so near that nothing comes from far away
      if (!wider || (kept.isTwin && wider.places.length === 0)) continue
      const isDone = kept.wider !== undefined && wider.places.length === 0
      kept.wider = kept.isTwin ? { ...wider, isMixed: false } : wider
      if (isDone || !isStillTheSame(kept.values, kept.known)) continue
      try {
        plotWith(kept.order, kept.values, run.view, run.draft, kept.bend === undefined ? run.bending : bendingAt(state.shape!, run.view, state.straight!, kept.bend), kept.wider)?.results.forEach(({ plotted }, at) => {
          if (kept.only !== undefined && kept.only !== at) return
          const place = kept.only === undefined ? kept.index + at : kept.index
          run.points += pointCount(plotted.object) - pointCount(scene[place])
          scene[place] = plotted.object
        })
      } catch (error) {
        // It gives no value any more. What was drawn stays
        if (!(error instanceof CodeFailed)) throw error
      }
    }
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

/** So many grids of an own mapping are made on the way from straight axes. */
const GRIDS = 25
/** The most cells along each side of a surface on its way there. */
const CELLS_BETWEEN = 50
const POINTS_OF_LINE = 48

/** The same lines with the same number of points each, evenly along their length. */
function evenGrid(grid: GridObject): GridObject {
  const { dimension, points, ends } = grid
  const even = new Float64Array(ends.length * POINTS_OF_LINE * dimension)
  let from = 0
  ends.forEach((end, line) => {
    const long = [0]
    for (let at = from + 1; at < end; at++) {
      let square = 0
      for (let axis = 0; axis < dimension; axis++) square += (points[at * dimension + axis] - points[(at - 1) * dimension + axis]) ** 2
      long.push(long[long.length - 1] + Math.sqrt(square))
    }
    let at = 0
    for (let step = 0; step < POINTS_OF_LINE; step++) {
      const wanted = step / (POINTS_OF_LINE - 1) * long[long.length - 1]
      while (at + 2 < long.length && long[at + 1] < wanted) at++
      const part = long.length < 2 || long[at + 1] === long[at] ? 0 : (wanted - long[at]) / (long[at + 1] - long[at])
      for (let axis = 0; axis < dimension; axis++) {
        const a = points[(from + at) * dimension + axis]
        even[(line * POINTS_OF_LINE + step) * dimension + axis] = part === 0 ? a : a + part * (points[(from + at + 1) * dimension + axis] - a)
      }
    }
    from = end
  })
  return { ...grid, points: even, ends: ends.map((_, line) => (line + 1) * POINTS_OF_LINE) }
}

/** What the drawing functions have to know about the coordinates. */
function aboutOf(coordinates: ShownCoordinates, { mode }: SeenIn) {
  const { type, bendsShapes = false } = coordinates
  const ranges = usualRanges(coordinates, mode)
  return {
    type, bendsShapes,
    // An angle has a whole turn, and an own mapping the part that its grid shows
    ranges: ranges.map((range, axis) => (type === 'own' || ANGLES[type].some(angle => angle === axis) ? range : null)),
    logs: type === 'logarithmic' ? [coordinates.x, coordinates.y] : [false, false, false],
    formulas: type === 'own' ? [coordinates.x, coordinates.y, coordinates.z].slice(0, ranges.length) : null,
  }
}

export function install(python: PyodideAPI, files: Record<string, string>) {
  const sites = python.runPython('import site; site.getsitepackages()[0]') as string
  python.FS.mkdirTree(`${sites}/yudimath`)
  for (const [name, source] of Object.entries(files)) python.FS.writeFile(`${sites}/yudimath/${name}`, source)
  python.runPython('import importlib; importlib.invalidate_caches()')
}
