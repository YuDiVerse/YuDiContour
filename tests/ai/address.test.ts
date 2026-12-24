import { expect, it } from 'vitest'
import { checkAddress, hostOf } from '../../src/ai/address'

it.each([
  ['https://openrouter.ai/api/v1', 'https://openrouter.ai/api/v1'],
  [' https://openrouter.ai/api/v1/chat/completions/ ', 'https://openrouter.ai/api/v1'],
  ['http://localhost:11434/v1/', 'http://localhost:11434/v1'],
  ['http://127.0.0.1:1234/v1', 'http://127.0.0.1:1234/v1'],
])('takes %s', (typed, address) => {
  expect(checkAddress(typed)).toEqual({ ok: true, address })
})

it.each([
  ['', 'Enter the whole address'],
  ['openrouter.ai', 'Enter the whole address'],
  ['http://ai.example.org/v1', 'has to begin with https://'],
  ['http://localhost.example.org/v1', 'has to begin with https://'],
  ['javascript:alert(1)', 'has to begin with https://'],
  ['https://user:pass@example.org/v1', 'a name or a password'],
  ['https://example.org/v1?key=1', 'must not have a ?'],
  ['https://api.openai.com/v1', 'the address of OpenAI'],
])('refuses %s', (typed, message) => {
  const result = checkAddress(typed)
  expect(!result.ok && result.message).toContain(message)
})

it('names who gets the key', () => {
  expect(hostOf({ provider: 'claude' })).toBe('api.anthropic.com')
  expect(hostOf({ provider: 'compatible', address: 'https://openrouter.ai/api/v1' })).toBe('openrouter.ai')
  expect(hostOf({ provider: 'compatible' })).toBe('')
})
