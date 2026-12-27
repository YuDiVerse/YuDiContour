import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIMITS } from '../../src/core/board/limits'
import type { PageRequest, RunRequest } from '../../src/runtime/protocol'

/** The app side, with a page and workers that the test plays. The real ones are in the browser tests. */

const SANDBOX = 'http://localhost:3001'

/** What the page got, and the other ends of the ports. */
let started: { number: number; port: MessagePort; got: unknown[] }[]
let ended: number[]
let app: typeof import('../../src/runtime/python')
let help: typeof import('../../src/runtime/help')

const answer = (index: number, reply: object) => started[index].port.postMessage(reply)
const status = () => app.pythonStatus().state
const pause = (ms = 15) => new Promise(resolve => setTimeout(resolve, ms))

let say: (data: unknown, origin?: string) => void
function openPage(origin = SANDBOX) {
  // A worker of an earlier test can end while the next one runs
  const mine = { started, ended }
  const page = {
    postMessage({ type, worker }: PageRequest, target: string, [port]: MessagePort[] = []) {
      expect(target).toBe(self.origin === 'null' ? '*' : SANDBOX)
      if (type === 'end') return void mine.ended.push(worker)
      const one = { number: worker, port, got: [] as unknown[] }
      port.onmessage = ({ data }) => one.got.push(data)
      mine.started.push(one)
    },
  }
  Object.defineProperty(document.querySelector('iframe')!, 'contentWindow', { value: page, configurable: true })
  say = (data, from = SANDBOX) => {
    const event = new MessageEvent('message', { origin: from, data })
    Object.defineProperty(event, 'source', { value: page })
    window.dispatchEvent(event)
  }
  say('sandbox-ready', origin)
}

/** Loads until the first worker is ready and the second one has started. */
async function ready() {
  app.loadPython()
  openPage()
  await vi.waitFor(() => expect(started).toHaveLength(1))
  answer(0, { type: 'ready' })
  await vi.waitFor(() => expect(started).toHaveLength(2))
}

const request = { id: 7, frame: 'a', code: 'x', sliders: {}, axes: { origin: [0, 0], basis: [[1, 0], [0, 1]] }, draft: false, view: {} as RunRequest['view'] }
const result = { type: 'result', id: 7, scene: [], warnings: [], output: '', error: null, rounds: 0 } as const

beforeEach(async () => {
  ;[started, ended] = [[], []]
  vi.stubEnv('VITE_SANDBOX_ORIGIN', SANDBOX)
  vi.resetModules()
  app = await import('../../src/runtime/python')
  help = await import('../../src/runtime/help')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  started.forEach(({ port }) => port.close())
})

describe('loading', () => {
  it('shows the steps, and starts a second worker when the first one is ready', async () => {
    app.loadPython()
    app.loadPython()
    expect(document.querySelectorAll('iframe')).toHaveLength(1)
    expect(document.querySelector('iframe')!.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin')
    openPage('https://evil.example')
    await pause()
    expect(started).toHaveLength(0)
    openPage()
    await vi.waitFor(() => expect(started).toHaveLength(1))
    answer(0, { type: 'progress', step: 1, of: 3, text: 'Loading NumPy' })
    await vi.waitFor(() => expect(app.pythonStatus()).toEqual({ state: 'loading', step: 1, of: 3, text: 'Loading NumPy' }))
    answer(0, { type: 'ready' })
    await vi.waitFor(() => expect(started).toHaveLength(2))
    expect(status()).toBe('ready')
  })

  it('works in a frame without an origin, where the sandbox has none either', async () => {
    vi.stubGlobal('origin', 'null')
    app.loadPython()
    openPage(SANDBOX)
    await pause()
    expect(started).toHaveLength(0)
    openPage('null')
    await vi.waitFor(() => expect(started).toHaveLength(1))
    answer(0, { type: 'ready' })
    await vi.waitFor(() => expect(status()).toBe('ready'))
  })

  it('takes no message without an origin when the page has one', async () => {
    app.loadPython()
    openPage('null')
    await pause()
    expect(started).toHaveLength(0)
  })

  it('says when the page does not answer, and tries again', async () => {
    vi.useFakeTimers()
    app.loadPython()
    await vi.advanceTimersByTimeAsync(21_000)
    expect(app.pythonStatus()).toEqual({ state: 'failed', message: expect.stringContaining(SANDBOX) as string })
    vi.useRealTimers()
    await ready()
    expect(status()).toBe('ready')
  })

  it('says when the worker cannot load, and tries again', async () => {
    app.loadPython()
    openPage()
    await vi.waitFor(() => expect(started).toHaveLength(1))
    say({ failedWorker: started[0].number }, 'https://evil.example')
    expect(status()).toBe('loading')
    say({ failedWorker: started[0].number })
    expect(app.pythonStatus()).toEqual({ state: 'failed', message: expect.stringContaining('could not start') as string })
    app.loadPython()
    await vi.waitFor(() => expect(started).toHaveLength(2))
    answer(1, { type: 'ready' })
    await vi.waitFor(() => expect(status()).toBe('ready'))
  })

  it('does not take a spare worker that could not load, but starts another one', async () => {
    await ready()
    say({ failedWorker: started[1].number })
    expect(status()).toBe('ready')
    const running = app.runPython(request)
    app.stopPython()
    await running
    await vi.waitFor(() => expect(started).toHaveLength(3))
    expect(ended.sort()).toEqual([started[0].number, started[1].number])
    expect(status()).toBe('loading')
    answer(2, { type: 'ready' })
    await vi.waitFor(() => expect(status()).toBe('ready'))
  })
})

describe('a run', () => {
  it('gives the result', async () => {
    await ready()
    const running = app.runPython(request)
    await vi.waitFor(() => expect(started[0].got).toEqual([{ ...request, type: 'run' }]))
    answer(0, { type: 'running', id: 7 })
    answer(0, result)
    expect(await running).toEqual(result)
    expect(ended).toEqual([])
  })

  it('stops, and the second worker takes over at once', async () => {
    await ready()
    answer(1, { type: 'ready' })
    await pause()
    const running = app.runPython(request)
    app.stopPython()
    expect(await running).toMatchObject({ type: 'stopped', reason: 'user' })
    await vi.waitFor(() => expect(ended).toEqual([started[0].number]))
    expect(status()).toBe('ready')
    const next = app.runPython(request)
    answer(1, result)
    expect(await next).toEqual(result)
    await vi.waitFor(() => expect(started).toHaveLength(3))
  })

  it('ends after the time limit, but packages get more time to load', async () => {
    await ready()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const progress = vi.fn()
    const running = app.runPython(request, progress)
    const nextMessage = () => new Promise(resolve => setImmediate(() => setImmediate(resolve)))
    const isShown = async (text: string | null) => {
      for (let tries = 0; tries < 100 && progress.mock.lastCall?.[0] !== text; tries++) await nextMessage()
      expect(progress).toHaveBeenLastCalledWith(text)
    }
    answer(0, { type: 'loading', id: 7, text: 'Loading scipy' })
    await isShown('Loading scipy')
    await vi.advanceTimersByTimeAsync(1000 * (LIMITS.runSeconds + 5))
    expect(ended).toEqual([])
    answer(0, { type: 'running', id: 7 })
    await isShown(null)
    await vi.advanceTimersByTimeAsync(1000 * LIMITS.runSeconds + 100)
    expect(await running).toMatchObject({ type: 'stopped', reason: 'time', message: expect.stringContaining('10 seconds') as string })
  })

  it('has more time when Python has to read a table before it', async () => {
    await ready()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    app.giveTable({ hash: '0'.repeat(64), columns: [{ name: 'a', kind: 'number' }], text: '"a"\n1\n' })
    const running = app.runPython(request)
    await vi.advanceTimersByTimeAsync(1000 * (LIMITS.runSeconds + 5))
    expect(ended).toEqual([])
    answer(0, result)
    expect(await running).toEqual(result)
    // The next run does not wait for it any more
    const next = app.runPython(request)
    await vi.advanceTimersByTimeAsync(1000 * LIMITS.runSeconds + 100)
    expect(await next).toMatchObject({ type: 'stopped', reason: 'time' })
  })

  it.each([
    ['something that is not a message', { type: 'open', url: 'https://example.com' }],
    ['the result of another run', { ...result, id: 8 }],
    ['a scene that is not one', { ...result, scene: [{ type: 'html' }] }],
  ])('ends a worker that sends %s', async (_, message) => {
    await ready()
    const running = app.runPython(request)
    answer(0, message)
    expect(await running).toMatchObject({ type: 'stopped', reason: 'broken' })
    await vi.waitFor(() => expect(ended).toEqual([started[0].number]))
  })

  it('ends a worker that sends messages when nobody asked', async () => {
    await ready()
    answer(0, result)
    await vi.waitFor(() => expect(ended).toEqual([started[0].number]))
  })

  it.each([['says twice that it runs', 'running'], ['loads something after that', 'loading']])('ends a worker that %s, because each gives it more time', async (_, type) => {
    await ready()
    const running = app.runPython(request)
    answer(0, { type: 'running', id: 7 })
    answer(0, { type, id: 7, text: 'x' })
    expect(await running).toMatchObject({ type: 'stopped', reason: 'broken' })
  })

  it('ends a worker that a run has left busy, and not one that answers', async () => {
    await ready()
    answer(1, { type: 'ready' })
    await pause()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const settle = async () => { for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve)) }
    const pings = () => started[0].got.filter(one => (one as { type: string }).type === 'ping').length
    const running = app.runPython(request)
    answer(0, result)
    await running
    for (let turn = 1; turn <= 5; turn++) {
      await settle()
      expect(pings()).toBe(turn)
      answer(0, { type: 'pong' })
      await settle()
      await vi.advanceTimersByTimeAsync(1000 * LIMITS.runSeconds + 100)
    }
    expect(ended).toEqual([])
    // Nothing more comes back
    await vi.advanceTimersByTimeAsync(1000 * LIMITS.runSeconds + 100)
    await settle()
    expect(ended).toEqual([started[0].number])
    expect(status()).toBe('ready')
  })

  it('does not ask a worker that did nothing, or in the middle of a run', async () => {
    await ready()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(started[0].got).toEqual([])
    const first = app.runPython(request)
    answer(0, result)
    await first
    answer(0, { type: 'pong' })
    const second = app.runPython(request)
    await vi.advanceTimersByTimeAsync(1000 * (LIMITS.runSeconds - 1))
    expect(ended).toEqual([])
    answer(0, result)
    expect(await second).toEqual(result)
  })

  it('takes another worker for another board, but only when the first one was used', async () => {
    await ready()
    app.renewPython()
    await pause()
    expect(ended).toEqual([])
    const running = app.runPython(request)
    answer(0, result)
    await running
    app.renewPython()
    await vi.waitFor(() => expect(ended).toEqual([started[0].number]))
  })
})

describe('questions of the editor', () => {
  interface Sent { type: string; id: number; question: { ask: string; code?: string; name?: string } }
  const questions = (index: number) => (started[index].got as Sent[]).filter(({ type }) => type === 'help')
  const helped = (index: number, answer: unknown, id = questions(index).at(-1)!.id) => started[index].port.postMessage({ type: 'helped', id, answer })
  const names = (code = 'np.') => help.askNames({ code, names: [] }, code.length, false)
  const list = { names: [['sin', 'function']], is_all: true }
  const found = { names: [['sin', 'function']], isAll: true }

  it('forgets the text when another board opens, before anything runs there', async () => {
    await helpReady()
    const kinds = (index: number) => (started[index].got as Sent[]).map(({ type }) => type)
    const running = app.runPython(request)
    answer(0, result)
    await running
    const asked = names('secret.')
    await pause()
    helped(1, list)
    await asked
    // Now this one runs the code of the next board
    app.renewPython()
    await pause()
    expect(kinds(1)).toEqual(['help', 'help', 'forget'])
    expect(started[1].got.at(-1)).toEqual({ type: 'forget', frame: null })
    // It knows nothing now, so it stays when another board opens
    app.renewPython()
    await pause()
    expect(kinds(1)).toHaveLength(3)
    expect(ended).toEqual([started[0].number])
  })

  /** The second worker has loaded the help. */
  async function helpReady() {
    await ready()
    answer(1, { type: 'ready' })
    await pause()
    help.wantHelp()
    await vi.waitFor(() => expect(questions(1)).toHaveLength(1))
    helped(1, false)
    await vi.waitFor(() => expect(help.isHelpReady()).toBe(true))
  }

  it('loads the help only when somebody writes, and after Python', async () => {
    await ready()
    answer(1, { type: 'ready' })
    await pause()
    expect(await names()).toBeNull()
    expect([...questions(0), ...questions(1)]).toEqual([])
    const listener = vi.fn()
    help.onHelpReady(listener)
    help.wantHelp()
    await vi.waitFor(() => expect(questions(1).map(one => one.question)).toEqual([{ ask: 'prepare' }]))
    // Nobody waits for that
    expect(await names()).toBeNull()
    expect(listener).not.toHaveBeenCalled()
    helped(1, false)
    await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce())
  })

  it('loads in short steps, and begins none during a run, because the next run can need this worker', async () => {
    await ready()
    answer(1, { type: 'ready' })
    await pause()
    help.wantHelp()
    await vi.waitFor(() => expect(questions(1)).toHaveLength(1))
    const running = app.runPython(request)
    helped(1, true)
    await pause()
    expect(questions(1)).toHaveLength(1)
    answer(0, result)
    await running
    await vi.waitFor(() => expect(questions(1)).toHaveLength(2))
    helped(1, true)
    await vi.waitFor(() => expect(questions(1)).toHaveLength(3))
    expect(help.isHelpReady()).toBe(false)
    helped(1, false)
    await vi.waitFor(() => expect(help.isHelpReady()).toBe(true))
  })

  it('loads what there is to say about a package when the code imports it, once, and never during a run', async () => {
    await helpReady()
    const running = app.runPython(request)
    const asking = names('import pandas as pd # sympy\npd.')
    await vi.waitFor(() => expect(questions(1)).toHaveLength(2))
    // A run goes on, so the answer comes without the package
    expect(questions(1)[1].question.ask).toBe('complete')
    helped(1, list)
    expect(await asking).toEqual(found)
    answer(0, result)
    await running
    const second = names('import pandas as pd # sympy\npd.')
    await vi.waitFor(() => expect(questions(1)).toHaveLength(3))
    expect(questions(1)[2].question).toEqual({ ask: 'package', name: 'pandas' })
    helped(1, true)
    await vi.waitFor(() => expect(questions(1)).toHaveLength(4))
    expect(questions(1)[3].question.ask).toBe('complete')
    helped(1, list)
    expect(await second).toEqual(found)
  })

  it('answers without a package that cannot load, and does not ask for it again at once', async () => {
    await helpReady()
    const asking = names('from scipy import stats\nstats.')
    await vi.waitFor(() => expect(questions(1).at(-1)!.question).toEqual({ ask: 'package', name: 'scipy' }))
    helped(1, null)
    await vi.waitFor(() => expect(questions(1).at(-1)!.question.ask).toBe('complete'))
    helped(1, list)
    expect(await asking).toEqual(found)
    const again = names('from scipy import stats\nstats.')
    await vi.waitFor(() => expect(questions(1)).toHaveLength(4))
    expect(questions(1)[3].question.ask).toBe('complete')
    helped(1, list)
    await again
  })

  it('gives a run a worker of its own while a package loads', async () => {
    await helpReady()
    const asking = names('import sympy\nsympy.')
    await vi.waitFor(() => expect(questions(1).at(-1)!.question.ask).toBe('package'))
    const running = app.runPython(request)
    app.stopPython()
    await running
    // The next run would wait for the download there
    await vi.waitFor(() => expect(ended).toEqual(expect.arrayContaining([started[0].number, started[1].number])))
    expect(await asking).toBeNull()
  })

  it('asks the worker that waits, also during a run, and never the one that runs', async () => {
    await helpReady()
    const running = app.runPython(request)
    const asking = names()
    await vi.waitFor(() => expect(questions(1)).toHaveLength(2))
    expect(questions(1)[1].question).toEqual({ ask: 'complete', code: 'np.', line: 1, column: 3, names: [], is_private: false })
    answer(0, result)
    expect(await running).toEqual(result)
    helped(1, list)
    expect(await asking).toEqual(found)
    expect(questions(0)).toEqual([])
  })

  it('has one question at a time. A newer one takes the place of one that waits, and a list comes before a check', async () => {
    await helpReady()
    const first = names('a.')
    const checking = help.askMistakes({ code: 'b', names: [] })
    const second = names('ab.')
    const third = names('abc.')
    expect(await second).toBeNull()
    await pause()
    expect(questions(1)).toHaveLength(2)
    helped(1, list)
    expect(await first).toEqual(found)
    await vi.waitFor(() => expect(questions(1).at(-1)!.question.code).toBe('abc.'))
    helped(1, list)
    expect(await third).toEqual(found)
    await vi.waitFor(() => expect(questions(1).at(-1)!.question.ask).toBe('check'))
    helped(1, { problem: null, unknown: [] })
    expect(await checking).toEqual({ problem: null, unknown: [] })
  })

  it.each([
    ['a list that is none', { names: 'sin', is_all: true }], ['a name with a kind that is not there', { names: [['sin', 'html']] }],
    ['a name without an end', { names: [['x'.repeat(101), 'value']] }], ['names without an end', { names: Array(2001).fill(['x', 'value']) }], ['nothing', null],
  ])('takes no answer with %s', async (_, wrong) => {
    await helpReady()
    const asking = names()
    await vi.waitFor(() => expect(questions(1)).toHaveLength(2))
    helped(1, wrong)
    expect(await asking).toBeNull()
  })

  it('takes no description that is too long or has something else in it', async () => {
    await helpReady()
    const good = { title: 'f', arguments: [{ name: 'a', label: 'a=1', place: 'any', about: '' }], about: 'x' }
    let count = 1
    for (const [wrong, isGood] of [[good, true], [{ ...good, about: 'x'.repeat(501) }, false], [{ ...good, arguments: [{ name: 'a' }] }, false], [{ ...good, title: { toString: 'x' } }, false], [{ ...good, arguments: Array(51).fill(good.arguments[0]) }, false]] as const) {
      const asking = help.askCall({ code: 'f(', names: [] }, 2)
      count++
      await vi.waitFor(() => expect(questions(1)).toHaveLength(count))
      helped(1, wrong)
      expect(await asking).toEqual(isGood ? good : null)
    }
  })

  it('ends a worker that answers what nobody asked, also the one with the code of a stranger', async () => {
    await helpReady()
    const running = app.runPython(request)
    const asking = names()
    await vi.waitFor(() => expect(questions(1)).toHaveLength(2))
    helped(0, { names: [['forged', 'value']], is_all: true }, questions(1).at(-1)!.id)
    expect(await running).toMatchObject({ type: 'stopped', reason: 'broken' })
    helped(1, list)
    expect(await asking).toEqual(found)
  })

  it('ends a worker that thinks too long, and gives up after two of them', async () => {
    await helpReady()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const settle = async () => { for (let turn = 0; turn < 20; turn++) await new Promise(resolve => setImmediate(resolve)) }
    for (const index of [1, 2]) {
      const asking = names()
      await settle()
      await vi.advanceTimersByTimeAsync(5100)
      expect(await asking).toBeNull()
      await settle()
      expect(ended).toContain(started[index].number)
      expect(started).toHaveLength(index + 2)
      // The first one still runs code
      expect(status()).toBe('ready')
      answer(index + 1, { type: 'ready' })
      await settle()
      if (index === 1) {
        helped(2, false)
        await settle()
        expect(help.isHelpReady()).toBe(true)
      }
    }
    expect(await names()).toBeNull()
    expect(questions(3)).toEqual([])
    // Later it tries again
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(await names()).toBeNull()
    await settle()
    expect(questions(3)).toHaveLength(1)
  })

  it('lets no run wait for the download of the help', async () => {
    for (const isLoaded of [false, true]) {
      vi.resetModules()
      ;[started, ended] = [[], []]
      document.body.replaceChildren()
      app = await import('../../src/runtime/python')
      help = await import('../../src/runtime/help')
      await ready()
      answer(1, { type: 'ready' })
      await pause()
      help.wantHelp()
      await vi.waitFor(() => expect(questions(1)).toHaveLength(1))
      if (isLoaded) {
        helped(1, true)
        await vi.waitFor(() => expect(questions(1)).toHaveLength(2))
      }
      const running = app.runPython(request)
      app.stopPython()
      await running
      await pause()
      expect(ended).toHaveLength(isLoaded ? 1 : 2)
      expect(status()).toBe(isLoaded ? 'ready' : 'loading')
    }
  })

  it('takes a worker for the runs that still works on a short question, and not one that is stuck in a long one', async () => {
    for (const isStuck of [false, true]) {
      vi.resetModules()
      ;[started, ended] = [[], []]
      document.body.replaceChildren()
      app = await import('../../src/runtime/python')
      help = await import('../../src/runtime/help')
      await helpReady()
      const asking = names()
      if (isStuck) vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3000)
      const running = app.runPython(request)
      app.stopPython()
      await running
      await pause()
      expect(status()).toBe(isStuck ? 'loading' : 'ready')
      expect(ended).toHaveLength(isStuck ? 2 : 1)
      if (isStuck) expect(await asking).toBeNull()
      vi.restoreAllMocks()
    }
  })
})
