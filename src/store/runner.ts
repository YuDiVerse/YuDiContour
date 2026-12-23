import { userPart } from '../core/board/frameCode'
import { LIMITS } from '../core/board/limits'
import { pointCount, type Frame, type Mode, type SceneObject } from '../core/board/schema'
import { isPythonReady, runPython } from '../runtime/python'
import { findFrame, useApp, type Run } from './state'

/**
 * Runs the code of frames, one after the other. While a frame waits, more requests for it are one
 * run of the newest code, so a slider that moves does not leave a queue of old positions.
 */

const PAUSE_MS = 10

/** The frames that wait, and if the user pressed Run */
const waiting = new Map<string, boolean>()
let isWorking = false
/** Changes when another board opens. The id is not enough, because a copy of a board gets a new one */
let session = 0

/**
 * The user's part of the code that finished last, by frame. A run cannot be stopped before phase 4, so
 * only code that has finished before runs again without the user: after undo, and when a board opens.
 * Otherwise a loop without an end would lock the page again and again.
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
  waiting.clear()
  finished.clear()
  finishedParts.clear()
}

const setRun = (id: string, run: Run) => useApp.setState(({ runs }) => ({ runs: { ...runs, [id]: run } }))

export function requestRun(id: string, isByUser = false): void {
  waiting.set(id, isByUser || waiting.get(id) === true)
  if (isByUser) setRun(id, { status: 'working' })
  resumeRuns()
}

/** Starts the work when there is some. Also called when Python gets ready. */
export function resumeRuns(): void {
  if (isWorking || waiting.size === 0 || !isPythonReady()) return
  isWorking = true
  void work()
}

async function work() {
  try {
    while (waiting.size > 0) {
      // Joins rapid changes, and gives the browser time to draw the last result
      await new Promise(resolve => setTimeout(resolve, PAUSE_MS))
      const next = waiting.entries().next().value
      if (!next) break
      waiting.delete(next[0])
      await runFrame(next[0])
    }
  } finally {
    isWorking = false
  }
}

/** The drawing functions whose result the renderers cannot show in this frame. */
function nameWhenHidden(object: SceneObject, mode: Mode): string | null {
  switch (object.type) {
    case 'vector': return mode === '3d' && object.start.length === 2 && object.end.length === 2 ? 'draw() with two components' : null
    case 'function': return mode === '3d' ? 'plot()' : null
    case 'implicit': return mode === '3d' ? 'plot_implicit()' : null
    case 'parametric': return mode === '3d' && !object.is3D ? 'plot_parametric() of a 2D curve' : null
    case 'surface': return mode === '2d' ? 'plot_surface()' : null
    case 'implicitSurface': return mode === '2d' ? 'plot_implicit_3d()' : null
    case 'determinant': return mode === '2d' && object.dimension === 3 ? 'fill_determinant() of a 3x3 matrix' : null
    case 'formula': return null
  }
}

/** The renderers skip what they cannot show. Until phases 5 to 7 replace them, the user is told here. */
function notShown(scene: readonly SceneObject[], mode: Mode, isInside3D: boolean): string | null {
  if (scene.length === 0) return null
  if (mode === '3d' && !isInside3D) {
    return 'The code ran, but its drawings are not shown: this version draws in 3D only inside a nested frame. Draw a frame inside this one and put the code there.'
  }
  const names = new Set(scene.map(object => nameWhenHidden(object, mode)).filter(name => name !== null))
  return names.size > 0 ? `The code ran, but a ${mode.toUpperCase()} frame cannot show ${[...names].join(', ')}.` : null
}

async function runFrame(id: string) {
  const frame = findFrame(useApp.getState(), id)
  if (!frame) return
  const startedIn = session

  const scene: SceneObject[] = []
  let points = 0
  let tooMuch: string | null = null
  const result = await runPython(frame.code, object => {
    points += pointCount(object)
    if (scene.length >= LIMITS.objectsPerRun) tooMuch = `One run can draw up to ${LIMITS.objectsPerRun.toLocaleString('en')} objects.`
    if (points > LIMITS.pointsPerRun) tooMuch = `One run can draw up to ${LIMITS.pointsPerRun.toLocaleString('en')} points.`
    if (tooMuch) throw new Error(tooMuch)
    scene.push({ ...object, id: `${id}-${scene.length}` })
  })

  // The user can close the board or delete the frame while Python works
  if (session !== startedIn || !findFrame(useApp.getState(), id)) return
  // The code can catch the error above, but the run still drew too much
  const error = tooMuch ?? (result.ok ? null : result.error)
  if (error === null) rememberFinished(frame)
  useApp.setState(({ scenes }) => ({ scenes: { ...scenes, [id]: error === null ? scene : [] } }))
  // The user pressed Run again, so this is not the result to wait for
  if (waiting.get(id) === true) return
  const isInside3D = findFrame(useApp.getState(), frame.parentId)?.mode === '3d'
  const warning = notShown(scene, frame.mode, isInside3D)
  setRun(id, error !== null ? { status: 'failed', error } : { status: 'done', ...(warning && { warning }) })
}
