import type { Price, ProviderName, Rates, Usage } from './provider'

type Row = readonly [input: number, output: number, cached: number, kept?: number]

/**
 * Dollars for a million tokens, read on 24 December 2026 from the pages of the providers and the list of OpenRouter. They only make an
 * estimate for the user, who pays the provider. A model that is not here has no estimate. OpenRouter sends its own prices.
 */
const PRICES: Readonly<Partial<Record<ProviderName, Readonly<Record<string, Row>>>>> = {
  claude: {
    'claude-fable-5-2': [8, 40, 0.2, 10],
    'claude-opus-5-6': [4, 20, 0.2, 5], 'claude-opus-5-5': [4, 20, 0.2, 5], 'claude-opus-5': [5, 25, 0.5, 6.25],
    'claude-sonnet-5-6': [2, 10, 0.1, 2.5], 'claude-sonnet-5-5': [2, 10, 0.1, 2.5], 'claude-sonnet-5': [2, 10, 0.2, 2.5],
    'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125], 'claude-haiku-4-5': [1, 5, 0.1, 1.25],
  },
  openai: {
    'gpt-6.3-astra': [8, 40, 0.4, 10], 'gpt-6.2-astra': [8, 40, 0.4, 10], 'gpt-6.2-sol': [2, 10, 0.1, 2.5], 'gpt-6.1-sol': [2, 10, 0.1, 2.5],
    'gpt-6.1-terra': [1, 5, 0.05, 1.25], 'gpt-6-luna': [0.1, 0.5, 0.01, 0.125],
  },
  gemini: {
    'gemini-4-carbon': [4, 20, 0.2], 'gemini-4-neon': [3, 15, 0.15], 'gemini-helium': [1.5, 7.5, 0.075], 'gemini-4-hydrogen': [1.5, 7.5, 0.075],
  },
}

/** Above so many tokens of input, a request has other prices for all of its tokens. All models of OpenAI in the list have the same step. */
const LONG: Readonly<Record<string, { over: number; times: Record<keyof Rates, number> }>> = {
  'claude-haiku-5-5': { over: 100_000, times: { input: 5, output: 5, cached: 5, kept: 5 } },
}
const LONG_OPENAI = { over: 272_000, times: { input: 2, output: 1.5, cached: 2, kept: 2 } }

export function priceOf(provider: ProviderName, model: string): Price | undefined {
  const prices = PRICES[provider] ?? {}
  if (!Object.hasOwn(prices, model)) return undefined
  const [input, output, cached, kept] = prices[model]
  const long = provider === 'openai' ? LONG_OPENAI : Object.hasOwn(LONG, model) ? LONG[model] : null
  return {
    input, output, cached, ...(kept !== undefined && { kept }),
    ...(long && { long: { over: long.over, input: input * long.times.input, output: output * long.times.output, cached: cached * long.times.cached, ...(kept !== undefined && { kept: kept * long.times.kept }) } }),
  }
}

/** Of one request, in dollars. */
export function costOf({ input, cached, kept, output }: Usage, price: Price): number {
  const rates: Rates = price.long && input > price.long.over ? price.long : price
  return ((input - cached - kept) * rates.input + cached * (rates.cached ?? rates.input) + kept * (rates.kept ?? rates.input) + output * rates.output) / 1e6
}
