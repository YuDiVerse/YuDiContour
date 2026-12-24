import { afterEach, describe, expect, it, vi } from 'vitest'
import { adapterFor, ProviderProblem, type Access, type ProviderName, type Question, type Turn } from '../../src/ai/provider'
import { costOf, priceOf } from '../../src/ai/prices'
import { TOOLS } from '../../src/core/tools/definitions'
import { claudeEnds, INPUT, modelsOf, RECORDED, type Recorded } from './recorded'

const KEY = 'sk-test-4711-0815-secret-value'
const NAMES: ProviderName[] = ['claude', 'openai', 'gemini', 'compatible']
const MODELS: Record<ProviderName, string> = { claude: 'claude-opus-5-6', openai: 'gpt-6.2-sol', gemini: 'gemini-helium', compatible: 'maker/model' }
const accessTo = (provider: ProviderName): Access => ({ provider, key: KEY, ...(provider === 'compatible' && { address: 'https://ai.example.org/v1' }) })

/** Sends the bytes in pieces that end anywhere, also inside a letter. */
function answer({ status = 200, headers = {}, body }: Recorded): Response {
  const bytes = new TextEncoder().encode(body.replace('<KEY>', KEY))
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += 37) controller.enqueue(bytes.slice(at, at + 37))
      controller.close()
    },
  })
  return new Response(stream, { status, headers: { 'content-type': status === 200 ? 'text/event-stream' : 'application/json', ...headers } })
}

type Sent = { url: string; init: RequestInit; headers: Headers; body: Record<string, unknown> }
function serve(...answers: (Recorded | (() => Response | Promise<Response>))[]): Sent[] {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    sent.push({ url: String(url), init, headers: new Headers(init.headers), body: typeof init.body === 'string' ? JSON.parse(init.body) : {} })
    const next = answers[Math.min(sent.length, answers.length) - 1]
    return typeof next === 'function' ? next() : answer(next)
  }))
  return sent
}

afterEach(() => { vi.unstubAllGlobals() })

const user: Turn = { role: 'user', text: 'Show me why this matrix has no inverse' }
async function ask(provider: ProviderName, parts: Partial<Question> = {}) {
  const pieces: string[] = []
  const adapter = await adapterFor(provider)
  const result = await adapter.ask({
    access: accessTo(provider), model: MODELS[provider], instructions: 'You draw maths.', tools: TOOLS, turns: [user],
    signal: new AbortController().signal, onText: text => pieces.push(text), ...parts,
  })
  return { ...result, pieces }
}

const problemOf = async (work: Promise<unknown>): Promise<ProviderProblem> => {
  const error = await work.then(() => null, (one: unknown) => one)
  expect(error).toBeInstanceOf(ProviderProblem)
  return error as ProviderProblem
}

describe.each(NAMES)('the adapter for %s', provider => {
  const recorded = RECORDED[provider]

  it('gives the text piece by piece, and the tokens', async () => {
    const sent = serve(recorded.text)
    const result = await ask(provider)
    expect(result.pieces.join('')).toBe('A matrix without an inverse')
    expect(result.pieces.length).toBeGreaterThan(1)
    expect(result).toMatchObject({ text: 'A matrix without an inverse', calls: [], end: 'done', usage: { input: 1225, cached: 1000, output: 15 } })
    expect(sent).toHaveLength(1)
    expect(sent[0].body).toMatchObject({ model: MODELS[provider], stream: true })
    expect(JSON.stringify(sent[0].body)).toContain('Show me why this matrix has no inverse')
    expect(JSON.stringify(sent[0].body)).toContain('add_frame')
  })

  it('sends the key in a header only, and follows no redirect', async () => {
    const [{ url, init, headers, body }] = await (async () => { const sent = serve(recorded.text); await ask(provider); return sent })()
    expect(url.startsWith({ claude: 'https://api.anthropic.com/', openai: 'https://api.openai.com/', gemini: 'https://generativelanguage.googleapis.com/', compatible: 'https://ai.example.org/v1/' }[provider])).toBe(true)
    expect([...headers.values()].filter(value => value.includes(KEY))).toHaveLength(1)
    expect(url + JSON.stringify(body)).not.toContain(KEY)
    expect(init).toMatchObject({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
  })

  it('reads a tool call, and sends the result with the answer as it was', async () => {
    const sent = serve(recorded.tool, recorded.text)
    const first = await ask(provider)
    expect(first).toMatchObject({ text: 'I change it.', end: 'tools', calls: [{ id: 'call_1', name: 'set_code', input: INPUT }] })
    const turns: Turn[] = [
      user, { role: 'assistant', text: first.text, calls: first.calls, raw: { provider, model: MODELS[provider], items: first.items } },
      { role: 'results', results: [{ id: 'call_1', name: 'set_code', text: 'It drew 1 curve', isError: true }] },
    ]
    await ask(provider, { turns })
    const again = JSON.stringify(sent[1].body)
    expect(again).toContain('It drew 1 curve')
    // What the model signed, and the input of its call
    expect(again).toContain('signed')
    expect(again).toContain('x < 2 é')
    // Another model cannot read that
    await ask(provider, { turns, model: 'another' })
    expect(JSON.stringify(sent[2].body)).not.toContain('signed')
    expect(JSON.stringify(sent[2].body)).toContain('x < 2 é')
  })

  it('says when the input of a tool was cut off', async () => {
    serve(recorded.cutOff)
    const { end, calls } = await ask(provider)
    expect(end).toBe('cut-off')
    expect(calls.every(({ input }) => input === undefined)).toBe(true)
  })

  it('knows a wrong key, and never repeats it', async () => {
    serve(recorded.wrongKey)
    const problem = await problemOf(ask(provider))
    expect(problem.kind).toBe('wrong-key')
    expect(`${problem.message} ${problem.detail} ${problem.stack} ${JSON.stringify(problem)}`).not.toContain(KEY)
    expect((await problemOf((await adapterFor(provider)).models(accessTo(provider), new AbortController().signal))).kind).toBe('wrong-key')
  })

  it('knows a rate limit and how long it lasts, and does not try again by itself', async () => {
    const sent = serve(recorded.rateLimit)
    expect(await problemOf(ask(provider))).toMatchObject({ kind: 'rate-limit', seconds: 20 })
    expect(sent).toHaveLength(1)
  })

  it('knows a refusal', async () => {
    serve(recorded.refusal)
    const result = await ask(provider).then(({ end }) => end, (error: ProviderProblem) => error.kind)
    expect(result).toBe('refused')
  })

  it('knows a lost connection: before the answer, and in the middle of it', async () => {
    serve(() => Promise.reject(new TypeError('Failed to fetch')))
    expect((await problemOf(ask(provider))).kind).toBe('unreachable')
    serve(recorded.lost)
    expect((await problemOf(ask(provider))).kind).toBe('interrupted')
  })

  it('stops while it waits, and in the middle of an answer', async () => {
    const waiting = new AbortController()
    vi.stubGlobal('fetch', (_: unknown, { signal }: RequestInit) => new Promise((_, reject) => { signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))) }))
    const first = problemOf(ask(provider, { signal: waiting.signal }))
    setTimeout(() => waiting.abort(), 5)
    expect((await first).kind).toBe('stopped')

    const reading = new AbortController()
    vi.stubGlobal('fetch', async (_: unknown, { signal }: RequestInit) => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(recorded.lost.body))
        signal!.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')))
      },
    }), { headers: { 'content-type': 'text/event-stream' } }))
    expect((await problemOf(ask(provider, { signal: reading.signal, onText: () => reading.abort() }))).kind).toBe('stopped')
  })

  it.each([[402, 'no-credit'], [403, 'not-allowed'], [404, 'no-model'], [413, 'too-long'], [500, 'busy'], [503, 'busy'], [400, 'other']])('reads the status %d without a message', async (status, kind) => {
    serve({ status, body: '<html>', headers: { 'content-type': 'text/html' } })
    expect((await problemOf(ask(provider))).kind).toBe(kind)
  })

  it('lists the models that can use tools', async () => {
    const sent = serve(modelsOf(provider))
    const models = await (await adapterFor(provider)).models(accessTo(provider), new AbortController().signal)
    expect(models.map(({ id }) => id)).toEqual({ claude: ['claude-opus-5-6'], openai: ['gpt-6.2-sol', 'gpt-6-luna'], gemini: ['gemini-helium'], compatible: ['maker/model'] }[provider])
    expect(models[0].price?.input).toBeGreaterThan(0)
    expect(sent[0].url).not.toContain(KEY)
  })
})

describe('what only one of them does', () => {
  it('asks OpenAI and Google to store nothing', async () => {
    const sent = serve(RECORDED.openai.text, RECORDED.gemini.text)
    await ask('openai')
    await ask('gemini')
    expect(sent.map(({ body }) => body.store)).toEqual([false, false])
  })

  it('keeps the answer of Claude when the input of one tool is no JSON', async () => {
    const sent = serve(claudeEnds('tool_use', 'I change it.', '{"frame": "a" "code"}'), RECORDED.claude.text)
    const first = await ask('claude')
    expect(first).toMatchObject({ text: 'I change it.', end: 'tools', calls: [{ id: 'call_1', name: 'set_code', input: undefined }], usage: { input: 1225, output: 15 } })
    await ask('claude', { turns: [
      user, { role: 'assistant', text: first.text, calls: first.calls, raw: { provider: 'claude', model: MODELS.claude, items: first.items } },
      { role: 'results', results: [{ id: 'call_1', name: 'set_code', text: 'No JSON', isError: true }] },
    ] })
    expect(sent[1].body).toMatchObject({ messages: [{}, { content: [{ type: 'text' }, { type: 'tool_use', id: 'call_1', input: {} }] }, {}] })
  })

  it('says it when a conversation is too long for Claude', async () => {
    serve(claudeEnds('model_context_window_exceeded', 'A mat'))
    expect((await problemOf(ask('claude'))).kind).toBe('too-long')
  })

  it('tests a key at OpenRouter with an address that needs one', async () => {
    const sent = serve({ body: '{"data":{}}' }, modelsOf('compatible'))
    await (await adapterFor('compatible')).models({ provider: 'compatible', key: KEY, address: 'https://openrouter.ai/api/v1/' }, new AbortController().signal)
    expect(sent.map(({ url }) => url)).toEqual(['https://openrouter.ai/api/v1/key', 'https://openrouter.ai/api/v1/models'])
  })

  it('needs no key for a model on this computer, and sends none', async () => {
    const sent = serve(RECORDED.compatible.text)
    await ask('compatible', { access: { provider: 'compatible', key: '', address: 'http://localhost:11434/v1' } })
    expect(sent[0].headers.has('authorization')).toBe(false)
  })

  it('sends nothing to an address that is not allowed', async () => {
    const sent = serve(RECORDED.compatible.text)
    expect((await problemOf(ask('compatible', { access: { provider: 'compatible', key: KEY, address: 'http://ai.example.org/v1' } }))).kind).toBe('other')
    expect(sent).toEqual([])
  })
})

it('estimates the cost with the lower price of what the provider had already', () => {
  const price = priceOf('claude', 'claude-opus-5-6')!
  expect(costOf({ input: 1_300_000, cached: 1_000_000, kept: 200_000, output: 100_000 }, price)).toBeCloseTo(0.1 * 4 + 1 * 0.2 + 0.2 * 5 + 0.1 * 20)
  expect(priceOf('claude', 'constructor')).toBeUndefined()
})

it('knows that a long request has other prices for all of its tokens', () => {
  const haiku = priceOf('claude', 'claude-haiku-5-5')!
  const usage = { input: 100_000, cached: 40_000, kept: 10_000, output: 1000 }
  expect(costOf(usage, haiku)).toBeCloseTo((50_000 * 0.1 + 40_000 * 0.01 + 10_000 * 0.125 + 1000 * 0.5) / 1e6, 10)
  expect(costOf({ ...usage, input: 100_001 }, haiku)).toBeCloseTo((50_001 * 0.5 + 40_000 * 0.05 + 10_000 * 0.625 + 1000 * 2.5) / 1e6, 10)
  expect(priceOf('openai', 'gpt-6.2-sol')!.long).toEqual({ over: 272_000, input: 4, output: 15, cached: 0.2, kept: 5 })
  expect(priceOf('claude', 'claude-sonnet-5-6')!.long).toBeUndefined()
})
