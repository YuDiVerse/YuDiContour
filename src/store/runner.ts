import { whyTooMuch } from '../core/board/amount'
import { axesOf, slidersOf, usesData } from '../core/board/inputs'
import type { CurveObject, Scene } from '../core/board/scene'
import type { Frame, Parameter } from '../core/board/schema'
import type { KnownName, RunRequest, SeenIn } from '../runtime/protocol'
import { forgetFrame, giveTable, hasTable, onPythonStatus, pythonStatus, renewPython, runPython, samplePython, stopPython, type RunResult } from '../runtime/python'
import { onAreaChange } from './area'
import { isShown, isStillGood, seenIn } from './seen'
import { currentBoard, findFrame, useApp, type AppState, type Run } from './state'
import { textOf } from './tables'

/**
 * Runs the code of frames, one after the other. While a frame waits, more requests for it are one
 * run of the newest code, so a slider that moves does not leave a queue of old positions.
 */

/** A slider sends many values. While they come, the pictures are coarser. This long after the last one they are fine. */
const FINE_AFTER_MS = 200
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

/** What a form tries out in a frame, before the user adds it. The sliders are the new ones, beside those of the frame. */
interface Content { code: string; sliders: readonly Parameter[] }
/** The picture of a frame, the code that drew it, and what the last run did. */
interface Shown { scene?: Scene; drawnBy?: string; run?: Run }
/** `before` comes back when the user closes the form. */
const previews = new Map<string, Content & { before: Shown }>()

/**
 * The code that finished last, by frame. Only code that has finished before runs
 * again without the user: after undo, and when a board opens. Otherwise a loop without an end would
 * keep the processor busy every time.
 */
const finished = new Map<string, string>()
const finishedCodes = new Set<string>()

/** What the last run of a frame left in its variables, for the help of the editor. */
const values = new Map<string, readonly KnownName[]>()
export const valuesOf = (id: string): readonly KnownName[] => values.get(id) ?? []

const isBlank = (code: string) => code.trim() === ''

export const hasFinished = ({ id, code }: Pick<Frame, 'id' | 'code'>) => finished.get(id) === code
export const hasFinishedOnce = ({ code }: Pick<Frame, 'code'>) => isBlank(code) || finishedCodes.has(code)

export function rememberFinished({ id, code }: Pick<Frame, 'id' | 'code'>): void {
  finished.set(id, code)
  finishedCodes.add(code)
}

/** Forgets everything about the frames of a board that was closed. */
export function resetRunner(): void {
  session++
  for (const timer of fineTimers.values()) clearTimeout(timer)
  for (const one of [waiting, waitingForView, fineTimers, sampledFor, finished, finishedCodes, previews, values]) one.clear()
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

const setScene = (id: string, scene: Scene, code: string) =>
  useApp.setState(({ scenes, drawnBy }) => ({ scenes: { ...scenes, [id]: scene }, drawnBy: { ...drawnBy, [id]: code } }))

function shownNow(id: string): Shown {
  const { scenes, drawnBy, runs } = useApp.getState()
  return { scene: scenes[id], drawnBy: drawnBy[id], run: runs[id] }
}

/** Shows this without a run. Python has no functions for it, so its curves do not follow the view. */
function showWithoutRun(id: string, { scene, drawnBy, run }: Shown) {
  clearTimeout(fineTimers.get(id))
  for (const one of [waiting, waitingForView, fineTimers, sampledFor]) one.delete(id)
  const put = <T>(record: Readonly<Record<string, T>>, value: T | undefined) =>
    Object.fromEntries([...Object.entries(record).filter(([one]) => one !== id), ...(value === undefined ? [] : [[id, value] as const])])
  useApp.setState(state => ({ scenes: put(state.scenes, scene), drawnBy: put(state.drawnBy, drawnBy), runs: put(state.runs, run) }))
}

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
    requestRun(id)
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

/** Runs the code of a frame soon. `isDraft`: more changes are coming, so be quick, and draw it well after the last one. */
export function requestRun(id: string, { isByUser = false, isDraft = false }: Partial<Wanted> = {}): void {
  const { code } = previews.get(id) ?? findFrame(useApp.getState(), id) ?? {}
  if (code !== undefined && isBlank(code)) {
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

/** What Python has to run for a frame, or for the form that is open in it. */
function orderFor(frame: Frame, view: SeenIn, isDraft = false) {
  const preview = previews.get(frame.id)
  // The sliders of the frame can move while a form is open
  const parameters = preview ? [...preview.sliders, ...frame.parameters] : frame.parameters
  return { id: ++lastId, frame: frame.id, code: (preview ?? frame).code, sliders: slidersOf({ parameters }), axes: axesOf(frame), view, draft: isDraft }
}

/** Why the board has no room for this picture of a frame, or null. */
function whyNoRoom(id: string, next: Scene): string | null {
  const { scenes, history: { board: { frames } } } = useApp.getState()
  return whyTooMuch(frames.filter(frame => frame.id !== id).map(frame => scenes[frame.id] ?? []), next, scenes[id] ?? [])
}

/** A picture that is too much for the board is a mistake like any other, so the last one stays. */
function withinBoard(id: string, result: RunResult): RunResult {
  const problem = result.type === 'result' && result.error === null ? whyNoRoom(id, result.scene) : null
  return problem !== null && result.type === 'result' ? { ...result, error: { message: problem, line: null, details: '' } } : result
}

async function runFor(id: string, { isByUser, isDraft }: Wanted) {
  const state = useApp.getState()
  const frame = findFrame(state, id)
  if (!frame) return
  const startedIn = session
  const view = seenIn(state, frame)
  const preview = previews.get(id)
  const { code } = preview ?? frame
  const mention = (text?: string) => {
    if (isWanted(id, startedIn) && preview === undefined) setRun(id, { status: 'working', ...(text && { text }) })
  }
  let isMentioned = isByUser
  const timer = setTimeout(() => { isMentioned = true; mention() }, MENTION_AFTER_MS)

  running = { id, isPreview: preview !== undefined }
  const answer = await runWithData(orderFor(frame, view, isDraft), text => { if (text !== null || isMentioned) mention(text ?? undefined) }).finally(() => {
    running = null
    clearTimeout(timer)
  })
  if (!isWanted(id, startedIn)) return

  const result = withinBoard(id, answer)
  const isGood = result.type === 'result' && result.error === null
  if (isGood) {
    if (preview) finishedCodes.add(code)
    else {
      rememberFinished({ id, code })
      // Not while a slider moves
      if (result.names) values.set(id, result.names)
    }
    sampledFor.set(id, view)
  } else {
    // The old picture does not follow the view, because that could start this code again
    sampledFor.delete(id)
  }
  if (preview !== undefined) {
    // The user typed on, or closed the form
    if (previews.get(id) !== preview) return
    if (isGood && result.type === 'result') setScene(id, result.scene, code)
    const problem = result.type === 'stopped' ? result.message : result.error?.message
    useApp.setState({
      preview: problem ? { id, status: 'failed', message: problem }
        : { id, status: 'done', warnings: result.type === 'result' ? result.warnings : [] },
    })
    return followView()
  }
  // After a mistake or a stop the last picture stays, so that the user does not lose sight of it
  if (result.type === 'result' && isGood) setScene(id, result.scene, code)
  // The user pressed Run again, so this is not the result to wait for
  if (waiting.get(id)?.isByUser) return
  if (result.type === 'stopped') return setRun(id, { status: 'stopped', message: result.message })
  if (result.error) return setRun(id, { status: 'failed', error: result.error, output: result.output })
  setRun(id, { status: 'done', output: result.output, warnings: warningsOf(result.scene, result.warnings) })
  // The view can have changed since the run started
  followView()
}

/** What the run said. A picture without anything in it gets a reason. */
const warningsOf = (scene: Scene, warnings: string[]) =>
  scene.length === 0 && warnings.length === 0 ? ['The code ran, but it did not draw anything'] : warnings

function withCurves(scene: Scene, curves: readonly { index: number; curve: CurveObject }[]): Scene {
  const next = [...scene]
  for (const { index, curve } of curves) if (next[index]?.type === 'curve') next[index] = curve
  return next
}

async function sampleFrame(id: string) {
  const state = useApp.getState()
  const [frame, scene] = [findFrame(state, id), state.scenes[id]]
  if (!frame || !scene) return
  const startedIn = session
  const view = seenIn(state, frame)
  const result = await samplePython({ id: ++lastId, frame: id, view })
  if (!isWanted(id, startedIn) || useApp.getState().scenes[id] !== scene) return
  // The worker does not have the functions any more, or they give other values now
  if (!result) {
    sampledFor.delete(id)
    if (hasFinished(frame)) requestRun(id)
    return
  }
  const finer = withCurves(scene, result.curves)
  const problem = whyNoRoom(id, finer)
  // Curves that were refused are right for no view. The next change of the board tries it again, also after a zoom back
  sampledFor.set(id, problem === null ? view : null)
  if (result.curves.length === 0) return
  const next = problem === null ? finer : scene
  useApp.setState(({ scenes }) => ({ scenes: { ...scenes, [id]: next } }))
  if (useApp.getState().runs[id]?.status === 'done') {
    const { output } = useApp.getState().runs[id] as Extract<Run, { status: 'done' }>
    setRun(id, { status: 'done', output, warnings: warningsOf(next, problem === null ? result.warnings : [...result.warnings, `Its curves are as they were before you moved. ${problem}`]) })
  }
}

/** The frame has curves, which Python can sample again, and which are too coarse or end too early for this view. */
function needsCurves(id: string, view: SeenIn): boolean {
  const sampled = sampledFor.get(id)
  return sampled !== undefined && (sampled === null || !isStillGood(sampled, view)) && useApp.getState().scenes[id]?.some(object => object.type === 'curve' && object.source !== 'drawn') === true
}

/**
 * The scenes for a picture that shows the frames somewhere else than the window does. Their curves are as long and as fine as
 * these views need them. Without Python the curves stay as they are on the screen.
 */
export function scenesFor(views: ReadonlyMap<string, SeenIn>): Promise<AppState['scenes']> {
  const startedIn = session
  if (pythonStatus().state === 'failed' || ![...views].some(([id, view]) => needsCurves(id, view))) return Promise.resolve(useApp.getState().scenes)
  return new Promise(resolve => {
    tasks.push(async () => {
      const scenes = { ...useApp.getState().scenes }
      try {
        for (const [id, view] of views) {
          if (session !== startedIn || pythonStatus().state !== 'ready') break
          const scene = await sceneFor(id, view)
          if (scene) scenes[id] = scene
        }
      } catch (error) {
        console.error('[runner]', error)
      }
      resolve(scenes)
    })
    resumeRuns()
  })
}

async function sceneFor(id: string, view: SeenIn): Promise<Scene | undefined> {
  const state = useApp.getState()
  const [frame, scene] = [findFrame(state, id), state.scenes[id]]
  if (!frame || !scene || !needsCurves(id, view)) return scene
  const result = await samplePython({ id: ++lastId, frame: id, view, isExport: true })
  if (result) return withCurves(scene, result.curves)
  if (!previews.has(id) && !hasFinished(frame)) return scene
  // As in `sampleFrame`, but the screen keeps its scene. Else it would run for the window again, the board would be
  // saved again, and the next picture of it would start all of this once more
  running = { id, isPreview: false, isForPicture: true }
  const run = await runWithData(orderFor(frame, view), () => {}).finally(() => { running = null })
  return run.type === 'result' && run.error === null ? run.scene : scene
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
      const { code, parameters } = frame
      running = { id: name, isPreview: false, isForPicture: true }
      const result = await runWithData({ id: ++lastId, frame: name, code, sliders: slidersOf({ parameters }), axes: axesOf(frame), view, draft: false }, () => {}).finally(() => { running = null })
      if (result.type === 'result' && result.error === null && session === startedIn) finishedCodes.add(code)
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
