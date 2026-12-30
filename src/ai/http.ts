import { hideKeys } from '../core/board/secrets'
import { ProviderProblem, type ProblemKind } from './provider'

/** Requests to a provider, and answers that come piece by piece. */

/** No cookies, no address of our page, and no other server than the one that the key is for. */
export const PRIVATE = { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' } as const

/** Some providers repeat the key in their message, or parts of it. */
export const detailOf = (message: unknown, key: string): string | null =>
  (typeof message === 'string' && message.trim() ? hideKeys(message, [key]).slice(0, 300) : null)

export type Fields = Record<string, unknown>
export const fields = (value: unknown): Fields => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Fields : {})
export const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
export const text = (value: unknown): string => (typeof value === 'string' ? value : '')
export const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

/** What the status alone says. */
export function kindOfStatus(status: number): ProblemKind {
  if (status === 401) return 'wrong-key'
  if (status === 402) return 'no-credit'
  if (status === 403) return 'not-allowed'
  if (status === 404) return 'no-model'
  if (status === 413) return 'too-long'
  if (status === 429) return 'rate-limit'
  return status === 408 || status >= 500 ? 'busy' : 'other'
}

/** Only the seconds. The other way to write it, a date, is rare. */
export function secondsOf(headers: Headers | null | undefined): number | null {
  const seconds = Number(headers?.get('retry-after') ?? NaN)
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null
}

/** An error while sending or reading: the user stopped, or the connection did. */
export function asProblem(error: unknown, signal: AbortSignal, kind: ProblemKind): ProviderProblem {
  if (signal.aborted) return new ProviderProblem('stopped')
  return error instanceof ProviderProblem ? error : new ProviderProblem(kind)
}

interface Order {
  key: string
  signal: AbortSignal
  headers: Record<string, string>
  body?: unknown
  /** Reads the error of this provider. Null: the status says enough. */
  kindOf: (error: Fields, status: number) => ProblemKind | null
}

export async function send(url: string, { key, signal, headers, body, kindOf }: Order): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, {
      ...PRIVATE, signal, method: body === undefined ? 'GET' : 'POST',
      headers: { ...headers, ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
  } catch (error) {
    throw asProblem(error, signal, 'unreachable')
  }
  if (response.ok) return response
  const said = await response.text().catch(() => '')
  let data: unknown = null
  try { data = JSON.parse(said) } catch { /* A server in between answered, and the status says enough */ }
  // Google sends a list with one error when the answer would have been a stream
  const error = fields(fields(Array.isArray(data) ? data[0] : data).error)
  throw new ProviderProblem(kindOf(error, response.status) ?? kindOfStatus(response.status), detailOf(error.message, key), secondsOf(response.headers))
}

export async function sendForJson(url: string, order: Order): Promise<Fields> {
  const response = await send(url, order)
  try {
    return fields(await response.json())
  } catch (error) {
    throw asProblem(error, order.signal, 'interrupted')
  }
}

/** The data of each event of a stream, in the format of server-sent events. */
async function* dataOf(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let [rest, data]: [string, string[]] = ['', []]
  try {
    for (;;) {
      const { done, value } = await reader.read()
      rest += done ? decoder.decode() : decoder.decode(value, { stream: true })
      // A line can end with \r\n, and the \n can still be on its way
      const lines = rest.split(/\r\n|\n|\r(?!$)/)
      rest = lines.pop()!
      for (const line of lines) {
        if (line.startsWith('data:')) data.push(line.slice(line[5] === ' ' ? 6 : 5))
        else if (line === '' && data.length > 0) {
          yield data.join('\n')
          data = []
        }
      }
      if (done) break
    }
    const last = rest.trimEnd()
    if (last.startsWith('data:')) data.push(last.slice(5).trimStart())
    if (data.length > 0) yield data.join('\n')
  } finally {
    // Also when nobody wants the rest, so that the provider stops to write
    void reader.cancel().catch(() => {})
  }
}

/** Gives each event of the answer to `read`, until it says that this was the last one. False: the stream ended before that. */
export async function readStream(response: Response, signal: AbortSignal, read: (event: Fields) => boolean): Promise<boolean> {
  try {
    if (response.body) {
      for await (const data of dataOf(response.body)) {
        if (signal.aborted) throw new ProviderProblem('stopped')
        if (data === '[DONE]') continue
        if (read(fields(JSON.parse(data)))) return true
      }
    }
  } catch (error) {
    throw asProblem(error, signal, 'interrupted')
  }
  if (signal.aborted) throw new ProviderProblem('stopped')
  return false
}

/** The input of a tool. It is no JSON when it was cut off. */
export function readInput(json: string): unknown {
  try {
    // A tool without an input can have none at all
    return json.trim() === '' ? {} : JSON.parse(json)
  } catch {
    return undefined
  }
}
