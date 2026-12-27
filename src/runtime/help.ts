import type { Argument } from '../core/code/cursor'
import { placeOf } from '../core/code/cursor'
import type { HelpQuestion, HelpRequest, KnownName } from './protocol'
import { spare, type PythonWorker } from './python'

/**
 * Questions of the editor to Python: which names fit, what a call needs, what a name means, and mistakes. The worker that
 * waits answers them, one after the other. Whoever asks gets null when there is no answer in time, and has to work without it.
 */

export type Kind = 'function' | 'class' | 'module' | 'keyword' | 'value'
export interface Names { names: readonly (readonly [name: string, kind: Kind])[]; /** No name was left out. */ isAll: boolean }
export interface Description { title: string; /** Null when Python does not know them. */ arguments: readonly Argument[] | null; about: string }
/** `from` and `to` are characters of the line. */
export interface Mark { line: number; from: number; to: number; text: string }
export interface Mistakes { problem: Mark | null; unknown: readonly Mark[] }

/** A text on which Python works this long is too hard. The worker ends, because nothing else stops it. */
const MOST_MS = 5000
/** One step of loading and reading, also on a slow phone. */
const MOST_PREPARING_MS = 60_000
/** Each worker that ends has to be loaded again, so after two of them the editor goes without help for a while. */
const MOST_FAILURES = 2
const REST_MS = 5 * 60_000

type Ask = HelpQuestion['ask']
interface Asked { question: HelpQuestion; resolve(answer: unknown): void }

/** What somebody waits for comes first. */
const ORDER: readonly Ask[] = ['complete', 'item', 'call', 'about', 'check']

/** The large packages. What there is to say about each one is in a file, which loads when the code imports it. */
const IMPORT = /^[^\S\n]*(?:import|from)\b[^\n#]*/gm
const PACKAGE = /\b(?:scipy|sympy|pandas|sklearn)\b/g

let isWanted = false
/** The worker that has loaded the help. */
let prepared: PythonWorker | null = null
/** The worker that has downloaded it, which is the first step. */
let fetched: PythonWorker | null = null
let current: (Asked & { worker: PythonWorker; id: number; timer: ReturnType<typeof setTimeout> }) | null = null
/** The packages that the code has imported since the start, and those that each worker knows. */
const imported = new Set<string>()
const known = new WeakMap<PythonWorker, Set<string>>()
let packagesRestUntil = 0
/** One of each kind. A newer one takes its place, because the text has changed. */
const waiting = new Map<Ask, Asked>()
let lastId = 0
let failures = 0
let restsUntil = 0
const listeners = new Set<() => void>()

/** Python can answer now. */
export const isHelpReady = (): boolean => prepared !== null && prepared === spare.ready()

/** Calls the listener each time that a worker gets ready to answer. Returns the way to stop that. */
export function onHelpReady(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Loads the help when Python is ready. Somebody writes code now. */
export function wantHelp(): void {
  isWanted = true
  next()
}

function done(answer: unknown) {
  const { timer, worker, resolve } = current!
  clearTimeout(timer)
  worker.helpingSince = undefined
  worker.isFetching = false
  current = null
  resolve(answer)
}

function failed() {
  if (++failures >= MOST_FAILURES) {
    failures = 0
    restsUntil = Date.now() + REST_MS
  }
  done(null)
}

const isLoading = ({ question: { ask } }: Asked) => ask === 'prepare' || ask === 'package'

function send(worker: PythonWorker, asked: Asked) {
  const id = ++lastId
  const timer = setTimeout(() => {
    failed()
    spare.end(worker)
  }, isLoading(asked) ? MOST_PREPARING_MS : MOST_MS)
  current = { ...asked, worker, id, timer }
  if (!isLoading(asked)) {
    worker.helpingSince = Date.now()
    worker.hasRead = true
  }
  worker.port.postMessage({ type: 'help', id, question: asked.question } satisfies HelpRequest)
}

function prepare(worker: PythonWorker) {
  worker.isFetching = fetched !== worker
  send(worker, {
    question: { ask: 'prepare' },
    resolve(isMore) {
      fetched = typeof isMore === 'boolean' ? worker : null
      if (isMore === true) return
      if (isMore !== false) {
        // Without a connection. Not at once again
        restsUntil = Math.max(restsUntil, Date.now() + MOST_PREPARING_MS)
        return
      }
      prepared = worker
      if (isHelpReady()) for (const listener of [...listeners]) listener()
    },
  })
}

/** Everything that the code imports comes before the next question, because the answer needs it. */
function addPackage(worker: PythonWorker, name: string) {
  worker.isFetching = true
  send(worker, {
    question: { ask: 'package', name },
    resolve(isThere) {
      if (isThere === true) known.set(worker, (known.get(worker) ?? new Set()).add(name))
      else packagesRestUntil = Date.now() + MOST_PREPARING_MS
    },
  })
}

/** Asks the next question when there is somebody who can answer it. */
function next() {
  if (current) return
  const worker = spare.ready()
  if (worker && prepared !== worker && isWanted && !spare.isRunning() && Date.now() >= restsUntil) return prepare(worker)
  if (worker && prepared === worker && !spare.isRunning() && Date.now() >= packagesRestUntil) {
    const missing = [...imported].find(name => !known.get(worker)?.has(name))
    if (missing) return addPackage(worker, missing)
  }
  for (const ask of ORDER) {
    const asked = waiting.get(ask)
    if (!asked) continue
    waiting.delete(ask)
    if (worker && prepared === worker) return send(worker, asked)
    asked.resolve(null)
  }
}

spare.onAnswer = (worker, id, answer) => {
  if (current?.worker !== worker || current.id !== id) return false
  done(answer)
  next()
  return true
}
spare.onChange = () => {
  if (current && !spare.isThere(current.worker)) failed()
  next()
}

function ask(question: HelpQuestion): Promise<unknown> {
  if ('code' in question) for (const line of question.code.match(IMPORT) ?? []) for (const name of line.match(PACKAGE) ?? []) imported.add(name)
  if (!isHelpReady()) {
    next()
    return Promise.resolve(null)
  }
  return new Promise(resolve => {
    waiting.get(question.ask)?.resolve(null)
    waiting.set(question.ask, { question, resolve })
    next()
  })
}

// What comes from there is only data, as from every worker

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null
const isText = (value: unknown, most: number): value is string => typeof value === 'string' && value.length <= most
const isList = (value: unknown, most: number, isOne: (one: unknown) => boolean): value is unknown[] => Array.isArray(value) && value.length <= most && value.every(isOne)
const isPlace = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

const KINDS: readonly unknown[] = ['function', 'class', 'module', 'keyword', 'value'] satisfies Kind[]
const PLACES: readonly unknown[] = ['any', 'many', 'named', 'others'] satisfies Argument['place'][]

const readNames = (value: unknown): Names | null =>
  (isObject(value) && isList(value.names, 2000, one => Array.isArray(one) && isText(one[0], 100) && KINDS.includes(one[1]))
    ? { names: value.names as [string, Kind][], isAll: value.is_all === true } : null)

const isArgument = (value: unknown) => isObject(value) && isText(value.name, 100) && isText(value.label, 200) && isText(value.about, 500) && PLACES.includes(value.place)
const readDescription = (value: unknown): Description | null =>
  (isObject(value) && isText(value.title, 300) && isText(value.about, 500) && (value.arguments === null || isList(value.arguments, 50, isArgument))
    ? value as unknown as Description : null)

const isMark = (value: unknown) => isObject(value) && isPlace(value.line) && isPlace(value.from) && isPlace(value.to) && isText(value.text, 500)
const readMistakes = (value: unknown): Mistakes | null =>
  (isObject(value) && (value.problem === null || isMark(value.problem)) && isList(value.unknown, 100, isMark) ? value as unknown as Mistakes : null)

/** What a question needs. The names are those that the text does not define: of the frame, and of the last run. */
export interface Text { code: string; names: readonly KnownName[] }

/** The names that fit at the start of a word. `isPrivate`: the word begins with `_`. */
export const askNames = async ({ code, names }: Text, from: number, isPrivate: boolean): Promise<Names | null> =>
  readNames(await ask({ ask: 'complete', code, names, ...placeOf(code, from), is_private: isPrivate }))
/** Describes a name of the last list. */
export const askItem = async (name: string): Promise<Description | null> => readDescription(await ask({ ask: 'item', name }))
/** What the call needs whose bracket ends at the place. */
export const askCall = async ({ code, names }: Text, open: number): Promise<Description | null> => readDescription(await ask({ ask: 'call', code, names, ...placeOf(code, open) }))
/** What the name means that ends at the place. */
export const askAbout = async ({ code, names }: Text, end: number): Promise<Description | null> => readDescription(await ask({ ask: 'about', code, names, ...placeOf(code, end) }))
export const askMistakes = async ({ code, names }: Text): Promise<Mistakes | null> => readMistakes(await ask({ ask: 'check', code, names }))
