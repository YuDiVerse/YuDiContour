import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LIMITS } from '../../src/core/board/limits'

const made = (latex: string) => ({ width: 1, ascent: 1, descent: 0, glyphs: [], letters: [], parts: [], meaning: ['math', latex] })
const typeset = vi.fn()
const forgetFailures = vi.fn()

/** The module as after a new start of the app. MathJax is a made-up one. */
async function start(isOffline = () => false) {
  vi.resetModules()
  vi.doMock('../../src/text/typeset', () => {
    if (isOffline()) throw new Error('offline')
    return { typeset, forgetFailures }
  })
  return import('../../src/text/formulas')
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  typeset.mockReset().mockImplementation(made)
  forgetFailures.mockReset()
})
afterEach(() => { vi.restoreAllMocks() })

it('tries again when MathJax could not be loaded', async () => {
  let isOffline = true
  const { areFormulasLoading, formulaNow, formulaSoon } = await start(() => isOffline)
  expect(await formulaSoon('x')).toEqual({ problem: 'x' })
  expect(formulaNow('x')).toEqual({ problem: 'x' })
  expect(areFormulasLoading()).toBe(false)
  isOffline = false
  window.dispatchEvent(new Event('online'))
  expect(await formulaSoon('x')).toEqual(made('x'))
})

it('tries again when a part of the font could not be loaded', async () => {
  const { formulaSoon } = await start()
  typeset.mockImplementationOnce(() => Promise.reject(new Error('offline')))
  expect(await formulaSoon('ж')).toHaveProperty('problem')
  expect(await formulaSoon('x')).toEqual(made('x'))
  const now = performance.now()
  vi.spyOn(performance, 'now').mockReturnValue(now + 60_000)
  expect(await formulaSoon('ж')).toEqual(made('ж'))
  expect(forgetFailures).toHaveBeenCalled()
})

it('keeps all formulas of the largest board', async () => {
  const { formulaNow, formulaSoon } = await start()
  await formulaSoon('x')
  const all = Array.from({ length: LIMITS.objectsPerBoard }, (_, index) => `x_{${index}}`)
  for (const one of all) formulaNow(one)
  typeset.mockClear()
  for (const one of all) formulaNow(one)
  expect(typeset).not.toHaveBeenCalled()
})
