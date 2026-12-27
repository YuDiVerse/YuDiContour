import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIMITS } from '../../src/core/board/limits'
import type { PageRequest, RunRequest } from '../../src/runtime/protocol'

/** The app side, with a page and workers that the test plays. The real ones are in the browser tests. */

const SANDBOX = 'http://localhost:3001'

/** What the page got, and the other ends of the ports. */
let started: { number: number; port: MessagePort; got: unknown[] }[]
let ended: number[]
let app: typeof import('../../src/runtime/python')

const answer = (index: number, reply: object) => started[index].port.postMessage(reply)
const status = () => app.pythonStatus().state
const pause = (ms = 15) => new Promise(resolve => setTimeout(resolve, ms))

let say: (data: unknown, origin?: string) => void
function openPage(origin = SANDBOX) {
  const page = {
    postMessage({ type, worker }: PageRequest, target: string, [port]: MessagePort[] = []) {
      expect(target).toBe(self.origin === 'null' ? '*' : SANDBOX)
      if (type === 'end') return void ended.push(worker)
      const one = { number: worker, port, got: [] as unknown[] }
      port.onmessage = ({ data }) => one.got.push(data)
      started.push(one)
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
