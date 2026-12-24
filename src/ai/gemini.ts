import { count, detailOf, fields, list, readInput, readStream, send, sendForJson, text, type Fields } from './http'
import { MOST_OUTPUT, ownItems, PROVIDERS, ProviderProblem, type Access, type Adapter, type Answer, type ProblemKind, type Turn } from './provider'
import { priceOf } from './prices'

/** Gemini, with its Interactions API. `store: false`: Google would keep every request for weeks otherwise. */

const BASE = `${PROVIDERS.gemini.address}/v1beta`
const headersFor = ({ key }: Access) => ({ 'x-goog-api-key': key })

const KINDS: Readonly<Record<string, ProblemKind>> = {
  authentication: 'wrong-key', payment_required: 'no-credit', permission_denied: 'not-allowed', model_not_found: 'no-model', not_found: 'no-model',
  rate_limit_exceeded: 'rate-limit', quota_exceeded: 'rate-limit', too_many_requests: 'rate-limit',
  api_error: 'busy', service_unavailable: 'busy', deadline_exceeded: 'busy',
  // The answer was no call that somebody can read. The next try is another one
  malformed_function_call: 'interrupted', malformed_tool_call: 'interrupted', unexpected_tool_call: 'interrupted', too_many_tool_calls: 'interrupted',
}
const REFUSALS = new Set(['safety', 'recitation', 'language', 'prohibited_content', 'spii', 'blocklist', 'content_blocked'])

function kindOf({ code, details }: Fields): ProblemKind | null {
  // Other parts of the service say it this way, and with the status 400
  if (list(details).some(one => fields(one).reason === 'API_KEY_INVALID')) return 'wrong-key'
  if (REFUSALS.has(text(code))) return 'refused'
  return Object.hasOwn(KINDS, text(code)) ? KINDS[text(code)] : null
}

function stepsOf(turn: Turn, model: string): unknown[] {
  const say = (words: string) => [{ type: 'text', text: words }]
  switch (turn.role) {
    case 'user': return [{ type: 'user_input', content: say(turn.text) }]
    case 'results': return turn.results.map(({ id, name, text: result, isError }) => ({ type: 'function_result', call_id: id, name, result: say(result), ...(isError && { is_error: true }) }))
    case 'assistant': return (ownItems(turn, 'gemini', model) as unknown[] | null) ?? [
      ...(turn.text ? [{ type: 'model_output', content: say(turn.text) }] : []),
      ...turn.calls.map(({ id, name, input }) => ({ type: 'function_call', id, name, arguments: input ?? {} })),
    ]
  }
}

/** A step and what came for it so far. */
interface Growing { step: Fields; json: string }

function grow(growing: Growing, delta: Fields): void {
  const { step } = growing
  switch (delta.type) {
    case 'text': {
      const content = list(step.content).map(fields)
      const last = content.at(-1)
      step.content = last?.type === 'text' ? [...content.slice(0, -1), { ...last, text: text(last.text) + text(delta.text) }] : [...content, { type: 'text', text: text(delta.text) }]
      return
    }
    case 'arguments_delta': growing.json += text(delta.arguments); return
    case 'thought_signature': step.signature = delta.signature; return
    case 'thought_summary': step.summary = [...list(step.summary), delta.content]; return
  }
}

export const adapter: Adapter = {
  async ask({ access, model, instructions, tools, turns, signal, onText }) {
    const response = await send(`${BASE}/interactions`, {
      key: access.key, signal, headers: headersFor(access), kindOf,
      body: {
        model, system_instruction: instructions, stream: true, store: false, generation_config: { max_output_tokens: MOST_OUTPUT },
        input: turns.flatMap(turn => stepsOf(turn, model)),
        tools: tools.map(({ name, description, input }) => ({ type: 'function', name, description, parameters: input })),
      },
    })
    const steps: Growing[] = []
    let interaction: Fields = {}
    const isWhole = await readStream(response, signal, event => {
      switch (event.event_type) {
        case 'step.start': {
          const step = { ...fields(event.step) }
          steps[count(event.index)] = { step, json: '' }
          if (step.type === 'model_output') for (const part of list(step.content)) if (text(fields(part).text)) onText(text(fields(part).text))
          return false
        }
        case 'step.delta': {
          const growing = steps[count(event.index)]
          const delta = fields(event.delta)
          if (growing) grow(growing, delta)
          if (growing?.step.type === 'model_output' && delta.type === 'text') onText(text(delta.text))
          return false
        }
        case 'interaction.completed':
          interaction = fields(event.interaction)
          return true
        case 'error': {
          const error = fields(event.error)
          throw new ProviderProblem(kindOf(error) ?? 'busy', detailOf(error.message, access.key))
        }
        default: return false
      }
    })
    if (!isWhole) throw new ProviderProblem('interrupted')
    const all = steps.filter(Boolean)
    const calls: Answer['calls'] = []
    for (const { step, json } of all) {
      if (step.type !== 'function_call') continue
      const input = json ? readInput(json) : step.arguments
      step.arguments = input ?? {}
      calls.push({ id: text(step.id), name: text(step.name), input })
    }
    const { status } = interaction
    if (status === 'failed' || status === 'cancelled') throw new ProviderProblem('busy')
    const usage = fields(interaction.usage)
    return {
      text: all.flatMap(({ step }) => (step.type === 'model_output' ? list(step.content).map(part => text(fields(part).text)) : [])).join(''),
      calls, items: all.map(({ step }) => step),
      end: status === 'incomplete' || status === 'budget_exceeded' ? 'cut-off' : calls.length > 0 ? 'tools' : 'done',
      usage: { input: count(usage.total_input_tokens), cached: count(usage.total_cached_tokens), kept: 0, output: count(usage.total_output_tokens) + count(usage.total_thought_tokens) },
    }
  },

  async models(access, signal) {
    const { models } = await sendForJson(`${BASE}/models?pageSize=1000`, { key: access.key, signal, headers: headersFor(access), kindOf })
    return list(models).map(fields)
      .map(one => ({ id: text(one.name).replace(/^models\//, ''), label: text(one.displayName), methods: list(one.supportedGenerationMethods) }))
      .filter(({ id, methods }) => /^gemini-/.test(id) && methods.includes('generateContent') && !/image|tts|audio|live|embedding|computer|robotics|video/.test(id))
      .map(({ id, label }) => ({ id, label: label || id, price: priceOf('gemini', id) }))
  },
}
