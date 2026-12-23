import { userPart } from '../core/board/frameCode'
import type { Scene } from '../core/board/scene'
import type { Frame } from '../core/board/schema'
import type { SeenIn } from '../runtime/protocol'
import { forgetFrame, pythonStatus, renewPython, runPython, samplePython, stopPython } from '../runtime/python'
import { isStillGood, seenIn } from './seen'
import { findFrame, useApp, type Run } from './state'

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
/** The view that the curves of a frame were sampled for. */
const sampledFor = new Map<string, SeenIn>()
let isWorking = false
let running: string | null = null
let lastId = 0
/** Changes when another board opens. The id is not enough, because a copy of a board gets a new one */
let session = 0

/**
 * The user's part of the code that finished last, by frame. Only code that has finished before runs
 * again without the user: after undo, and when a board opens. Otherwise a loop without an end would
 * keep the processor busy every time.
 */
const finished = new Map<string, string>()
const finishedParts = new Set<string>()

export const hasFinished = ({ id, code }: Frame) => finished.get(id) === userPart(code)
export const hasFinishedOnce = ({ code }: Frame) => finishedParts.has(userPart(code))

export function rememberFinished({ id, code }: Frame): void {
  finished.set(id, userPart(code))
  finishedParts.add(userPart(code))
}

/** Forgets everything about the frames of a board that was closed. */
export function resetRunner(): void {
  session++
  for (const timer of fineTimers.values()) clearTimeout(timer)
  for (const one of [waiting, waitingForView, fineTimers, sampledFor, finished, finishedParts]) one.clear()
  renewPython()
}

const setRun = (id: string, run: Run) => useApp.setState(({ runs }) => ({ runs: { ...runs, [id]: run } }))

/** Runs the code of a frame soon. `isDraft`: more changes are coming, so be quick, and draw it well after the last one. */
export function requestRun(id: string, { isByUser = false, isDraft = false }: Partial<Wanted> = {}): void {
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
  if (running === id) stopPython()
  else setRun(id, { status: 'stopped', message: 'Stopped' })
}

/** Starts the work when there is some. Also called when Python gets ready. */
export function resumeRuns(): void {
  if (isWorking || (waiting.size === 0 && waitingForView.size === 0) || pythonStatus().state !== 'ready') return
  isWorking = true
  void work()
}

async function work() {
  try {
    while (pythonStatus().state === 'ready') {
      const [next] = waiting
      const [view] = waitingForView
      if (next) {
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

const slidersOf = ({ parameters }: Frame) => Object.fromEntries(parameters.map(({ name, value }) => [name, value]))

/** True when the answer is still wanted. The user can close the board or delete the frame while Python works. */
const isWanted = (id: string, startedIn: number) => session === startedIn && findFrame(useApp.getState(), id) !== undefined

async function runFrame(id: string, { isByUser, isDraft }: Wanted) {
  const state = useApp.getState()
  const frame = findFrame(state, id)
  if (!frame) return
  const startedIn = session
  const view = seenIn(state, frame)
  const mention = (text?: string) => {
    if (isWanted(id, startedIn)) setRun(id, { status: 'working', ...(text && { text }) })
  }
  let isMentioned = isByUser
  const timer = setTimeout(() => { isMentioned = true; mention() }, MENTION_AFTER_MS)

  running = id
  const result = await runPython({
    id: ++lastId, frame: id, code: frame.code, sliders: slidersOf(frame), view, draft: isDraft,
  }, text => { if (text !== null || isMentioned) mention(text ?? undefined) }).finally(() => {
    running = null
    clearTimeout(timer)
  })
  if (!isWanted(id, startedIn)) return

  const isGood = result.type === 'result' && result.error === null
  if (isGood) {
    rememberFinished(frame)
    sampledFor.set(id, view)
  } else {
    // The old picture does not follow the view, because that could start this code again
    sampledFor.delete(id)
  }
  // A stopped run says nothing new, so the last picture stays
  if (result.type === 'result') useApp.setState(({ scenes }) => ({ scenes: { ...scenes, [id]: result.scene } }))
  // The user pressed Run again, so this is not the result to wait for
  if (waiting.get(id)?.isByUser) return
  if (result.type === 'stopped') return setRun(id, { status: 'stopped', message: result.message })
  if (result.error) return setRun(id, { status: 'failed', error: result.error, output: result.output })
  setRun(id, { status: 'done', output: result.output, warnings: [...warningsOf(frame, result.scene, result.warnings), ...result.warnings] })
  // The view can have changed since the run started
  followView()
}

/** What only the app knows about the picture. */
function warningsOf(frame: Frame, scene: Scene, warnings: string[]): string[] {
  if (scene.length === 0) return warnings.length > 0 ? [] : ['The code ran, but it did not draw anything']
  const isInside3D = findFrame(useApp.getState(), frame.parentId)?.mode === '3d'
  // Phase 6 draws them here too
  return frame.mode === '3d' && !isInside3D
    ? ['The code ran, but its drawings are not shown: this version draws in 3D only inside a nested frame. Draw a frame inside this one and put the code there.']
    : []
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
  sampledFor.set(id, view)
  if (result.curves.length === 0) return
  const next = [...scene]
  for (const { index, curve } of result.curves) if (next[index]?.type === 'curve') next[index] = curve
  useApp.setState(({ scenes }) => ({ scenes: { ...scenes, [id]: next } }))
  if (useApp.getState().runs[id]?.status === 'done') {
    const { output } = useApp.getState().runs[id] as Extract<Run, { status: 'done' }>
    setRun(id, { status: 'done', output, warnings: [...warningsOf(frame, next, result.warnings), ...result.warnings] })
  }
}

let followTimer: ReturnType<typeof setTimeout> | undefined

/** Samples the curves again that are too coarse or end too early for what the user sees now. */
function followView(): void {
  followTimer ??= setTimeout(() => {
    followTimer = undefined
    const state = useApp.getState()
    for (const [id, view] of sampledFor) {
      const frame = findFrame(state, id)
      const dependsOnView = state.scenes[id]?.some(object => object.type === 'curve')
      if (frame && dependsOnView && !isStillGood(view, seenIn(state, frame))) waitingForView.add(id)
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
      forgetFrame(id)
    }
  })
  window.addEventListener('resize', followView)
}
