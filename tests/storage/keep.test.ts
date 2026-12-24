import { beforeEach, expect, it, vi } from 'vitest'
import { askToKeep } from '../../src/storage/keep'

const persist = vi.fn(async () => false)
const persisted = vi.fn(async () => false)
const DAY = 24 * 3600 * 1000
const NOW = Date.UTC(2026, 11, 24)

beforeEach(() => {
  localStorage.clear()
  persist.mockClear()
  persisted.mockResolvedValue(false)
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist, persisted } })
})

it('asks once a week, because one browser asks the user', async () => {
  for (const day of [0, 0, 1, 6.9]) await askToKeep(NOW + day * DAY)
  expect(persist).toHaveBeenCalledTimes(1)
  await askToKeep(NOW + 7 * DAY)
  expect(persist).toHaveBeenCalledTimes(2)
})

it('does not ask when the browser keeps the boards already', async () => {
  persisted.mockResolvedValue(true)
  await askToKeep(NOW)
  expect(persist).not.toHaveBeenCalled()
})

it('does no harm in a browser that cannot do it', async () => {
  Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined })
  await expect(askToKeep(NOW)).resolves.toBeUndefined()
})
