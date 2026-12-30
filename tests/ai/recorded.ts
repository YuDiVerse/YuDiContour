import type { ProviderName } from '../../src/ai/provider'

/**
 * Answers as the providers send them. Those to a wrong key were recorded on 24 December 2026. The others follow the examples
 * in the documentation of that day, because a recording needs a real key.
 */

const typed = (events: { type: string }[]) => events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')
const google = (events: { event_type: string }[]) => `${events.map(event => `event: ${event.event_type}\ndata: ${JSON.stringify(event)}\n\n`).join('')}event: done\ndata: [DONE]\n\n`
const chat = (chunks: object[]) => `: OPENROUTER PROCESSING\n\n${chunks.map(chunk => `data: ${JSON.stringify({ id: 'gen-1', object: 'chat.completion.chunk', ...chunk })}\n\n`).join('')}data: [DONE]\n\n`

export interface Recorded { status?: number; headers?: Record<string, string>; body: string }

type Case = 'text' | 'tool' | 'cutOff' | 'wrongKey' | 'rateLimit' | 'refusal' | 'lost'

export const INPUT = { frame: 'aaaaaaaa', code: "plot('x < 2 é', -3, 3)" }
const json = JSON.stringify(INPUT)
const [half, rest] = [json.slice(0, 25), json.slice(25)]

// Claude

const claudeStart = { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 25, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200, output_tokens: 1 } } }
const claudeEnd = (reason: string, output = 15) => [
  { type: 'message_delta', delta: { stop_reason: reason, stop_sequence: null }, usage: { output_tokens: output } }, { type: 'message_stop' },
]
const thinking = [
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'signed' } },
  { type: 'content_block_stop', index: 0 },
]
const claudeText = (index: number, ...parts: string[]) => [
  { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
  ...parts.map(text => ({ type: 'content_block_delta', index, delta: { type: 'text_delta', text } })),
  { type: 'content_block_stop', index },
]
const claudeCall = (index: number, parts: string[], name = 'set_code', id = 'call_1') => [
  { type: 'content_block_start', index, content_block: { type: 'tool_use', id, name, input: {} } },
  ...parts.map(partial_json => ({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json } })),
  { type: 'content_block_stop', index },
]

/** An answer of Claude with this text and these calls, for the browser tests. */
export const claudeSays = (text: string, ...calls: [name: string, input: object][]): string =>
  typed([claudeStart, ...claudeText(0, text), ...calls.flatMap(([name, input], index) => claudeCall(index + 1, [JSON.stringify(input)], name, `call_${index}`)), ...claudeEnd(calls.length > 0 ? 'tool_use' : 'end_turn')])

/** An answer of Claude that ends for this reason. `input`: what came as the input of a call. */
export const claudeEnds = (reason: string, text: string, input?: string): Recorded =>
  ({ body: typed([claudeStart, ...claudeText(0, text), ...(input === undefined ? [] : claudeCall(1, [input])), ...claudeEnd(reason)]) })

const claude: Record<Case, Recorded> = {
  text: { body: typed([claudeStart, ...claudeText(0, 'A matrix ', 'without an inverse'), { type: 'ping' }, ...claudeEnd('end_turn')]) },
  tool: { body: typed([claudeStart, ...thinking, ...claudeText(1, 'I change it.'), ...claudeCall(2, [half, rest]), ...claudeEnd('tool_use')]) },
  cutOff: { body: typed([claudeStart, ...claudeCall(0, [half]), ...claudeEnd('max_tokens')]) },
  wrongKey: { status: 401, body: '{"type":"error","error":{"type":"authentication_error","message":"Invalid bearer token"},"request_id":"req_1"}' },
  rateLimit: { status: 429, headers: { 'retry-after': '20' }, body: '{"type":"error","error":{"type":"rate_limit_error","message":"This request would exceed your rate limit"},"request_id":"req_1"}' },
  refusal: { body: typed([claudeStart, ...claudeText(0, 'I '), ...claudeEnd('refusal')]) },
  lost: { body: typed([claudeStart, ...claudeText(0, 'A matrix ')]) },
}

// OpenAI

const openaiUsage = { input_tokens: 1225, input_tokens_details: { cached_tokens: 1000, cache_write_tokens: 200 }, output_tokens: 15, output_tokens_details: { reasoning_tokens: 5 }, total_tokens: 1240 }
const openaiStart = { type: 'response.created', response: { id: 'resp_1', status: 'in_progress', output: [] } }
const message = (text: string) => ({ id: 'msg_1', type: 'message', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] })
const reasoning = { id: 'rs_1', type: 'reasoning', summary: [], encrypted_content: 'signed' }
const openaiCall = (args: string, status = 'completed') => ({ id: 'fc_1', type: 'function_call', status, call_id: 'call_1', name: 'set_code', arguments: args })
const item = (output_index: number, one: object) => ({ type: 'response.output_item.done', output_index, item: one })
const openaiText = (delta: string) => ({ type: 'response.output_text.delta', item_id: 'msg_1', output_index: 0, content_index: 0, delta })
const openaiEnd = { type: 'response.completed', response: { id: 'resp_1', status: 'completed', usage: openaiUsage } }

const openai: Record<Case, Recorded> = {
  text: { body: typed([openaiStart, openaiText('A matrix '), openaiText('without an inverse'), item(0, message('A matrix without an inverse')), openaiEnd]) },
  tool: {
    body: typed([
      openaiStart, item(0, reasoning), openaiText('I change it.'), item(1, message('I change it.')),
      { type: 'response.output_item.added', ...{ output_index: 2, item: openaiCall('', 'in_progress') } },
      ...[half, rest].map(delta => ({ type: 'response.function_call_arguments.delta', output_index: 2, item_id: 'fc_1', delta })),
      item(2, openaiCall(json)), openaiEnd,
    ]),
  },
  cutOff: { body: typed([openaiStart, item(0, openaiCall(half, 'incomplete')), { type: 'response.incomplete', response: { id: 'resp_1', status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, usage: openaiUsage } } as { type: string }]) },
  wrongKey: { status: 401, body: '{"error":{"message":"Incorrect API key provided: <KEY>. You can find your API key at https://platform.openai.com/account/api-keys.","type":"invalid_request_error","code":"invalid_api_key","param":null},"status":401}' },
  rateLimit: { status: 429, headers: { 'retry-after': '20' }, body: '{"error":{"message":"Rate limit reached","type":"requests","param":null,"code":"rate_limit_exceeded"}}' },
  refusal: { body: typed([openaiStart, { type: 'response.refusal.delta', ...{ output_index: 0, delta: 'I cannot' } }, item(0, { id: 'msg_1', type: 'message', role: 'assistant', content: [{ type: 'refusal', refusal: 'I cannot' }] }), openaiEnd]) },
  lost: { body: typed([openaiStart, openaiText('A matrix ')]) },
}

// Gemini

const geminiStart = { event_type: 'interaction.created', interaction: { id: 'v1_1', status: 'in_progress' } }
const start = (index: number, step: object) => ({ event_type: 'step.start', index, step })
const grow = (index: number, delta: object) => ({ event_type: 'step.delta', index, delta })
const stop = (index: number) => ({ event_type: 'step.stop', index })
const geminiEnd = (status: string) => ({ event_type: 'interaction.completed', interaction: { id: 'v1_1', status, usage: { total_input_tokens: 1225, total_cached_tokens: 1000, total_output_tokens: 10, total_thought_tokens: 5, total_tokens: 1240 } } })
const geminiCall = (args: object) => ({ type: 'function_call', id: 'call_1', signature: 'signed too', name: 'set_code', arguments: args })

const gemini: Record<Case, Recorded> = {
  text: { body: google([geminiStart, start(0, { type: 'model_output', content: [{ type: 'text', text: 'A matrix ' }] }), grow(0, { type: 'text', text: 'without an inverse' }), stop(0), geminiEnd('completed')]) },
  tool: {
    body: google([
      geminiStart, start(0, { type: 'thought', signature: '' }), grow(0, { type: 'thought_signature', signature: 'signed' }), stop(0),
      start(1, { type: 'model_output' }), grow(1, { type: 'text', text: 'I change it.' }), stop(1),
      start(2, geminiCall({})), grow(2, { type: 'arguments_delta', arguments: half }), grow(2, { type: 'arguments_delta', arguments: rest }), stop(2), geminiEnd('requires_action'),
    ]),
  },
  cutOff: { body: google([geminiStart, start(0, geminiCall({})), grow(0, { type: 'arguments_delta', arguments: half }), geminiEnd('incomplete')]) },
  wrongKey: { status: 400, body: '[{\n  "error": {\n    "code": 400,\n    "message": "API key not valid. Please pass a valid API key.",\n    "status": "INVALID_ARGUMENT",\n    "details": [{"@type": "type.googleapis.com/google.rpc.ErrorInfo", "reason": "API_KEY_INVALID", "domain": "googleapis.com"}]\n  }\n}\n]' },
  rateLimit: { status: 429, headers: { 'retry-after': '20' }, body: '{"error":{"code":"rate_limit_exceeded","message":"You have exceeded the limit"}}' },
  refusal: { body: google([geminiStart, { event_type: 'error', ...{ error: { code: 'prohibited_content', message: 'Blocked' } } }]) },
  lost: { body: google([geminiStart, start(0, { type: 'model_output', content: [{ type: 'text', text: 'A matrix ' }] })]).replace(/event: done[^]*/, '') },
}

// OpenRouter and the others

const delta = (one: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta: one, finish_reason }] })
const chatUsage = { choices: [], usage: { prompt_tokens: 1225, completion_tokens: 15, total_tokens: 1240, prompt_tokens_details: { cached_tokens: 1000, cache_write_tokens: 200 } } }
const called = (args: string, first = false) => delta({ tool_calls: [{ index: 0, ...(first && { id: 'call_1', type: 'function' }), function: { ...(first && { name: 'set_code' }), arguments: args } }] })

const compatible: Record<Case, Recorded> = {
  text: { body: chat([delta({ role: 'assistant', content: 'A matrix ' }), delta({ content: 'without an inverse' }), delta({}, 'stop'), chatUsage]) },
  tool: { body: chat([delta({ reasoning_details: [{ type: 'reasoning.encrypted', data: 'signed', index: 0 }] }), delta({ content: 'I change it.' }), called(half, true), called(rest), delta({}, 'tool_calls'), chatUsage]) },
  cutOff: { body: chat([called(half, true), delta({}, 'length'), chatUsage]) },
  wrongKey: { status: 401, body: '{"error":{"message":"User not found.","code":401}}' },
  rateLimit: { status: 429, headers: { 'retry-after': '20' }, body: '{"error":{"message":"Rate limit exceeded","code":429}}' },
  refusal: { body: chat([delta({}, 'content_filter'), chatUsage]) },
  lost: { body: chat([delta({ content: 'A matrix ' })]).replace('data: [DONE]\n\n', '') },
}

export const RECORDED: Readonly<Record<ProviderName, Record<Case, Recorded>>> = { claude, openai, gemini, compatible }

const MODELS: Readonly<Record<ProviderName, string>> = {
  claude: JSON.stringify({ data: [{ type: 'model', id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6', lifecycle: 'active' }, { type: 'model', id: 'claude-old', display_name: 'Old', lifecycle: 'retired' }], has_more: false }),
  openai: JSON.stringify({ object: 'list', data: [{ id: 'gpt-6-luna', created: 1 }, { id: 'gpt-6.2-sol', created: 2 }, { id: 'gpt-6-realtime', created: 3 }, { id: 'text-embedding-3-large', created: 1 }, { id: 'gpt-4o', created: 1 }] }),
  gemini: JSON.stringify({ models: [{ name: 'models/gemini-helium', displayName: 'Gemini Helium', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-embedding-2', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] }] }),
  compatible: JSON.stringify({ data: [{ id: 'maker/model', name: 'Maker: Model', supported_parameters: ['tools'], pricing: { prompt: '0.000002', completion: '0.00001', input_cache_read: '0.0000001' } }, { id: 'maker/plain', name: 'Plain', supported_parameters: ['max_tokens'] }] }),
}
export const modelsOf = (provider: ProviderName): Recorded => ({ body: MODELS[provider], headers: { 'content-type': 'application/json' } })
