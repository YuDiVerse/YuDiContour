import type { PyodideAPI } from 'pyodide'
import { buffersOf } from '../src/core/board/scene'
import { readRequest, type HelpQuestion, type Reply, type Request, type RunRequest } from '../src/runtime/protocol'
import { allowedGlobals, closeDoors } from './doors'
import type { Help } from './help'
import { createSession, type Session } from './session'

/** The worker: loads Python and answers the messages of the app, one after the other. */

declare const __PYTHON_PATH__: string
/** The address of the list of packages, from there. */
declare const __PYTHON_LIST__: string

const sources = import.meta.glob<string>('./python/yudimath/*.py', { query: '?raw', import: 'default', eager: true })
const files = Object.fromEntries(Object.entries(sources).map(([path, source]) => [path.split('/').pop()!, source]))
const tables = import.meta.glob<string>('./datasets/*.csv', { query: '?raw', import: 'default', eager: true })
const datasets = Object.fromEntries(Object.entries(tables).map(([path, text]) => [path.split('/').pop()!.replace('.csv', ''), text]))

/** Draws one of each kind, so that the first run of the user does not wait for the compilers. */
const WARM_UP: Pick<RunRequest, 'code' | 'view' | 'axes'>[] = [{
  axes: { origin: [0, 0], basis: [[1, 0], [0, 1]] },
  code: "draw([1, 1])\nplot('sin(x)', -1, 1)\nplot_parametric('t', 't', 0, 1)\nplot_implicit('x - y', -1, 1, -1, 1)",
  view: { mode: '2d', seen: { toScreen: { origin: [0, 0], basis: [[50, 0], [0, -50]] }, visible: { min: [-100, -100], max: [100, 100] } } },
}, {
  axes: { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] },
  code: "plot_surface('x*y', -1, 1, -1, 1, resolution=20)\nplot_implicit_3d('x + y + z', -1, 1, -1, 1, -1, 1, resolution=10)",
  view: {
    mode: '3d',
    seen: { toScreen: { origin: [0, 0, 0], basis: [[50, 0, 0], [0, 50, 0], [0, 0, 50]] }, visible: { min: [-100, -100, -100], max: [100, 100, 100] } },
  },
}]

let port: MessagePort
const send = (reply: Reply, transfer: ArrayBuffer[] = []) => port.postMessage(reply, transfer)

/** The lines with an import that have been looked at. Their packages are there. */
const checkedImports = new Set<string>()

interface Loaded {
  session: Session
  loadImports(id: number, code: string): Promise<string | null>
  /** Loads a part of the help of the editor. Says whether another one is left, and null when it cannot load. */
  prepareHelp(): Promise<boolean | null>
  /** What there is to say about a large package. Null when it cannot load. */
  addPackage(name: string): Promise<true | null>
  help(question: HelpQuestion): unknown
  /** Another board opens. */
  forgetText(): void
}

async function load(): Promise<Loaded> {
  // Not the address of the worker, which can be one without a place, see page.ts
  const base = new URL(__PYTHON_PATH__, import.meta.url).href
  const step = (number: number, text: string) => send({ type: 'progress', step: number, of: 3, text })

  step(0, 'Loading Python')
  const { loadPyodide } = await import(/* @vite-ignore */ `${base}pyodide.mjs`) as typeof import('pyodide')
  const python: PyodideAPI = await loadPyodide({
    indexURL: base, packageBaseUrl: base, lockFileURL: base + __PYTHON_LIST__, jsglobals: allowedGlobals(globalThis), stdout: () => {}, stderr: () => {},
  })
  step(1, 'Loading NumPy')
  await python.loadPackage('numpy', { messageCallback: () => {} })
  step(2, 'Preparing the drawing functions')
  const whileFetching = closeDoors(globalThis)
  const session = createSession(python, files, datasets)
  for (const one of WARM_UP) session.run({ id: 0, frame: '', sliders: {}, draft: false, data: [], ...one })
  session.forget('')

  let help: Help | null = null
  return {
    session,
    async prepareHelp() {
      try {
        // Most visitors never open the editor, so it is in a file of its own
        help ??= (await import('./help')).createHelp(python, whileFetching)
        return await help.prepare()
      } catch (error) {
        console.error('The help of the editor could not load:', error)
        help = null
        return null
      }
    },
    async addPackage(name) {
      try {
        return await help?.addPackage(name) ?? null
      } catch (error) {
        console.error('The help for a package could not load:', error)
        return null
      }
    },
    help: question => help?.ask(question) ?? null,
    forgetText: () => help?.forget(),
    // Gives what went wrong, or null
    async loadImports(id, code) {
      // The run shows the syntax error
      if (!session.isReadable(code)) return null
      const imports = (code.match(/^.*\bimport\b.*$/gm) ?? []).join('\n')
      if (checkedImports.has(imports)) return null
      const problems: string[] = []
      await whileFetching(() => python.loadPackagesFromImports(code, {
        // Pyodide says "Loading scipy, openblas" and so on
        messageCallback: text => { if (/^Loading /.test(text)) send({ type: 'loading', id, text: text.slice(0, 200) }) },
        errorCallback: text => { problems.push(text) },
      }))
      if (problems.length > 0) return problems.join('\n').slice(0, 5000)
      session.importPackages(code)
      checkedImports.add(imports)
      return null
    },
  }
}

self.onmessage = ({ ports }: MessageEvent) => {
  if (port || !ports[0]) return
  port = ports[0]
  const loaded = load()
  loaded.then(() => send({ type: 'ready' }), (error: unknown) => {
    send({ type: 'failed', message: error instanceof Error ? error.message.slice(0, 500) : 'Python could not load' })
  })

  let queue: Promise<unknown> = loaded
  port.onmessage = ({ data }: MessageEvent) => {
    const request = readRequest(data)
    if (request) queue = queue.then(() => loaded).then(one => answer(request, one)).catch((error: unknown) => {
      // Python broke down, for example without memory. The app takes another worker
      send({ type: 'failed', message: error instanceof Error ? error.message.slice(0, 500) : 'Python stopped' })
    })
  }
}

async function answer(request: Request, { session, loadImports, prepareHelp, addPackage, help, forgetText }: Loaded) {
  if (request.type === 'ping') return send({ type: 'pong' })
  if (request.type === 'forget') return request.frame === null ? forgetText() : session.forget(request.frame)
  if (request.type === 'data') return session.keepData(request.hash, request.text, request.columns)
  if (request.type === 'sample') {
    const reply = session.sample(request)
    return send(reply, reply.type === 'sampled' ? buffersOf(reply.objects.map(({ object }) => object)) : [])
  }
  if (request.type === 'locate') return send(session.locate(request))
  if (request.type === 'help') {
    const { id, question } = request
    return send({ type: 'helped', id, answer: await (question.ask === 'prepare' ? prepareHelp() : question.ask === 'package' ? addPackage(question.name) : help(question)) })
  }
  const problem = await loadImports(request.id, request.code)
  if (problem) {
    const message = 'A package could not be loaded. Check the connection and run the code again'
    return send({ type: 'result', id: request.id, scene: [], warnings: [], output: '', error: { message, line: null, details: problem }, rounds: 0 })
  }
  send({ type: 'running', id: request.id })
  const result = session.run(request)
  send(result, buffersOf(result.scene))
}
