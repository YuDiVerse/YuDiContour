import { create } from 'zustand'
import { ApiProblem, getShown, getShownData } from '../cloud/api'
import { unpackContent } from '../core/board/content'
import { newId } from '../core/board/create'
import { renewBoard } from '../core/board/file'
import { startHistory } from '../core/board/history'
import { hasSameInputs, hasWork } from '../core/board/inputs'
import { splitParts } from '../core/board/parts'
import { LINK, type Board, type Frame } from '../core/board/schema'
import { splitShown } from '../core/board/shareFile'
import { isFilm, unpackScenes, type Scenes } from '../core/board/snapshot'
import { loadPython, onPythonStatus } from '../runtime/python'
import { runByUser } from './actions'
import { goTo, playAlone } from './playing'
import { hasFinished, hasFinishedOnce, requestRun, resumeRuns, stopRun, watchViews } from './runner'
import type { Room } from './room'
import { currentBoard, useApp, type AppState } from './state'
import { readTablesFrom, knownTablesOf, tablesOf } from './tables'
import { useUi } from './ui'

/**
 * The page of a shared board, for everybody who has its link. It has no account and saves nothing. The board comes
 * from a stranger: its stored picture is there at once, and its code waits until the visitor runs it or changes a number.
 */

export type ViewerStep = 'loading' | 'missing' | 'offline' | 'damaged' | 'ready'

export const useViewer = create<{ step: ViewerStep; /** The visitor wants the code to run, so Python is loading or there */ isRunning: boolean }>(() => ({ step: 'loading', isRunning: false }))

const [, place, secret = ''] = location.pathname.split('/')
/** It is inside the page of somebody else. */
export const isEmbedded = place === 'embed'
export const sharedLink = secret

async function read(link: string): Promise<{ board: Board; scenes: Scenes } | ViewerStep> {
  let bytes
  try {
    bytes = await getShown(link)
  } catch (error) {
    return error instanceof ApiProblem && error.code === 'not-found' ? 'missing' : 'offline'
  }
  const parts = splitShown(bytes)
  // Whatever an attacker finds, the page says that it is damaged
  const [content, scenes] = parts ? await Promise.all([unpackContent(parts.content), unpackScenes(parts.scenes)]).catch(() => []) : []
  return content?.ok && scenes ? { board: content.content.board, scenes } : 'damaged'
}

/** The tables of the board come in one file, and only when code uses them. */
function dataOf({ data = [] }: Board) {
  let loading: Promise<Uint8Array<ArrayBuffer>[] | null> | null = null
  return async (hash: string) => {
    loading ??= getShownData(sharedLink).then(bytes => splitParts(bytes, data.length)).catch((error: unknown) => {
      // The next run tries again
      loading = null
      throw error
    })
    return (await loading)?.[data.findIndex(one => one.hash === hash)] ?? null
  }
}

/** `isMissing`: the server has said that there is nothing. */
export async function openShared(isMissing: boolean): Promise<void> {
  useViewer.setState({ step: 'loading' })
  const found = isMissing || !LINK.test(sharedLink) ? 'missing' : await read(sharedLink)
  if (typeof found === 'string') return useViewer.setState({ step: found })
  const { board, scenes } = found
  const drawn = board.frames.filter(({ id }) => Object.hasOwn(scenes, id))
  const films = drawn.flatMap(({ id }) => {
    const film = scenes[id]
    return isFilm(film) ? [[id, film] as const] : []
  })
  const opened = films.length === 0 ? {} : await import('../core/board/film').then(({ createFilm }) => Object.fromEntries(films.map(([id, film]) => [id, createFilm(film)])))
  readTablesFrom(dataOf(board))
  useUi.setState({ isPanelOpen: false, isViewer: true, hasPanel: false, fitsNext: true })
  useApp.setState({
    isOpen: true, history: startHistory(board), foreignIds: new Set(board.frames.map(({ id }) => id)),
    scenes: Object.fromEntries(drawn.map(({ id }) => {
      const one = scenes[id]
      return [id, isFilm(one) ? opened[id].at(one.timeline.length) : one]
    })),
    films: opened,
    // So that a point can be found in its line, whose slider the visitor can drag
    drawnBy: Object.fromEntries(drawn.map(({ id, code }) => [id, code])),
    drawnIn: Object.fromEntries(drawn.map(({ id, coordinates }) => [id, coordinates ?? null])),
  })
  onPythonStatus(resumeRuns)
  watchViews()
  useApp.subscribe(runForVisitor)
  if (films.length > 0) {
    const [[, { moment }]] = films
    if (moment !== undefined) goTo(moment)
    playAlone('shared')
  }
  useViewer.setState({ step: 'ready' })
}

/** Frames that changed again during their first run. */
const owed = new Set<string>()

/** The first slider that moves, and the first step of a lesson, need the code. After its first run a frame follows by itself. */
function runForVisitor(state: AppState, before: AppState) {
  for (const id of owed) {
    const status = state.runs[id]?.status
    if (state.runs[id] === before.runs[id] || status === 'working') continue
    owed.delete(id)
    // A loop without an end does not start again by itself
    if (status !== 'stopped') requestRun(id)
  }
  if (state.history.board.frames === before.history.board.frames) return
  const old = new Map(before.history.board.frames.map(frame => [frame.id, frame]))
  const isNew = (frame: Frame) => !old.has(frame.id) || !hasSameInputs(old.get(frame.id)!, frame)
  const { frames } = state.history.board
  if (!frames.some(isNew)) return
  if (useViewer.getState().isRunning) {
    const isFirst = (frame: Frame) => !hasFinishedOnce(frame) && [undefined, 'working'].includes(state.runs[frame.id]?.status)
    for (const { id } of frames.filter(frame => isNew(frame) && isFirst(frame))) owed.add(id)
    return
  }
  allowRuns()
  for (const { id } of [...frames.filter(isNew), ...frames.filter(frame => !isNew(frame))]) requestRun(id)
}

function allowRuns() {
  useViewer.setState({ isRunning: true })
  useApp.setState({ foreignIds: new Set() })
  loadPython()
}

export const useHasCode = () => useApp(state => state.history.board.frames.some(hasWork))
export const useIsWorking = () => useApp(state => Object.values(state.runs).some(({ status }) => status === 'working'))

/** Runs all code of the board, or stops it. */
export function runShared(): void {
  const { runs } = useApp.getState()
  const working = Object.keys(runs).filter(id => runs[id].status === 'working')
  if (working.length > 0) return working.forEach(stopRun)
  if (!useViewer.getState().isRunning) allowRuns()
  currentBoard().frames.filter(hasWork).forEach(({ id }) => runByUser(id))
}

/** Puts the board, as it is now, to the boards of this browser and of the account, and opens it there. Gives the room when there is none. */
export async function copyShared(): Promise<Room | null> {
  const [{ storeBoard }, { accountIsKnown, readRoom }] = await Promise.all([import('./cloud'), import('./room')])
  await accountIsKnown()
  const room = await readRoom()
  if (room.isFull) return room
  const shown = currentBoard()
  const board = { ...renewBoard(shown, newId), source: { link: sharedLink, title: shown.settings.name } }
  if ((await tablesOf(board)).size < new Set(board.data?.map(({ hash }) => hash)).size) throw new ApiProblem('offline')
  // What the visitor has not run does not run by itself there either
  const idsOf = (isWanted: (frame: Frame) => boolean) => board.frames.filter((_, index) => isWanted(shown.frames[index])).map(({ id }) => id)
  await storeBoard({ id: board.id, updatedAt: Date.now(), board, finished: idsOf(hasFinished), foreign: idsOf(frame => !hasFinished(frame)) }, true, knownTablesOf(board))
  location.assign(`/board/${board.id}`)
  return null
}
