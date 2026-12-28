import type { Film } from '../core/board/film'
import { LIMITS } from '../core/board/limits'
import type { DataRequest, LocateRequest, PageRequest, Reply, Request, RunRequest, SampleRequest } from './protocol'
import { readReply } from './protocol'

/**
 * Python for the app. It runs in a worker inside a hidden page on another origin, so the code of a
 * board cannot reach the app, its storage or the network. A run that takes too long ends together
 * with its worker, and a second worker is ready to take over.
 */

export type PythonStatus =
  | { state: 'loading'; step: number; of: number; text: string }
  | { state: 'ready' }
  | { state: 'failed'; message: string }

export type RunResult =
  /** The scene is the picture at the end of the film, when the code has one. */
  | (Omit<Extract<Reply, { type: 'result' }>, 'timeline'> & { film?: Film })
  /** The worker had to end. `user`: the Stop button. */
  | { type: 'stopped'; reason: 'user' | 'time' | 'broken'; message: string }

const TOO_LONG = `The code was stopped after ${LIMITS.runSeconds} seconds`
const PAGE_TIMEOUT_MS = 20_000
/** A worker that sends more messages than this for one request wants to keep the page busy. */
const MOST_MESSAGES = 300
/** Each package that begins to load gets time of its own, and all of them together get this. */
const MOST_LOADING_MS = 5 * 60_000
/** A question of the editor that takes longer than this has a text that is too hard. A run would have to wait for it. */
const LONG_HELP_MS = 2000
/** So often a worker that ran code has to say that it still answers. */
const PING_MS = 1000 * LIMITS.runSeconds

export interface PythonWorker {
  number: number
  port: MessagePort
  status: PythonStatus
  /** It ran code of the open board. */
  isUsed: boolean
  /** The tables that it has, by their hashes. */
  tables: Set<string>
  /** It got a table after its last answer, so it reads that before it does anything else. */
  isReading: boolean
  /** The next question whether it still answers, or the end of the time for that. */
  watch?: ReturnType<typeof setTimeout>
  isAsked: boolean
  /** Since when it works on a question of the editor, see `help.ts`. */
  helpingSince?: number
  /** It downloads the help, and nobody knows for how long. */
  isFetching?: boolean
  /** It has read the code of the open board for that. */
  hasRead?: boolean
}

interface Pending {
  worker: PythonWorker
  id: number
  messages: number
  /** When the first package began to load. */
  loadingSince: number | null
  /** The code runs. It cannot say so twice, or load again, to get more time. */
  isRunning: boolean
  timer: ReturnType<typeof setTimeout>
  onProgress(text: string | null): void
  finish(reply: Reply | Extract<RunResult, { type: 'stopped' }>): void
}

const origin = (): string => import.meta.env.VITE_SANDBOX_ORIGIN as string | undefined ||
  `${location.protocol}//${location.hostname}:${Number(location.port || (location.protocol === 'https:' ? 443 : 80)) + 1}`

/** The page of a board in a frame without an origin, as WordPress makes them. The sandbox has none there either, and both have the name `null`. */
const hasOrigin = () => self.origin !== 'null'

/** Only one page of the sandbox may be inside the page of somebody else, see `sandboxHeaders`. */
const pagePath = () => (location.pathname.startsWith('/embed/') ? '/embed' : '/')

let page: Promise<Window> | null = null
/** The first one runs the code, the second one waits. */
let workers: PythonWorker[] = []
let pending: Pending | null = null
let lastNumber = 0
let status: PythonStatus = { state: 'loading', step: 0, of: 3, text: 'Loading Python' }
const listeners = new Set<() => void>()

/**
 * The worker that waits answers the questions of the editor meanwhile, so they never stand before a run. No code of a board has
 * ever run in it. `help.ts` fills this in. It loads with the editor, because most visitors never write code.
 */
export const spare = {
  /** Null while it loads. */
  ready: () => (workers[1]?.status.state === 'ready' ? workers[1] : null),
  /** A run can be stopped, and the next one needs the worker that waits. Nothing long should begin there now. */
  isRunning: () => pending !== null,
  isThere: (worker: PythonWorker) => workers.includes(worker),
  end: (worker: PythonWorker) => end(worker, { type: 'stopped', reason: 'broken', message: 'Python had to restart. Run the code again' }),
  /** Gives false when nobody asked for this answer. */
  onAnswer: (_worker: PythonWorker, _id: number, _answer: unknown): boolean => false,
  onChange: () => {},
}

export const pythonStatus = () => status

/** Calls the listener when the status changes. Returns the way to stop that. */
export function onPythonStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function setStatus(next: PythonStatus) {
  status = next
  for (const listener of [...listeners]) listener()
}

/** Adds the hidden page. It says when it listens, and when a worker cannot load. */
function openPage(): Promise<Window> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    const timer = setTimeout(() => {
      window.removeEventListener('message', listen)
      frame.remove()
      reject(new Error(`The Python page at ${origin()} does not answer`))
    }, PAGE_TIMEOUT_MS)
    const listen = (event: MessageEvent) => {
      if (event.origin !== (hasOrigin() ? origin() : 'null') || event.source !== frame.contentWindow) return
      if (event.data === 'sandbox-ready') {
        clearTimeout(timer)
        resolve(frame.contentWindow!)
      }
      const failed = workers.find(({ number }) => number === event.data?.failedWorker)
      if (failed?.status.state === 'loading') changeStatus(failed, { state: 'failed', message: 'Python could not start. Check the connection' })
    }
    window.addEventListener('message', listen)
    // It cannot open windows, show dialogs or navigate this page
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin')
    frame.title = 'Python'
    frame.hidden = true
    frame.src = origin() + pagePath()
    document.body.append(frame)
  })
}

async function tell(request: PageRequest, transfer: MessagePort[] = []) {
  page ??= openPage()
  // Without a name for the other side, the page around this one could put a page of its own there. It would get the code of a board that everybody can open
  ;(await page).postMessage(request, hasOrigin() ? origin() : '*', transfer)
}

/** Ends a worker for good. Nothing is left to end when the page is gone. */
function close({ number, port, watch }: PythonWorker) {
  clearTimeout(watch)
  port.close()
  if (page) tell({ type: 'end', worker: number }).catch(() => {})
}

function addWorker() {
  const { port1: port, port2 } = new MessageChannel()
  const worker: PythonWorker = { number: ++lastNumber, port, isUsed: false, tables: new Set(), isReading: false, isAsked: false, status: { state: 'loading', step: 0, of: 3, text: 'Loading Python' } }
  workers.push(worker)
  port.onmessage = ({ data }: MessageEvent) => receive(worker, data)
  tell({ type: 'start', worker: worker.number }, [port2]).catch((error: Error) => {
    page = null
    changeStatus(worker, { state: 'failed', message: error.message })
  })
}

function changeStatus(worker: PythonWorker, next: PythonStatus) {
  worker.status = next
  if (workers[0] !== worker) return spare.onChange()
  setStatus(next)
  // Not earlier, so that the first one has the whole connection
  if (next.state === 'ready' && workers.length === 1) addWorker()
  spare.onChange()
}

/** Ends a worker, whatever it is doing. The next one takes its place. */
function end(worker: PythonWorker, reason: Extract<RunResult, { type: 'stopped' }>) {
  if (!workers.includes(worker)) return
  // A spare that could not load is of no use. The connection can be back now, so a new one tries again
  // One that has to finish something first would let the next run wait, and the run has a time limit
  const useless = workers.filter(one => one === worker || one.status.state === 'failed' || one.isFetching || Date.now() - (one.helpingSince ?? Infinity) > LONG_HELP_MS)
  workers = workers.filter(one => !useless.includes(one))
  useless.forEach(close)
  if (workers.length === 0) addWorker()
  // Also adds a new spare worker when this one is ready
  changeStatus(workers[0], workers[0].status)
  if (pending?.worker === worker) finish(reason)
}

function finish(reply: Parameters<Pending['finish']>[0]) {
  const done = pending!
  pending = null
  clearTimeout(done.timer)
  done.finish(reply)
  if (workers.includes(done.worker)) keepAsking(done.worker)
  spare.onChange()
}

/** The code of a run can leave something behind that never ends. Without a run nobody else would notice, and it would use the processor for ever. */
function keepAsking(worker: PythonWorker) {
  clearTimeout(worker.watch)
  if (!worker.isAsked) {
    worker.isAsked = true
    worker.port.postMessage({ type: 'ping' } satisfies Request)
  }
  worker.watch = setTimeout(() => {
    // A run has a limit of its own
    if (pending?.worker === worker) return
    if (worker.isAsked && !worker.isReading) return end(worker, { type: 'stopped', reason: 'time', message: TOO_LONG })
    keepAsking(worker)
  }, PING_MS)
}

function receive(worker: PythonWorker, data: unknown) {
  if (!workers.includes(worker)) return
  const reply = readReply(data)
  const broken = (message: string) => end(worker, { type: 'stopped', reason: 'broken', message })
  if (!reply) return broken('The code sent something that is not a drawing')

  if (worker.status.state === 'loading') {
    if (reply.type === 'progress') changeStatus(worker, { state: 'loading', step: reply.step, of: reply.of, text: reply.text })
    else if (reply.type === 'ready') changeStatus(worker, { state: 'ready' })
    else if (reply.type === 'failed') changeStatus(worker, { state: 'failed', message: reply.message })
    return
  }
  if (reply.type === 'failed') return broken(`Python had to restart: ${reply.message}`)
  if (reply.type === 'pong') {
    if (!worker.isAsked) return broken('The code sent messages that nobody asked for')
    worker.isAsked = false
    return
  }
  if (reply.type === 'helped') return spare.onAnswer(worker, reply.id, reply.answer) ? undefined : broken('The code sent messages that nobody asked for')
  if (pending?.worker !== worker || !('id' in reply) || reply.id !== pending.id || ++pending.messages > MOST_MESSAGES) {
    return broken('The code sent messages that nobody asked for')
  }
  worker.isReading = false
  if ((reply.type === 'loading' || reply.type === 'running') && pending.isRunning) return broken('The code sent messages that nobody asked for')
  if (reply.type === 'loading') {
    pending.loadingSince ??= Date.now()
    if (Date.now() - pending.loadingSince > MOST_LOADING_MS) return end(worker, { type: 'stopped', reason: 'time', message: 'Loading the packages took too long. Check the connection and run the code again' })
    pending.onProgress(reply.text)
    return limitTime(LIMITS.loadSeconds, 'Loading the packages took too long. Check the connection and run the code again')
  }
  if (reply.type === 'running') {
    pending.isRunning = true
    pending.onProgress(null)
    return limitTime(LIMITS.runSeconds, TOO_LONG)
  }
  finish(reply)
}

function limitTime(seconds: number, message: string) {
  const { worker, timer } = pending!
  clearTimeout(timer)
  pending!.timer = setTimeout(() => end(worker, { type: 'stopped', reason: 'time', message }), seconds * 1000)
}

function ask(request: RunRequest | SampleRequest | LocateRequest, onProgress: Pending['onProgress'] = () => {}) {
  return new Promise<Reply | Extract<RunResult, { type: 'stopped' }>>(resolve => {
    const [worker] = workers
    if (pending || worker?.status.state !== 'ready') throw new Error('Python is not ready')
    worker.isUsed = true
    pending = { worker, id: request.id, messages: 0, loadingSince: null, isRunning: false, timer: setTimeout(() => {}, 0), onProgress, finish: resolve }
    // A task that an earlier run left behind can keep Python busy, so the limit is there from the start
    if (worker.isReading) limitTime(LIMITS.loadSeconds, 'Reading the data took too long. Use a smaller table')
    else limitTime(LIMITS.runSeconds, TOO_LONG)
    worker.port.postMessage(request satisfies Request)
  })
}

/** Starts to load Python. Also tries again after it failed. */
export function loadPython(): void {
  if (status.state === 'failed') workers.splice(0).forEach(close)
  if (workers.length > 0) return
  setStatus({ state: 'loading', step: 0, of: 3, text: 'Loading Python' })
  addWorker()
}

/** Runs the code of a frame. Only one request at a time, and only when Python is ready. */
export async function runPython(request: Omit<RunRequest, 'type'>, onProgress?: Pending['onProgress']): Promise<RunResult> {
  const reply = await ask({ ...request, type: 'run' }, onProgress)
  if (reply.type === 'stopped') return reply
  if (reply.type !== 'result') return { type: 'stopped', reason: 'broken', message: 'Python gave another answer' }
  const { timeline, ...result } = reply
  if (!timeline) return result
  const { createFilm } = await import('../core/board/film')
  const film = createFilm({ scene: result.scene, timeline })
  return { ...result, film, scene: film.at(timeline.length) }
}

/** Whether the Python that runs next has this table already. */
export const hasTable = (hash: string) => workers[0]?.tables.has(hash) === true

/** Gives Python a table before the run that needs it. A new worker does not have it any more. */
export function giveTable(table: Omit<DataRequest, 'type'>): void {
  const [worker] = workers
  if (worker?.status.state !== 'ready') return
  worker.isUsed = true
  worker.tables.add(table.hash)
  worker.isReading = true
  worker.port.postMessage({ ...table, type: 'data' } satisfies Request)
}

/** Samples the curves of a frame for another view. Null means that the code must run again. */
export async function samplePython(request: Omit<SampleRequest, 'type'>): Promise<Extract<Reply, { type: 'sampled' }> | null> {
  const reply = await ask({ ...request, type: 'sample' })
  return reply.type === 'sampled' ? reply : null
}

/** Finds the coordinates of an own mapping at a place. Null when the frame has to run first. */
export async function locateInPython(request: Omit<LocateRequest, 'type'>): Promise<number[][] | null> {
  const reply = await ask({ ...request, type: 'locate' })
  return reply.type === 'located' ? reply.answers : null
}

/** Ends the run in progress. */
export function stopPython(): void {
  if (pending) end(pending.worker, { type: 'stopped', reason: 'user', message: 'Stopped' })
}

/** The next board gets another worker, so that nothing of this one is left. */
export function renewPython(): void {
  if (workers[0]?.isUsed) end(workers[0], { type: 'stopped', reason: 'user', message: 'Another board was opened' })
  // One that only read it can stay, and must not know it when the code of the next board runs there
  for (const worker of workers) {
    if (!worker.hasRead) continue
    worker.hasRead = false
    worker.port.postMessage({ type: 'forget', frame: null } satisfies Request)
  }
}

/** Frees what Python kept for a frame that was deleted. */
export function forgetFrame(frame: string): void {
  if (workers[0]?.isUsed && workers[0].status.state === 'ready') workers[0].port.postMessage({ type: 'forget', frame } satisfies Request)
}
