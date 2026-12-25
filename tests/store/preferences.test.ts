import { beforeEach, expect, it, vi } from 'vitest'

const KEY = 'yudimath-preferences'

async function load(saved?: string) {
  localStorage.clear()
  if (saved !== undefined) localStorage.setItem(KEY, saved)
  vi.resetModules()
  return import('../../src/store/preferences')
}

beforeEach(() => { delete document.documentElement.dataset.theme })

it('starts with z up, and keeps what the user chooses for the next visit', async () => {
  const first = await load()
  expect(first.usePreferences.getState()).toEqual(first.STANDARD_PREFERENCES)
  expect(first.upAxis()).toBe('z')
  first.prefer({ upAxis: 'y', angles: 'pi', theme: 'light' })
  expect(document.documentElement.dataset.theme).toBe('light')

  const next = await load(localStorage.getItem(KEY)!)
  expect(next.usePreferences.getState()).toEqual({ ...first.STANDARD_PREFERENCES, upAxis: 'y', angles: 'pi', theme: 'light' })
  next.startPreferences()
  expect(document.documentElement.dataset.theme).toBe('light')
})

it.each(['not json', 'null', '[]', '{"theme":"pink","editorSize":9999,"panelWidth":99,"panelHeight":"50","palette":"__proto__","other":1}'])('ignores what it cannot use: %s', async saved => {
  const { usePreferences, STANDARD_PREFERENCES } = await load(saved)
  expect(usePreferences.getState()).toEqual(STANDARD_PREFERENCES)
})

it('works when the browser does not let the app store anything', async () => {
  const { prefer, usePreferences } = await load()
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
  prefer({ theme: 'dark' })
  spy.mockRestore()
  expect(usePreferences.getState().theme).toBe('dark')
})

it('gives new things one colour after the other', async () => {
  const { nextColour, PALETTES } = await load()
  expect([0, 1, 8].map(nextColour)).toEqual([PALETTES.vivid[0], PALETTES.vivid[1], PALETTES.vivid[0]])
})
