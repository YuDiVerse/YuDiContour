import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFilm } from '../../src/core/board/film'
import type { SceneObject } from '../../src/core/board/scene'
import { runPython } from '../../src/runtime/python'
import { runByUser, undoChange } from '../../src/store/actions'
import { changeMotion, close, finishAnimating, removeStep, startAnimating, useAnimating } from '../../src/store/animating'
import { usePlaying } from '../../src/store/clock'
import { deleteLine, dragOf } from '../../src/store/dragging'
import { useMoving } from '../../src/store/moving'
import { useApp } from '../../src/store/state'
import { useUi } from '../../src/store/ui'
import { done, setStatus } from './fakePython'
import { frameNow, frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)

const arrow = (end: [number, number], line: number): SceneObject => ({ type: 'vector', start: [0, 0], end, color: '#ff0000', line })
const { getState } = useApp
const animating = () => useAnimating.getState().animating!
const code = () => frameNow('a')!.code

/** As the real Python: an arrow, and with `v.to` its film. */
function answer({ code }: { code: string }) {
  const lines = code.split('\n')
  const at = lines.findIndex(line => line.startsWith('play(v.to('))
  if (at < 0) return done([arrow([2, 1], 1)])
  const end = JSON.parse(/to\((\[.*?\])\)/.exec(lines[at])![1]) as [number, number]
  const film = createFilm({
    scene: [arrow([2, 1], 1), arrow(end, at + 1)],
    timeline: { length: 1, steps: [{ from: 0, to: 1, line: at + 1 }], tracks: [[{ at: 0, object: 0 }, { at: 1, object: 1, way: { from: 0, ease: 'smooth' } }]] },
  })
  return done([...film.at(1)], { film })
}

beforeEach(async () => {
  close()
  vi.mocked(runPython).mockReset().mockImplementation(async order => answer(order))
  setStatus({ state: 'ready' })
  startWith(frameOf('a', { code: 'draw([2, 1])' }))
  runByUser('a')
  await vi.waitFor(() => expect(getState().drawnBy.a).toBe('draw([2, 1])'))
})

describe('the form for animations', () => {
  it('writes a name and a play when the thing is moved by hand, and plays that at once', async () => {
    startAnimating('a', 1)
    expect(useUi.getState().form).toBe('animate')
    // It has its tip in hand, and nothing happens before it has moved
    const picked = useMoving.getState().picked!
    expect(picked.handle?.part).toBe('tip')
    expect(finishAnimating()).toBe(false)
    const drag = dragOf(picked, getState().scenes.a)
    if ('why' in drag) throw new Error(drag.why)
    expect(drag.at).toEqual([2, 1])
    drag.to([1, 3])
    expect(useMoving.getState().held?.object).toMatchObject({ end: [1, 3] })
    drag.end()
    expect(animating().motion.numbers).toEqual(['1', '3'])
    await vi.waitFor(() => expect(getState().drawnBy.a).toBe('v = draw([2, 1])\nplay(v.to([1, 3]))'))
    await vi.waitFor(() => expect(usePlaying.getState().direction).toBe(1))
    // The board is as before until the user adds it
    expect(code()).toBe('draw([2, 1])')
    expect(finishAnimating()).toBe(true)
    expect(code()).toBe('v = draw([2, 1])\nplay(v.to([1, 3]))')
    expect(useUi.getState().form).toBeNull()
    undoChange()
    expect(code()).toBe('draw([2, 1])')
  })

  it('moves the whole arrow at its start, and shows the code of every other way', () => {
    startAnimating('a', 1)
    const [object] = getState().scenes.a
    const drag = dragOf({ frameId: 'a', line: 1, type: object.type, which: 0, handle: { part: 'start', index: 0 } }, getState().scenes.a)
    if ('why' in drag) throw new Error(drag.why)
    drag.to([1, 1])
    expect(useMoving.getState().held?.object).toMatchObject({ start: [1, 1], end: [3, 2] })
    drag.end()
    expect(animating().motion).toMatchObject({ way: 'move', numbers: ['1', '1'] })
    changeMotion({ way: 'turn' })
    expect(finishAnimating()).toBe(true)
    expect(code()).toBe('v = draw([2, 1])\nplay(v.rotate(np.radians(90)))')
  })

  it('leaves the board alone when it is closed, and Undo closes it first', async () => {
    startAnimating('a', 1)
    changeMotion({ numbers: ['1', '3'] })
    await vi.waitFor(() => expect(getState().drawnBy.a).toContain('play'))
    undoChange()
    expect(useAnimating.getState().animating).toBeNull()
    expect(code()).toBe('draw([2, 1])')
    await vi.waitFor(() => expect(getState().drawnBy.a).toBe('draw([2, 1])'))
    expect(getState().films).toEqual({})
  })

  it('goes on where the last step has ended, and takes a step away', async () => {
    startAnimating('a', 1)
    changeMotion({ numbers: ['1', '3'] })
    finishAnimating()
    await vi.waitFor(() => expect(getState().films.a).toBeDefined())
    await vi.waitFor(() => expect(getState().drawnBy.a).toBe(code()))
    startAnimating('a', 1)
    expect(animating()).toMatchObject({ named: { name: 'v' }, motion: { numbers: ['1', '3'] } })
    removeStep(2)
    expect(code()).toBe('v = draw([2, 1])')
  })

  it('says so when only the code can take a step away', async () => {
    startWith(frameOf('a', { code: 'v = draw([2, 1])\nfor i in range(1): play(v.to([1, 3]))' }))
    runByUser('a')
    await vi.waitFor(() => expect(getState().drawnBy.a).toBe(code()))
    startAnimating('a', 1)
    removeStep(2)
    expect(code()).toContain('play(v.to([1, 3]))')
    expect(getState().notices).toMatchObject([{ text: expect.stringContaining('Only the code can delete this step') }])
  })

  it('says why something cannot be animated', async () => {
    startWith(frameOf('a', { code: 'for i in range(1): draw([2, 1])' }))
    runByUser('a')
    await vi.waitFor(() => expect(getState().drawnBy.a).toBeDefined())
    startAnimating('a', 1)
    expect(useAnimating.getState().animating).toBeNull()
    expect(getState().notices).toMatchObject([{ text: expect.stringContaining('only the code can animate it') }])
  })

  it('deletes a thing together with its animation', async () => {
    startAnimating('a', 1)
    changeMotion({ numbers: ['1', '3'] })
    finishAnimating()
    await vi.waitFor(() => expect(getState().drawnBy.a).toBe(code()))
    deleteLine(frameNow('a')!, 1)
    expect(code()).toBe('')
  })
})
