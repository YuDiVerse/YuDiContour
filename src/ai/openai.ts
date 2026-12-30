import { count, detailOf, fields, kindOfStatus, list, readInput, readStream, send, sendForJson, text, type Fields } from './http'
import { MOST_OUTPUT, ownItems, PROVIDERS, ProviderProblem, type Access, type Adapter, type Answer, type ProblemKind, type Turn } from './provider'
import { priceOf } from './prices'

/** OpenAI, with its Responses API. Nothing is stored there for the next request, so each one has the whole conversation. */

const BASE = `${PROVIDERS.openai.address}/v1`
const headersFor = ({ key }: Access) => ({ authorization: `Bearer ${key}` })

const KINDS: Readonly<Record<string, ProblemKind>> = {
  invalid_api_key: 'wrong-key', insufficient_quota: 'no-credit', billing_hard_limit_reached: 'no-credit', rate_limit_exceeded: 'rate-limit',
  context_length_exceeded: 'too-long', model_not_found: 'no-model', server_error: 'busy',
  invalid_prompt: 'refused', bio_policy: 'refused', misalignment_policy_violation: 'refused',
}
const kindOf = ({ code }: Fields): ProblemKind | null => (Object.hasOwn(KINDS, text(code)) ? KINDS[text(code)] : null)

function itemsOf(turn: Turn, model: string): unknown[] {
  switch (turn.role) {
    case 'user': return [{ role: 'user', content: turn.text }]
    case 'results': return turn.results.map(({ id, text: output, isError }) => ({ type: 'function_call_output', call_id: id, output: isError ? `Error: ${output}` : output }))
    case 'assistant': return (ownItems(turn, 'openai', model) as unknown[] | null) ?? [
      ...(turn.text ? [{ role: 'assistant', content: turn.text }] : []),
      ...turn.calls.map(({ id, name, input }) => ({ type: 'function_call', call_id: id, name, arguments: JSON.stringify(input ?? {}) })),
    ]
  }
}

/** Models for text that can use tools. The list has no such mark, so the names decide. */
const isUseful = (id: string) => {
  const version = Number(/^gpt-(\d+)/.exec(id)?.[1] ?? 0)
  return version >= 5 && !/audio|realtime|image|transcribe|tts|search|chat|codex|-\d{4}-\d{2}-\d{2}$/.test(id)
}

export const adapter: Adapter = {
  async ask({ access, model, instructions, tools, turns, signal, onText }) {
    const response = await send(`${BASE}/responses`, {
      key: access.key, signal, headers: headersFor(access), kindOf,
      body: {
        model, instructions, stream: true, store: false, max_output_tokens: MOST_OUTPUT,
        input: turns.flatMap(turn => itemsOf(turn, model)),
        tools: tools.map(({ name, description, input }) => ({ type: 'function', name, description, parameters: input, strict: false })),
      },
    })
    const items: Fields[] = []
    let [end, usage, isRefused]: [Answer['end'], Fields, boolean] = ['done', {}, false]
    let written = ''
    const isWhole = await readStream(response, signal, event => {
      const answer = fields(event.response)
      switch (event.type) {
        case 'response.output_text.delta':
          written += text(event.delta)
          onText(text(event.delta))
          return false
        case 'response.refusal.delta':
          isRefused = true
          return false
        case 'response.output_item.done':
          items[count(event.output_index)] = fields(event.item)
          return false
        case 'response.incomplete':
          end = fields(answer.incomplete_details).reason === 'content_filter' ? 'refused' : 'cut-off'
          usage = fields(answer.usage)
          return true
        case 'response.completed':
          usage = fields(answer.usage)
          return true
        case 'response.failed': case 'error': {
          const error = event.type === 'error' ? { ...event, ...fields(event.error) } : fields(answer.error)
          throw new ProviderProblem(kindOf(error) ?? 'busy', detailOf(error.message, access.key))
        }
        default: return false
      }
    })
    if (!isWhole) throw new ProviderProblem('interrupted')
    // An item that was never finished leaves a hole
    const all = items.filter(Boolean)
    const calls = all.filter(({ type }) => type === 'function_call').map(item => ({ id: text(item.call_id), name: text(item.name), input: readInput(text(item.arguments)) }))
    if (isRefused) end = 'refused'
    return {
      text: written, calls, items: all,
      end: end === 'done' && calls.length > 0 ? 'tools' : end,
      usage: { input: count(usage.input_tokens), cached: count(fields(usage.input_tokens_details).cached_tokens), kept: count(fields(usage.input_tokens_details).cache_write_tokens), output: count(usage.output_tokens) },
    }
  },

  async models(access, signal) {
    const { data } = await sendForJson(`${BASE}/models`, { key: access.key, signal, headers: headersFor(access), kindOf: (error, status) => kindOf(error) ?? kindOfStatus(status) })
    return list(data).map(fields).filter(({ id }) => isUseful(text(id))).sort((a, b) => count(b.created) - count(a.created))
      .map(({ id }) => ({ id: text(id), label: text(id), price: priceOf('openai', text(id)) }))
  },
}
