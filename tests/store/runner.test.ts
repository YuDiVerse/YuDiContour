import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NewSceneObject } from '../../src/core/board/schema'
import { runPython, type PythonResult } from '../../src/runtime/python'
import { dispatch, runByUser } from '../../src/store/actions'
import { useApp } from '../../src/store/state'
import type { Emit } from '../../src/utils/pythonFunctions'
import { frameNow, frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', () => ({ isPythonReady: () => true, runPython: vi.fn() }))
const python = (run: (code: string, emit: Emit) => void | Promise<void>) =>
  vi.mocked(runPython).mockImplementation(async (code, emit): Promise<PythonResult> => {
    try {
      await run(code, emit)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })
const { getState } = useApp
const status = (id: string) => getState().runs[id]?.status
const vector: NewSceneObject = { type: 'vector', start: [0, 0], end: [1, 1], color: '#ff0000' }

beforeEach(() => {
  vi.mocked(runPython).mockReset()
  startWith(frameOf('a'))
})

describe('runner', () => {
  it('puts what the code draws into one list, in its order', async () => {
    python((_, emit) => {
      emit(vector)
      emit({ type: 'formula', formula: 'x', position: [0, 0], color: '#ffffff' })
    })
    runByUser('a')
    expect(status('a')).toBe('working')
    await vi.waitFor(() => expect(status('a')).toBe('done'))
    expect(getState().scenes.a.map(({ id, type }) => [id, type])).toEqual([['a-0', 'vector'], ['a-1', 'formula']])
  })

  it('shows the error and removes the old picture', async () => {
    python((_, emit) => emit(vector))
    runByUser('a')
    await vi.waitFor(() => expect(status('a')).toBe('done'))
    python((_, emit) => {
      emit(vector)
      throw new Error('ZeroDivisionError')
    })
    runByUser('a')
    await vi.waitFor(() => expect(getState().runs.a).toEqual({ status: 'failed', error: 'ZeroDivisionError' }))
    expect(getState().scenes.a).toEqual([])
  })

  it.each([
    ['objects', (emit: Emit) => { for (let i = 0; i < 2001; i++) emit(vector) }, /2,000 objects/],
    ['points', (emit: Emit) => emit({ type: 'function', xMin: 0, xMax: 1, color: '#ff0000', points: Array(500_001).fill([0, 0]) }), /500,000 points/],
  ])('stops a run that draws too many %s, also when the code catches the error', async (_, draw, message) => {
    python((_code, emit) => {
      try {
        draw(emit)
      } catch {
        // Like `except: pass` in Python
      }
    })
    runByUser('a')
    await vi.waitFor(() => expect(getState().runs.a).toEqual({ status: 'failed', error: expect.stringMatching(message) }))
    expect(getState().scenes.a).toEqual([])
  })

  const curve: NewSceneObject = { type: 'function', expression: 'x', xMin: 0, xMax: 1, color: '#ff0000' }
  const surface: NewSceneObject = { type: 'surface', formula: 'x', xMin: 0, xMax: 1, yMin: 0, yMax: 1, color: '#ff0000' }
  it.each([
    ['a 2D frame', frameOf('b'), [vector, curve], undefined],
    ['a 2D frame', frameOf('b'), [vector, surface], /2D frame cannot show plot_surface\(\)/],
    ['a 3D frame inside another', frameOf('b', { mode: '3d', parentId: 'outer' }), [vector, curve], /3D frame cannot show draw\(\) with two components, plot\(\)/],
    ['a 3D frame inside another', frameOf('b', { mode: '3d', parentId: 'outer' }), [surface], undefined],
    ['a 3D frame on the board', frameOf('b', { mode: '3d' }), [surface], /only inside a nested frame/],
  ])('says what %s cannot show', async (_, frame, objects, warning) => {
    startWith(frameOf('outer', { mode: '3d' }), frame)
    python((_code, emit) => objects.forEach(emit))
    runByUser('b')
    await vi.waitFor(() => expect(status('b')).toBe('done'))
    const run = getState().runs.b
    expect(run).toEqual({ status: 'done', ...(warning && { warning: expect.stringMatching(warning) }) })
  })

  it('runs only the newest position of a slider that moved while Python was busy', async () => {
    let finish = () => {}
    const values: (string | undefined)[] = []
    python(code => {
      values.push(/t1 = (\S+)/.exec(code)?.[1])
      return values.length === 1 ? new Promise<void>(resolve => { finish = resolve }) : undefined
    })
    const move = (value: number) => dispatch({ type: 'setParameters', id: 'a', parameters: [{ name: 't1', value }] })
    move(1)
    await vi.waitFor(() => expect(values).toEqual(['1']))
    for (let value = 2; value <= 9; value++) move(value)
    finish()
    await vi.waitFor(() => expect(values).toEqual(['1', '9']))
  })

  it('does not bring back the picture of a frame that was deleted while it ran', async () => {
    let finish = () => {}
    python(() => new Promise<void>(resolve => { finish = resolve }))
    runByUser('a')
    await vi.waitFor(() => expect(runPython).toHaveBeenCalled())
    dispatch({ type: 'deleteFrames', ids: ['a'] })
    finish()
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(frameNow('a')).toBeUndefined()
    expect(getState()).toMatchObject({ scenes: {}, runs: {} })
  })
})
