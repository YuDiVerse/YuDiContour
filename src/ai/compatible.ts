import { baseOf } from './address'
import { count, detailOf, fields, list, readInput, readStream, send, sendForJson, text, type Fields } from './http'
import { ownItems, ProviderProblem, type Access, type Adapter, type Model, type ProblemKind, type ToolCall, type Turn } from './provider'

/** OpenRouter, a model on this computer, and everybody else who speaks the older Chat Completions API of OpenAI. */

/** Less than for the others, because a small model has no room for more. */
const MOST_TOKENS = 16_000

const headersFor = ({ key }: Access): Record<string, string> => (key ? { authorization: `Bearer ${key}` } : {})

function kindOf({ code, type }: Fields): ProblemKind | null {
  switch (code ?? type) {
    case 'invalid_api_key': return 'wrong-key'
    case 'insufficient_quota': return 'no-credit'
    case 'context_length_exceeded': return 'too-long'
    case 'model_not_found': return 'no-model'
    default: return null
  }
}

/** An error in the middle of a stream has the status as its code. */
function problemIn(error: Fields, key: string): ProviderProblem {
  const code = Number(error.code)
  const kinds: Record<number, ProblemKind> = { 401: 'wrong-key', 402: 'no-credit', 403: 'refused', 429: 'rate-limit' }
  return new ProviderProblem(kindOf(error) ?? kinds[code] ?? 'busy', detailOf(error.message, key))
}

function messagesOf(turn: Turn, model: string): unknown[] {
  switch (turn.role) {
    case 'user': return [{ role: 'user', content: turn.text }]
    case 'results': return turn.results.map(({ id, text: content, isError }) => ({ role: 'tool', tool_call_id: id, content: isError ? `Error: ${content}` : content }))
    case 'assistant': {
      const own = ownItems(turn, 'compatible', model)
      return own ? [own] : [writeMessage(turn)]
    }
  }
}

const writeMessage = ({ text: content, calls }: { text: string; calls: readonly ToolCall[] }, reasoning: readonly unknown[] = []) => ({
  role: 'assistant', content: content || null,
  ...(calls.length > 0 && { tool_calls: calls.map(({ id, name, input }) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(input ?? {}) } })) }),
  // Some models behind OpenRouter need what they thought before a call
  ...(reasoning.length > 0 && { reasoning_details: reasoning }),
})

const isOpenRouter = (base: string) => new URL(base).hostname === 'openrouter.ai'

function modelOf(one: Fields): Model {
  const id = text(one.id)
  const pricing = fields(one.pricing)
  const perMillion = (value: unknown) => (typeof value === 'string' && value !== '' && Number(value) >= 0 ? Number(value) * 1e6 : undefined)
  const [input, output, cached, kept] = [pricing.prompt, pricing.completion, pricing.input_cache_read, pricing.input_cache_write].map(perMillion)
  return { id, label: text(one.name) || id, ...(input !== undefined && output !== undefined && { price: { input, output, ...(cached !== undefined && { cached }), ...(kept !== undefined && { kept }) } }) }
}

export const adapter: Adapter = {
  async ask({ access, model, instructions, tools, turns, signal, onText }) {
    const response = await send(`${baseOf(access)}/chat/completions`, {
      key: access.key, signal, headers: headersFor(access), kindOf,
      body: {
        model, stream: true, stream_options: { include_usage: true }, max_tokens: MOST_TOKENS,
        messages: [{ role: 'system', content: instructions }, ...turns.flatMap(turn => messagesOf(turn, model))],
        tools: tools.map(({ name, description, input }) => ({ type: 'function', function: { name, description, parameters: input } })),
      },
    })
    const found = new Map<number, { id: string; name: string; json: string }>()
    const reasoning: unknown[] = []
    let [written, reason, usage, isRefused]: [string, string, Fields, boolean] = ['', '', {}, false]
    // The tokens come after the last piece, so the end of the stream is the end of the answer
    await readStream(response, signal, event => {
      if (event.error) throw problemIn(fields(event.error), access.key)
      if (event.usage) usage = fields(event.usage)
      const choice = fields(list(event.choices)[0])
      const delta = fields(choice.delta)
      if (choice.finish_reason) reason = text(choice.finish_reason)
      if (text(delta.refusal)) isRefused = true
      if (text(delta.content)) {
        written += text(delta.content)
        onText(text(delta.content))
      }
      reasoning.push(...list(delta.reasoning_details))
      for (const [at, one] of list(delta.tool_calls).map(fields).entries()) {
        const index = typeof one.index === 'number' ? one.index : at
        const call = found.get(index) ?? { id: '', name: '', json: '' }
        found.set(index, call)
        const called = fields(one.function)
        call.id ||= text(one.id)
        call.name ||= text(called.name)
        call.json += text(called.arguments)
      }
      return false
    })
    if (reason === '') throw new ProviderProblem('interrupted')
    const calls = [...found.values()].map(({ id, name, json }, index) => ({ id: id || `call_${turns.length}_${index}`, name, input: readInput(json) }))
    const end = isRefused || reason === 'content_filter' ? 'refused' : reason === 'length' ? 'cut-off' : calls.length > 0 ? 'tools' : 'done'
    return {
      text: written, calls, end, items: writeMessage({ text: written, calls }, reasoning),
      usage: { input: count(usage.prompt_tokens), cached: count(fields(usage.prompt_tokens_details).cached_tokens), kept: count(fields(usage.prompt_tokens_details).cache_write_tokens), output: count(usage.completion_tokens) },
    }
  },

  async models(access, signal) {
    const base = baseOf(access)
    const order = { key: access.key, signal, headers: headersFor(access), kindOf }
    // Its list is public, so it would not notice a wrong key
    if (isOpenRouter(base)) await sendForJson(`${base}/key`, order)
    const { data } = await sendForJson(`${base}/models`, order)
    return list(data).map(fields)
      .filter(one => text(one.id) !== '' && (!Array.isArray(one.supported_parameters) || one.supported_parameters.includes('tools')))
      .map(modelOf).sort((a, b) => a.label.localeCompare(b.label))
  },
}
