import { whyTooMuch } from '../core/board/amount'
import { formulasOf, type ShownCoordinates } from '../core/board/coordinates'
import { axesOf, hasWork, slidersOf, usesData } from '../core/board/inputs'
import type { Film } from '../core/board/film'
import { drawnOf, type Scene, type SceneObject } from '../core/board/scene'
import type { Coordinates, Frame, Parameter } from '../core/board/schema'
import { FOLLOWING, type KnownName, type RunRequest, type SeenIn } from '../runtime/protocol'
import { forgetFrame, giveTable, hasTable, locateInPython, onPythonStatus, pythonStatus, renewPython, runPython, samplePython, stopPython, type RunResult } from '../runtime/python'
import { onAreaChange } from './area'
import { centerOf, isShown, isStillGood, seenIn } from './seen'
import { currentBoard, findFrame, useApp, wholeScene, type AppState, type Run } from './state'
import { textOf } from './tables'

/**
 * Runs the code of frames, one after the other. While a frame waits, more requests for it are one
 * run of the newest code, so a slider that moves does not leave a queue of old positions.
 */

/** A slider sends many values. While they come, the pictures are coarser. This long after the last one they are fine. */
const FINE_AFTER_MS = 200
/** What happens when all runs that the user asked for are done. `playing.ts` sets it, because it builds on this file. */
let afterUserRuns = () => {}
export const onUserRunsEnd = (then: () => void): void => { afterUserRuns = then }
/** One of the runs that began together has a new picture. */
let hasNewPicture = false
/** A mistake in one frame does not keep the others from playing. After a stop nothing starts by itself. */
function userRunEnded(how: 'good' | 'failed' | 'stopped') {
  hasNewPicture = how !== 'stopped' && (hasNewPicture || how === 'good')
  if (!hasNewPicture || [...waiting.values()].some(one => one.isByUser)) return
  hasNewPicture = false
  afterUserRuns()
}

/** Waits until no frame has a run left, also not the fine one after a slider that moved. */
let afterAllRuns: (() => void) | null = null
export function whenRunsEnd(then: () => void): void {
  afterAllRuns = then
  tellEnd()
}
function tellEnd() {
  if (!afterAllRuns || isWorking || waiting.size > 0 || fineTimers.size > 0) return
  const then = afterAllRuns
  afterAllRuns = null
  then()
}

/** Runs that nobody asked for are only mentioned when they take this long. */
const MENTION_AFTER_MS = 500
/** Curves follow a zoom or a pan not more often than this. */
const FOLLOW_VIEW_MS = 100

interface Wanted {
  isByUser: boolean
  isDraft: boolean
}

/** The frames that wait for a run. */
const waiting = new Map<string, Wanted>()
/** The frames whose curves are needed for another view. */
const waitingForView = new Set<string>()
const fineTimers = new Map<string, ReturnType<typeof setTimeout>>()
/** From straight axes to the shape of the coordinates, or back. */
const BEND_MS = 900
interface Move { from: number; to: 0 | 1; start: number; straight: NonNullable<Coordinates['straight']> }
/** The frames that are on this way. */
const moves = new Map<string, Move>()
/** The view that the curves of a frame were sampled for. Null when finer ones were too much for the board. */
const sampledFor = new Map<string, SeenIn | null>()
let isWorking = false
/** For a picture, nothing of the app shows the run. */
let running: { id: string; isPreview: boolean; isForPicture?: boolean } | null = null
let lastId = 0
/** Ends the wait for the data of the run in progress. */
let stopLoading: (() => void) | null = null
/** Changes when another board opens. The id is not enough, because a copy of a board gets a new one */
let session = 0

/** Other work for Python. It comes before the runs, because somebody waits for it. */
const tasks: (() => Promise<void>)[] = []

/**
 * What a form or a drag tries out in a frame, before it is a part of the board. A slider with the name of one of the frame takes its
 * place. `isDraft`: the pointer moves, so every picture on the way is shown, and it has to come soon.
 */
interface Content { code: string; sliders: readonly Parameter[]; isDraft?: boolean }
/** The picture of a frame, the code that drew it, and what the last run did. */
interface Shown { scene?: Scene; film?: Film; drawnBy?: string; drawnIn?: ShownCoordinates | null; run?: Run }
/** `before` comes back when the user closes the form. */
const previews = new Map<string, Content & { before: Shown }>()

/**
 * The code that finished last, by frame, together with the formulas of an own mapping. Only code that has finished before runs
 * again without the user: after undo, and when a board opens. Otherwise a loop without an end would
 * keep the processor busy every time.
 */
const finished = new Map<string, string>()
const finishedCodes = new Set<string>()

/** What the last run of a frame left in its variables, for the help of the editor. */
const values = new Map<string, readonly KnownName[]>()
export const valuesOf = (id: string): readonly KnownName[] => values.get(id) ?? []

type Work = Pick<Frame, 'code' | 'coordinates'>

const keyOf = ({ code, coordinates }: Work) => code + formulasOf(coordinates)

export const hasFinished = (frame: Work & Pick<Frame, 'id'>) => finished.get(frame.id) === keyOf(frame)
export const hasFinishedOnce = (frame: Work) => !hasWork(frame) || finishedCodes.has(keyOf(frame))

export function rememberFinished(frame: Work & Pick<Frame, 'id'>): void {
  finished.set(frame.id, keyOf(frame))
  finishedCodes.add(keyOf(frame))
}

/** A run of this frame is on its way. */
export const isAwaited = (id: string): boolean => waiting.has(id) || (running?.id === id && !running.isForPicture)

/** Forgets everything about the frames of a board that was closed. */
export function resetRunner(): void {
  session++
  afterAllRuns = null
  middles.clear()
  for (const timer of fineTimers.values()) clearTimeout(timer)
  for (const one of [waiting, waitingForView, fineTimers, sampledFor, finished, finishedCodes, previews, values, moves]) one.clear()
  stopLoading?.()
  renewPython()
}

/** Ends the run in progress, also while it still waits for its data. */
function stopRunning() {
  if (stopLoading) stopLoading()
  else stopPython()
}

/** Runs code, after Python has got the tables of the board that the code can use. */
async function runWithData(order: Omit<RunRequest, 'type'>, onProgress: (text: string | null) => void): Promise<RunResult> {
  const { data = [] } = currentBoard()
  if (data.length === 0 || !usesData(order)) return runPython(order, onProgress)
  const found = new Map<string, Awaited<ReturnType<typeof textOf>>>()
  const isStopped = new Promise<'stopped'>(resolve => { stopLoading = () => resolve('stopped') })
  try {
    // Python can be a new one after each wait
    for (let next; (next = data.find(({ hash }) => !hasTable(hash) && !found.has(hash)));) {
      onProgress(`Loading the data “${next.name}”`)
      const answer = await Promise.race([textOf(next.hash), isStopped])
      if (answer === 'stopped') return { type: 'stopped', reason: 'user', message: 'Stopped' }
      found.set(next.hash, answer)
    }
  } finally {
    stopLoading = null
  }
  if (pythonStatus().state !== 'ready') return { type: 'stopped', reason: 'broken', message: 'Python had to restart. Run the code again' }
  const list = data.map(({ name, hash, columns }) => {
    const one = found.get(hash)
    if (one && 'why' in one) return { name, hash, why: one.why }
    if (one && !hasTable(hash)) giveTable({ hash, columns, text: one.text })
    return { name, hash }
  })
  return runPython({ ...order, data: list }, onProgress)
}

const setRun = (id: string, run: Run) => useApp.setState(({ runs }) => ({ runs: { ...runs, [id]: run } }))

/** What code has drawn. */
type Drawing = Pick<Shown, 'film'> & { scene: Scene }

const setScene = (id: string, { scene, film }: Drawing, code: string, coordinates: ShownCoordinates | null) =>
  useApp.setState(({ scenes, films, drawnBy, drawnIn }) => ({ scenes: { ...scenes, [id]: scene }, films: withFilm(films, id, film), drawnBy: { ...drawnBy, [id]: code }, drawnIn: { ...drawnIn, [id]: coordinates } }))

function shownNow(id: string): Shown {
  const { scenes, films, drawnBy, drawnIn, runs } = useApp.getState()
  return { scene: scenes[id], film: films[id], drawnBy: drawnBy[id], drawnIn: drawnIn[id], run: runs[id] }
}

/** Shows this without a run. Python has no functions for it, so its curves do not follow the view. */
function showWithoutRun(id: string, { scene, film, drawnBy, drawnIn, run }: Shown) {
  clearTimeout(fineTimers.get(id))
  for (const one of [waiting, waitingForView, fineTimers, sampledFor]) one.delete(id)
  useApp.setState(state => ({
    scenes: withOne(state.scenes, id, scene), films: withFilm(state.films, id, film), drawnBy: withOne(state.drawnBy, id, drawnBy), drawnIn: withOne(state.drawnIn, id, drawnIn), runs: withOne(state.runs, id, run),
  }))
}

const withOne = <T>(record: Readonly<Record<string, T>>, id: string, value: T | undefined): Record<string, T> =>
  Object.fromEntries([...Object.entries(record).filter(([one]) => one !== id), ...(value === undefined ? [] : [[id, value] as const])])

/** Most frames have no film, and then the record stays the same one. */
const withFilm = (films: AppState['films'], id: string, film: Film | undefined) => (films[id] === film ? films : withOne(films, id, film))

/** Takes away a picture that is wrong now and that no run will replace, because its numbers mean something else in the new coordinates. */
export const dropPicture = (id: string): void => showWithoutRun(id, {})

/** A frame without code has no picture. Python is not needed for that. */
function clearPicture(id: string) {
  finished.delete(id)
  values.delete(id)
  showWithoutRun(id, {})
}

/**
 * Shows what the frame would look like with this code and these new sliders. Null ends that, and the frame shows what it did
 * before. An error leaves the last picture, because the user is still typing.
 */
export function previewCode(id: string, content: Content | null): void {
  const frame = findFrame(useApp.getState(), id)
  const old = previews.get(id)
  if (content !== null) {
    if (!frame || (old?.code === content.code && old.sliders === content.sliders)) return
    previews.set(id, { ...content, before: old?.before ?? shownNow(id) })
    useApp.setState({ preview: { id, status: 'working' } })
    requestRun(id, { isDraft: content.isDraft === true })
    return
  }
  useApp.setState({ preview: null })
  if (!old) return
  previews.delete(id)
  if (!frame) {
    // Nothing of it may run when undo brings the frame back
    clearTimeout(fineTimers.get(id))
    waiting.delete(id)
    return
  }
  const canRun = hasFinishedOnce(frame)
  const { before } = old
  const { run } = shownNow(id)
  // The user pressed Run, and the preview took the place of that run in the queue
  const isOwed = run?.status === 'working' && !(running?.id === id && !running.isPreview)
  // The user did not add the code, or it never worked
  if (frame.code !== old.code || !canRun) showWithoutRun(id, before.run?.status === 'working' ? { ...before, run } : before)
  if (canRun || isOwed) requestRun(id, { isByUser: isOwed })
}

/** The board has now what the preview showed. Its picture stays until the run of the board is done. */
export function keepPreview(id: string): void {
  previews.delete(id)
  useApp.setState({ preview: null })
  requestRun(id)
}

/** What a run or the grid shows at this moment. */
function coordinatesNow({ id, coordinates }: Frame): ShownCoordinates | null {
  const move = moves.get(id)
  if (!coordinates || !move) return coordinates ?? null
  const part = Math.min(1, Math.max(0, performance.now() - move.start) / BEND_MS)
  if (part < 1) return { ...coordinates, straight: move.straight, bend: move.from + (move.to - move.from) * part * part * (3 - 2 * part) }
  moves.delete(id)
  return coordinates
}

/**
 * Lets the frame move between straight axes and the shape of its coordinates. Its runs show the way, and the grid of a frame
 * without a run moves alone.
 */
export function startMove(frame: Frame, straight: Move['straight']): void {
  const to = frame.coordinates?.straight ? 0 : 1
  const from = moves.has(frame.id) ? coordinatesNow(frame)?.bend ?? 1 - to : 1 - to
  moves.set(frame.id, { from, to, start: performance.now(), straight })
}

/** For a frame that nothing runs for. */
export function moveGrid(id: string): void {
  const startedIn = session
  requestAnimationFrame(function step() {
    const frame = findFrame(useApp.getState(), id)
    if (session !== startedIn || !frame || !moves.has(id) || isAwaited(id)) return
    const coordinates = coordinatesNow(frame)
    const isMoving = moves.has(id)
    useApp.setState(({ drawnIn }) => ({ drawnIn: withOne(drawnIn, id, isMoving ? coordinates : undefined) }))
    if (isMoving) requestAnimationFrame(step)
  })
}

/** Runs the code of a frame soon. `isDraft`: more changes are coming, so be quick, and draw it well after the last one. */
export function requestRun(id: string, { isByUser = false, isDraft = false }: Partial<Wanted> = {}): void {
  const frame = findFrame(useApp.getState(), id)
  if (frame && !hasWork({ ...frame, ...previews.get(id) })) {
    clearPicture(id)
    if (isByUser) setRun(id, { status: 'done', output: '', warnings: ['There is no code to run yet. Add something with the tools below the board, or write Python here.'] })
    return
  }
  const before = waiting.get(id)
  waiting.set(id, { isByUser: isByUser || before?.isByUser === true, isDraft })
  clearTimeout(fineTimers.get(id))
  fineTimers.delete(id)
  if (isDraft) fineTimers.set(id, setTimeout(() => requestRun(id), FINE_AFTER_MS))
  if (isByUser) setRun(id, { status: 'working' })
  resumeRuns()
}

/** Ends the run of this frame, or takes it out of the queue. */
export function stopRun(id: string): void {
  waiting.delete(id)
  if (running?.id === id) stopRunning()
  if (running?.id !== id || running.isForPicture) setRun(id, { status: 'stopped', message: 'Stopped' })
}

/** Starts the work when there is some. Also called when Python gets ready. */
export function resumeRuns(): void {
  if (isWorking || (tasks.length === 0 && waiting.size === 0 && waitingForView.size === 0) || pythonStatus().state !== 'ready') return
  isWorking = true
  void work()
}

async function work() {
  try {
    while (pythonStatus().state === 'ready') {
      const task = tasks.shift()
      const [next] = waiting
      const [view] = waitingForView
      if (task) await task()
      else if (next) {
        waiting.delete(next[0])
        waitingForView.delete(next[0])
        await runFrame(...next)
      } else if (view) {
        waitingForView.delete(view)
        await sampleFrame(view)
      } else break
      // The page draws the result before the next one starts. Else a slider would only show the end
      await new Promise(resolve => setTimeout(resolve))
    }
  } finally {
    isWorking = false
  }
  tellEnd()
}

/** True when the answer is still wanted. The user can close the board or delete the frame while Python works. */
const isWanted = (id: string, startedIn: number) => session === startedIn && findFrame(useApp.getState(), id) !== undefined

async function runFrame(id: string, wanted: Wanted) {
  const isPreview = previews.has(id)
  await runFor(id, wanted)
  // A form that was opened during the run goes back to what this run did
  const opened = previews.get(id)
  if (!isPreview && opened) opened.before = shownNow(id)
}

/** What was in the middle of each frame when its code ran first. */
const middles = new Map<string, { code: string; middle: readonly number[] | null }>()

/**
 * An animation that looks at a point brings it to the middle from there. When the user has looked around since then, and only a
 * slider moves, the picture stays where they brought it. A step of a lesson says itself what is in the middle.
 */
function middleOf(frame: Frame, code: string, isByUser: boolean): readonly number[] | null {
  const { frames, lesson } = useApp.getState().history.board
  const step = lesson?.steps[lesson.at]
  if (step?.view && frame.mode === '2d') return centerOf(frames, { ...frame, view: step.view }, frame)
  if (step?.camera && frame.mode === '3d') return centerOf(frames, { ...frame, camera: step.camera }, frame)
  const known = middles.get(frame.id)
  if (known?.code === code && !isByUser) return known.middle
  const middle = centerOf(frames, frame, frame)
  middles.set(frame.id, { code, middle })
  return middle
}

const middleNow = (frame: Frame) => centerOf(useApp.getState().history.board.frames, frame, frame)
const middleIn = (frame: Frame) => {
  const middle = middleNow(frame)
  return middle ? { middle } : {}
}

/** What Python has to run for a frame, or for the form that is open in it. */
function orderFor(frame: Frame, view: SeenIn, { isDraft = false, isByUser = false }: Partial<Wanted> = {}) {
  const preview = previews.get(frame.id)
  // The sliders of the frame can move while a form is open. A form has none with the same name
  const parameters = preview ? [...frame.parameters, ...preview.sliders] : frame.parameters
  const coordinates = coordinatesNow(frame)
  const { code } = preview ?? frame
  const center = middleOf(frame, code, isByUser)
  const middle = center && middleNow(frame)
  return {
    id: ++lastId, frame: frame.id, code, ...(center && { center }), ...(middle && { middle }), sliders: slidersOf({ parameters }), axes: axesOf(frame), view,
    draft: isDraft || coordinates?.bend !== undefined, ...(coordinates && { coordinates }),
  }
}

/** Why the board has no room for this picture of a frame, or null. */
function whyNoRoom(id: string, { scene, film }: Drawing): string | null {
  const state = useApp.getState()
  const others = state.history.board.frames.filter(frame => frame.id !== id)
  return whyTooMuch(others.map(frame => wholeScene(state, frame.id)), film?.scene ?? scene, wholeScene(state, id))
}

/** A picture that is too much for the board is a mistake like any other, so the last one stays. */
function withinBoard(id: string, result: RunResult): RunResult {
  const problem = result.type === 'result' && result.error === null ? whyNoRoom(id, result) : null
  return problem !== null && result.type === 'result' ? { ...result, error: { message: problem, line: null, details: '' } } : result
}

async function runFor(id: string, { isByUser, isDraft }: Wanted) {
  const state = useApp.getState()
  const frame = findFrame(state, id)
  if (!frame) return
  const startedIn = session
  const view = seenIn(state, frame)
  const preview = previews.get(id)
  const work = { id, code: (preview ?? frame).code, coordinates: frame.coordinates }
  const mention = (text?: string) => {
    if (isWanted(id, startedIn) && preview === undefined) setRun(id, { status: 'working', ...(text && { text }) })
  }
  let isMentioned = isByUser
  const timer = setTimeout(() => { isMentioned = true; mention() }, MENTION_AFTER_MS)

  running = { id, isPreview: preview !== undefined }
  const order = orderFor(frame, view, { isDraft, isByUser })
  const coordinates = order.coordinates ?? null
  const answer = await runWithData(order, text => { if (text !== null || isMentioned) mention(text ?? undefined) }).finally(() => {
    running = null
    clearTimeout(timer)
  })
  if (!isWanted(id, startedIn)) return

  const result = withinBoard(id, answer)
  const isGood = result.type === 'result' && result.error === null
  // After a stop nothing starts by itself
  if (result.type === 'stopped') moves.delete(id)
  const isOnWay = result.type === 'result' && coordinates?.bend !== undefined
  // Some functions refuse bent coordinates, and they can work at the end of the way
  if (!isGood && isOnWay && moves.delete(id)) return requestRun(id, { isByUser })
  if (isGood) {
    if (preview) finishedCodes.add(keyOf(work))
    else {
      rememberFinished(work)
      // Not while a slider moves
      if (result.names) values.set(id, result.names)
    }
    sampledFor.set(id, view)
  } else {
    // The old picture does not follow the view, because that could start this code again
    sampledFor.delete(id)
    const { drawnIn, scenes } = useApp.getState()
    // It has the old coordinates, and nobody could read it in the new ones
    if ((scenes[id] ?? result.type === 'result') && JSON.stringify(drawnIn[id] ?? null) !== JSON.stringify(coordinates)) {
      const grid = result.type === 'result' && result.scene.length > 0 ? result.scene : undefined
      useApp.setState(({ films }) => ({ scenes: withOne(scenes, id, grid), films: withFilm(films, id, undefined), drawnIn: withOne(drawnIn, id, grid && coordinates) }))
    }
  }
  if (preview !== undefined) {
    // The user typed on, or closed the form
    if (previews.get(id) !== preview && !(preview.isDraft && previews.get(id)?.isDraft)) return
    if (isGood && result.type === 'result') setScene(id, result, work.code, coordinates)
    if (isOnWay) requestRun(id)
    const problem = result.type === 'stopped' ? result.message : result.error?.message
    useApp.setState({
      preview: problem ? { id, status: 'failed', message: problem }
        : { id, status: 'done', warnings: result.type === 'result' ? result.warnings : [] },
    })
    return followView()
  }
  // After a mistake or a stop the last picture stays, so that the user does not lose sight of it
  if (result.type === 'result' && isGood) setScene(id, result, work.code, coordinates)
  if (isOnWay) requestRun(id, { isByUser: waiting.get(id)?.isByUser })
  // The user pressed Run again, so this is not the result to wait for
  if (waiting.get(id)?.isByUser) return
  if (isByUser && !isOnWay) userRunEnded(result.type === 'stopped' ? 'stopped' : isGood ? 'good' : 'failed')
  if (result.type === 'stopped') return setRun(id, { status: 'stopped', message: result.message })
  if (result.error) return setRun(id, { status: 'failed', error: result.error, output: result.output })
  setRun(id, { status: 'done', output: result.output, warnings: warningsOf(work.code, result.film?.scene ?? result.scene, result.warnings) })
  // The view can have changed since the run started
  followView()
}

/** What the run said. A picture without anything in it gets a reason. */
const warningsOf = (code: string, scene: Scene, warnings: string[]) =>
  code.trim() !== '' && drawnOf(scene).length === 0 && warnings.length === 0 ? ['The code ran, but it did not draw anything'] : warnings

/** The same drawing with finer curves. Their numbers are places in all that it has. */
function withObjects({ scene, film }: Drawing, objects: readonly { index: number; object: SceneObject }[]): Drawing {
  if (objects.length === 0) return { scene, film }
  const next = [...film?.scene ?? scene]
  for (const { index, object } of objects) if (next[index]?.type === object.type) next[index] = object
  if (!film) return { scene: next }
  const finer = film.withScene(next)
  return { film: finer, scene: finer.at(finer.timeline.length) }
}

async function sampleFrame(id: string) {
  const state = useApp.getState()
  const [frame, scene] = [findFrame(state, id), state.scenes[id]]
  if (!frame || !scene) return
  const startedIn = session
  const view = seenIn(state, frame)
  const result = await samplePython({ id: ++lastId, frame: id, view, ...middleIn(frame) })
  if (!isWanted(id, startedIn) || useApp.getState().scenes[id] !== scene) return
  // The worker does not have the functions any more, or they give other values now
  if (!result) {
    sampledFor.delete(id)
    if (hasFinished(frame)) requestRun(id)
    return
  }
  const old = { scene, film: state.films[id] }
  const finer = withObjects(old, result.objects)
  const problem = whyNoRoom(id, finer)
  // Curves that were refused are right for no view. The next change of the board tries it again, also after a zoom back
  sampledFor.set(id, problem === null ? view : null)
  if (result.objects.length === 0) return
  const next = problem === null ? finer : old
  useApp.setState(({ scenes, films }) => ({ scenes: { ...scenes, [id]: next.scene }, films: withFilm(films, id, next.film) }))
  if (useApp.getState().runs[id]?.status === 'done') {
    const { output } = useApp.getState().runs[id] as Extract<Run, { status: 'done' }>
    setRun(id, { status: 'done', output, warnings: warningsOf(frame.code, next.film?.scene ?? next.scene, problem === null ? result.warnings : [...result.warnings, `Its curves are as they were before you moved. ${problem}`]) })
  }
}

/** The frame has something, mostly curves, which Python can sample again, and which is too coarse or ends too early for this view. */
function needsCurves(id: string, view: SeenIn): boolean {
  const sampled = sampledFor.get(id)
  const state = useApp.getState()
  // In bent coordinates also straight lines and areas have points between their ends
  const follows = (object: SceneObject) => (object.type === 'curve' && object.source !== 'drawn') || (Boolean(state.drawnIn[id]) && FOLLOWING.includes(object.type))
  return sampled !== undefined && (sampled === null || !isStillGood(sampled, view)) && wholeScene(state, id).some(follows)
}

/** What the frames of a board draw. */
export type Drawn = Pick<AppState, 'scenes' | 'films'>

/**
 * The scenes for a picture that shows the frames somewhere else than the window does. Their curves are as long and as fine as
 * these views need them. Without Python the curves stay as they are on the screen.
 */
export function scenesFor(views: ReadonlyMap<string, SeenIn>): Promise<Drawn> {
  const startedIn = session
  if (pythonStatus().state === 'failed' || ![...views].some(([id, view]) => needsCurves(id, view))) {
    const { scenes, films } = useApp.getState()
    return Promise.resolve({ scenes, films })
  }
  return new Promise(resolve => {
    tasks.push(async () => {
      const { scenes: shown, films: played } = useApp.getState()
      const [scenes, films] = [{ ...shown }, { ...played }]
      try {
        for (const [id, view] of views) {
          if (session !== startedIn || pythonStatus().state !== 'ready') break
          const next = await drawingFor(id, view)
          if (!next) continue
          scenes[id] = next.scene
          if (next.film) films[id] = next.film
          else delete films[id]
        }
      } catch (error) {
        console.error('[runner]', error)
      }
      resolve({ scenes, films })
    })
    resumeRuns()
  })
}

async function drawingFor(id: string, view: SeenIn): Promise<Drawing | undefined> {
  const state = useApp.getState()
  const [frame, scene] = [findFrame(state, id), state.scenes[id]]
  const drawing = scene && { scene, film: state.films[id] }
  if (!frame || !drawing || !needsCurves(id, view)) return drawing
  const result = await samplePython({ id: ++lastId, frame: id, view, ...middleIn(frame), isExport: true })
  if (result) return withObjects(drawing, result.objects)
  if (!previews.has(id) && !hasFinished(frame)) return drawing
  // As in `sampleFrame`, but the screen keeps its scene. Else it would run for the window again, the board would be
  // saved again, and the next picture of it would start all of this once more
  running = { id, isPreview: false, isForPicture: true }
  const run = await runWithData(orderFor(frame, view), () => {}).finally(() => { running = null })
  return run.type === 'result' && run.error === null ? run : drawing
}

/** The last place that somebody asked for. An older one is of no use any more. */
let sought: { id: string; at: readonly number[]; resolve: (answers: number[][] | null) => void } | null = null

/** Which coordinates of an own mapping lie at a place. Null when nobody can say it, or when another place was asked for meanwhile. */
export function locate(id: string, at: readonly number[]): Promise<number[][] | null> {
  sought?.resolve(null)
  sought = null
  if (pythonStatus().state !== 'ready') return Promise.resolve(null)
  return new Promise(resolve => {
    sought = { id, at, resolve }
    if (!tasks.includes(answerSought)) tasks.push(answerSought)
    resumeRuns()
  })
}

async function answerSought() {
  // Python can have stopped since the question, and then nobody waits for the answer
  if (!sought) return
  const { id, at, resolve } = sought
  sought = null
  // It has the formulas since the last run that worked
  resolve(sampledFor.has(id) ? await locateInPython({ id: ++lastId, frame: id, at }).catch(() => null) : null)
}

/**
 * Runs a frame that is not on the board, such as one that the assistant proposes. Nothing of the app shows the run. It never fails:
 * without Python, and after `signal`, the answer says that it was stopped.
 */
export function runApart(frame: Frame, view: SeenIn, signal: AbortSignal): Promise<RunResult> {
  const startedIn = session
  return new Promise(resolve => {
    const stopped = (message: string) => finish({ type: 'stopped', reason: 'user', message })
    // Python keeps the functions of a frame by its name, and the real frame still needs its own
    const name = `apart-${frame.id}`
    const task = async () => {
      if (session !== startedIn) return stopped('Another board was opened')
      const { code, parameters, coordinates } = frame
      running = { id: name, isPreview: false, isForPicture: true }
      const center = centerOf([frame], frame, frame)
      const result = await runWithData({ id: ++lastId, frame: name, code, ...(center && { center }), sliders: slidersOf({ parameters }), axes: axesOf(frame), view, draft: false, ...(coordinates && { coordinates }) }, () => {}).finally(() => { running = null })
      if (result.type === 'result' && result.error === null && session === startedIn) finishedCodes.add(keyOf(frame))
      forgetFrame(name)
      finish(result)
    }
    const stop = () => {
      const place = tasks.indexOf(task)
      if (place >= 0) tasks.splice(place, 1)
      if (running?.id === name) stopRunning()
      else stopped('Stopped')
    }
    const watch = () => {
      const status = pythonStatus()
      if (status.state !== 'failed' || running?.id === name) return
      tasks.splice(tasks.indexOf(task), 1)
      stopped(status.message)
    }
    const forgetWatch = onPythonStatus(watch)
    function finish(result: RunResult) {
      signal.removeEventListener('abort', stop)
      forgetWatch()
      resolve(result)
    }
    if (signal.aborted) return stopped('Stopped')
    signal.addEventListener('abort', stop)
    tasks.push(task)
    watch()
    resumeRuns()
  })
}

let followTimer: ReturnType<typeof setTimeout> | undefined

/** Samples the curves again that are too coarse or end too early for what the user sees now. */
function followView(): void {
  followTimer ??= setTimeout(() => {
    followTimer = undefined
    const state = useApp.getState()
    waitingForView.clear()
    // What the user works with comes first. What nobody sees waits until it is there
    const seen = [...sampledFor.keys()].flatMap(id => findFrame(state, id) ?? []).filter(frame => isShown(state, frame))
    for (const frame of seen.sort((a, b) => Number(b.id === state.selectedId) - Number(a.id === state.selectedId))) {
      if (needsCurves(frame.id, seenIn(state, frame))) waitingForView.add(frame.id)
    }
    resumeRuns()
  }, FOLLOW_VIEW_MS)
}

/** Keeps the curves right while the user looks around, and frees what belongs to deleted frames. */
export function watchViews(): void {
  useApp.subscribe((state, before) => {
    if (state.history.board === before.history.board && state.maximized === before.maximized) return
    followView()
    if (state.history.board.frames === before.history.board.frames) return
    for (const id of sampledFor.keys()) {
      if (findFrame(state, id)) continue
      sampledFor.delete(id)
      values.delete(id)
      forgetFrame(id)
    }
  })
  onAreaChange(followView)
}
