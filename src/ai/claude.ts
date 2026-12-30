import Anthropic, { APIConnectionError, APIError, APIUserAbortError } from '@anthropic-ai/sdk'
import { asProblem, count, detailOf, kindOfStatus, PRIVATE, readInput, secondsOf } from './http'
import { MOST_OUTPUT, ownItems, PROVIDERS, ProviderProblem, type Access, type Adapter, type Answer, type ProblemKind, type Turn } from './provider'
import { priceOf } from './prices'

/** Claude, with the library of Anthropic. */

const clientFor = ({ key }: Access) => new Anthropic({
  apiKey: key, authToken: null, baseURL: PROVIDERS.claude.address,
  // The key belongs to the user of this browser, and it is not in our code
  dangerouslyAllowBrowser: true,
  // Its log could have parts of requests. The user decides when to try again, because it costs money
  logLevel: 'off', maxRetries: 0, fetchOptions: PRIVATE,
})

const CACHED = { cache_control: { type: 'ephemeral' as const } }

function messageOf(turn: Turn, model: string): Anthropic.MessageParam {
  switch (turn.role) {
    case 'user': return { role: 'user', content: turn.text }
    case 'results': return {
      role: 'user',
      content: turn.results.map(({ id, text, isError }) => ({ type: 'tool_result' as const, tool_use_id: id, content: text, ...(isError && { is_error: true }) })),
    }
    case 'assistant': {
      const own = ownItems(turn, 'claude', model) as Anthropic.ContentBlockParam[] | null
      return {
        role: 'assistant',
        content: own ?? [
          ...(turn.text.trim() ? [{ type: 'text' as const, text: turn.text }] : []),
          ...turn.calls.map(({ id, name, input }) => ({ type: 'tool_use' as const, id, name, input: input ?? {} })),
        ],
      }
    }
  }
}

function kindOf({ status, type }: APIError): ProblemKind {
  if (type === 'billing_error') return 'no-credit'
  if (type === 'overloaded_error' || type === 'api_error' || type === 'timeout_error') return 'busy'
  if (type === 'rate_limit_error') return 'rate-limit'
  if (type === 'authentication_error') return 'wrong-key'
  return status === undefined ? 'interrupted' : kindOfStatus(status)
}

function problemOf(error: unknown, key: string, signal: AbortSignal, kind: ProblemKind): ProviderProblem {
  if (error instanceof APIUserAbortError) return new ProviderProblem('stopped')
  if (error instanceof APIConnectionError || !(error instanceof APIError)) return asProblem(error, signal, kind)
  const { error: inside } = (error.error ?? {}) as { error?: { message?: unknown } }
  return new ProviderProblem(kindOf(error), detailOf(inside?.message, key), secondsOf(error.headers))
}

const ENDS: Partial<Record<Anthropic.StopReason, Answer['end']>> = {
  tool_use: 'tools', max_tokens: 'cut-off', schema_enforcement_failed: 'cut-off', refusal: 'refused',
}

/** Adds a piece to the block that it belongs to. The input of a tool is not a part of this, because it comes as text. */
function grow(block: Anthropic.ContentBlock | undefined, delta: Anthropic.RawContentBlockDelta): void {
  if (block?.type === 'text' && delta.type === 'text_delta') block.text += delta.text
  if (block?.type === 'thinking' && delta.type === 'thinking_delta') block.thinking += delta.thinking
  if (block?.type === 'thinking' && delta.type === 'signature_delta') block.signature = delta.signature
}

export const adapter: Adapter = {
  async ask({ access, model, instructions, tools, turns, signal, onText }) {
    let hasBegun = false
    // The library can put the answer together too. But it accepts half of an input without a word, and loses the whole answer when one is no JSON
    const content: Anthropic.ContentBlock[] = []
    const inputs = new Map<number, string>()
    let reason: Anthropic.StopReason | null = null
    let usage: Partial<Record<keyof Anthropic.MessageDeltaUsage, unknown>> = {}
    try {
      const stream = await clientFor(access).messages.create({
        stream: true, model, max_tokens: MOST_OUTPUT,
        // What stays the same comes first, and the provider keeps it for the next request
        system: [{ type: 'text', text: instructions, ...CACHED }],
        tools: tools.map(({ name, description, input }) => ({ name, description, input_schema: input as Anthropic.Tool.InputSchema, eager_input_streaming: true })),
        messages: turns.map(turn => messageOf(turn, model)),
        ...CACHED,
      }, { signal })
      for await (const event of stream) {
        hasBegun = true
        if (event.type === 'message_start') usage = { ...event.message.usage }
        else if (event.type === 'content_block_start') content[event.index] = { ...event.content_block }
        else if (event.type === 'content_block_delta') {
          const { index, delta } = event
          grow(content[index], delta)
          if (delta.type === 'text_delta') onText(delta.text)
          if (delta.type === 'input_json_delta') inputs.set(index, (inputs.get(index) ?? '') + delta.partial_json)
        } else if (event.type === 'message_delta') {
          reason = event.delta.stop_reason
          // It repeats only some of the numbers from the start
          usage = { ...usage, ...Object.fromEntries(Object.entries(event.usage).filter(([, value]) => typeof value === 'number')) }
        }
      }
      // After a stop the stream just ends
      if (signal.aborted) throw new ProviderProblem('stopped')
      if (reason === null) throw new ProviderProblem('interrupted')
      if (reason === 'model_context_window_exceeded') throw new ProviderProblem('too-long')
      const calls = content.flatMap((block, index) => {
        if (block.type !== 'tool_use') return []
        const input = readInput(inputs.get(index) ?? JSON.stringify(block.input))
        // It goes back to the model with the next question, and has to be an object there
        block.input = input ?? {}
        return [{ id: block.id, name: block.name, input }]
      })
      return {
        text: content.flatMap(block => (block.type === 'text' ? [block.text] : [])).join('\n\n'),
        calls, end: ENDS[reason] ?? 'done',
        items: content,
        usage: {
          input: count(usage.input_tokens) + count(usage.cache_read_input_tokens) + count(usage.cache_creation_input_tokens),
          cached: count(usage.cache_read_input_tokens), kept: count(usage.cache_creation_input_tokens), output: count(usage.output_tokens),
        },
      }
    } catch (error) {
      throw problemOf(error, access.key, signal, hasBegun ? 'interrupted' : 'unreachable')
    }
  },

  async models(access, signal) {
    try {
      const { data } = await clientFor(access).models.list({ limit: 100 }, { signal })
      return data.filter(({ lifecycle }) => lifecycle !== 'retired').map(({ id, display_name }) => ({ id, label: display_name, price: priceOf('claude', id) }))
    } catch (error) {
      throw problemOf(error, access.key, signal, 'unreachable')
    }
  },
}
