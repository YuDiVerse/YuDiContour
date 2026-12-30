import type { ToolInfo } from '../core/tools/definitions'

/**
 * What all providers of AI models have in common. The assistant talks to this interface, and each adapter turns it into
 * what one provider understands. Requests go from the browser straight to the provider, with the key of the user.
 */

export type ProviderName = 'claude' | 'openai' | 'gemini' | 'compatible'

interface ProviderInfo {
  name: ProviderName
  label: string
  /** Who gets the requests. Null: the user types the address. */
  address: string | null
  /** Where the user gets a key, and where a limit for the cost is set. */
  keyPage: string | null
  limitPage: string | null
  /** The one that is chosen at first, when the list of the provider has it. */
  usualModel: string | null
}

export const PROVIDERS: Readonly<Record<ProviderName, ProviderInfo>> = {
  claude: {
    name: 'claude', label: 'Claude', address: 'https://api.anthropic.com', usualModel: 'claude-opus-5-6',
    keyPage: 'https://platform.claude.com/settings/keys', limitPage: 'https://platform.claude.com/settings/limits',
  },
  openai: {
    name: 'openai', label: 'OpenAI', address: 'https://api.openai.com', usualModel: 'gpt-6.2-sol',
    keyPage: 'https://platform.openai.com/api-keys', limitPage: 'https://platform.openai.com/settings/organization/limits',
  },
  gemini: {
    name: 'gemini', label: 'Gemini', address: 'https://generativelanguage.googleapis.com', usualModel: 'gemini-helium',
    keyPage: 'https://aistudio.google.com/api-keys', limitPage: 'https://aistudio.google.com/spend',
  },
  compatible: { name: 'compatible', label: 'Another address', address: null, usualModel: null, keyPage: null, limitPage: null },
}

/** Who is asked, and with which key. */
export interface Access {
  provider: ProviderName
  /** Empty for a model on this computer that needs none. */
  key: string
  /** Only for `compatible`: where its API begins, such as `https://openrouter.ai/api/v1`. */
  address?: string
}

/** Dollars for a million tokens. */
export interface Rates {
  input: number
  output: number
  /** For the part of the input that the provider still had from the request before. */
  cached?: number
  /** For the part that it keeps for the next one, when that costs more. */
  kept?: number
}

export interface Price extends Rates {
  /** For all tokens of a request with more input than `over`. */
  long?: Rates & { over: number }
}

export interface Model {
  id: string
  label: string
  price?: Price
}

export interface ToolCall {
  id: string
  name: string
  /** Not checked. Undefined when it was no JSON. */
  input: unknown
}

export interface ToolResult {
  id: string
  name: string
  text: string
  isError: boolean
}

export type Turn =
  | { role: 'user'; text: string }
  | { role: 'results'; results: readonly ToolResult[] }
  /** `raw`: what the provider sent, which only the same model gets back, because parts of it are signed. */
  | { role: 'assistant'; text: string; calls: readonly ToolCall[]; raw: { provider: ProviderName; model: string; items: unknown } | null }

export interface Usage {
  /** All tokens of the input, also the cached ones. */
  input: number
  cached: number
  kept: number
  output: number
}

export interface Question {
  access: Access
  model: string
  /** It and the tools stay the same during a conversation, so that the provider can keep them. */
  instructions: string
  tools: readonly ToolInfo[]
  turns: readonly Turn[]
  signal: AbortSignal
  /** The next piece of the answer. */
  onText: (text: string) => void
}

export interface Answer {
  text: string
  calls: ToolCall[]
  /** `cut-off`: the answer was too long, and the last call can have only a part of its input. */
  end: 'done' | 'tools' | 'cut-off' | 'refused'
  /** For `raw` of its turn. */
  items: unknown
  usage: Usage
}

export interface Adapter {
  ask(question: Question): Promise<Answer>
  /** The models that can use tools. It costs nothing and fails with a wrong key, so it also tests the key. */
  models(access: Access, signal: AbortSignal): Promise<Model[]>
}

/** The parts of an answer that this model may get back as they were, or null for one of another model. */
export const ownItems = (turn: Extract<Turn, { role: 'assistant' }>, provider: ProviderName, model: string): unknown =>
  (turn.raw?.provider === provider && turn.raw.model === model ? turn.raw.items : null)

/** Tokens for one answer. More than a board needs, and a limit for the cost of a model that does not stop. */
export const MOST_OUTPUT = 32_000

export type ProblemKind =
  | 'wrong-key' | 'not-allowed' | 'no-credit' | 'rate-limit' | 'busy' | 'too-long' | 'no-model' | 'refused' | 'unreachable' | 'interrupted' | 'stopped' | 'other'

/** What went wrong, without anything from the request. `detail` is what the provider said, without the key. */
export class ProviderProblem extends Error {
  readonly kind: ProblemKind
  readonly detail: string | null
  /** The provider wants us to wait so long. */
  readonly seconds: number | null
  constructor(kind: ProblemKind, detail: string | null = null, seconds: number | null = null) {
    super(kind)
    this.name = 'ProviderProblem'
    this.kind = kind
    this.detail = detail
    this.seconds = seconds
  }
}

const loaders: Record<ProviderName, () => Promise<{ adapter: Adapter }>> = {
  claude: () => import('./claude'),
  openai: () => import('./openai'),
  gemini: () => import('./gemini'),
  compatible: () => import('./compatible'),
}

/** Each adapter loads when it is used. */
export async function adapterFor(provider: ProviderName): Promise<Adapter> {
  try {
    return (await loaders[provider]()).adapter
  } catch {
    throw new ProviderProblem('unreachable')
  }
}
