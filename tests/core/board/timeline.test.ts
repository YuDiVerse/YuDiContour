import { describe, expect, it } from 'vitest'
import { pictureAt } from '../../../src/core/board/film'
import { LIMITS } from '../../../src/core/board/limits'
import { isScene, type Scene } from '../../../src/core/board/scene'
import { isTimeline, type Timeline } from '../../../src/core/board/timeline'

/** Code of a stranger can send every timeline that it wants. None of them may keep the page busy or draw nonsense. */

const scene: Scene = [
  { type: 'vector', start: [0, 0], end: [1, 0], color: '#ff0000' }, { type: 'vector', start: [0, 0], end: [0, 1], color: '#00ff00' },
  { type: 'grid', dimension: 2, points: Float64Array.of(0, 0, 1, 1), ends: Uint32Array.of(2), axes: Uint8Array.of(0), labels: [] },
]
const way = { from: 0, ease: 'smooth' }
const good = { length: 2, steps: [{ from: 0, to: 1, line: 3 }, { from: 1, to: 2 }], tracks: [[{ at: 0, object: 0 }, { at: 1, object: 1, way }, { at: 2, object: 1, opacity: 0, way: { ...way, from: 1 } }]] }
const track = (...states: unknown[]) => ({ tracks: [states] })
const holes = (...some: unknown[]) => Object.assign(Array<unknown>(some.length + 1), some)

it('takes a timeline that is right', () => {
  expect(isScene(scene)).toBe(true)
  expect(isTimeline(good, scene)).toBe(true)
})

describe('a hostile timeline', () => {
  it.each<[string, object]>([
    ['endless', { length: Infinity }], ['longer than ten minutes', { length: LIMITS.animationSeconds + 1 }], ['without a length', { length: 0 }], ['with a length that is no number', { length: NaN }],
    ['with a step that never ends', { steps: [{ from: 0, to: Infinity }] }], ['with a step that ends after the end', { steps: [{ from: 0, to: 3 }] }],
    ['backwards', { steps: [{ from: 1, to: 0 }] }], ['with steps in the wrong order', { steps: [{ from: 1, to: 2 }, { from: 0, to: 1 }] }],
    ['with steps at the same time', { steps: [{ from: 0, to: 2 }, { from: 1, to: 2 }] }], ['before the start', { steps: [{ from: -1, to: 1 }] }],
    ['with holes in the steps', { steps: holes({ from: 0, to: 1 }) }], ['with holes in the tracks', { tracks: holes([{ at: 0, object: 0 }]) }], ['with holes in a track', { tracks: [holes({ at: 0, object: 0 })] }],
    ['with states that go back', track({ at: 1, object: 0 }, { at: 0, object: 1, way })], ['with two states at once', track({ at: 1, object: 0 }, { at: 1, object: 1 })],
    ['with a way that begins before the last state', track({ at: 1, object: 0 }, { at: 2, object: 1, way: { from: 0.5, ease: 'smooth' } })],
    ['with a way that has no time', track({ at: 0, object: 0 }, { at: 1, object: 1, way: { from: 1, ease: 'smooth' } })],
    ['with a way to the first state', track({ at: 1, object: 0, way })],
    ['with an object that is not there', track({ at: 0, object: 3 })], ['with an object between two', track({ at: 0, object: 0.5 })], ['with the grid', track({ at: 0, object: 2 })],
    ['with one object in two tracks', { tracks: [[{ at: 0, object: 0 }], [{ at: 0, object: 0 }]] }],
    ['with an unknown speed', track({ at: 0, object: 0 }, { at: 1, object: 1, way: { from: 0, ease: 'constructor' } })],
    ['with a colour that is a script', track({ at: 0, object: 0, color: 'red;background:url(//evil)' })], ['with more than all of it', track({ at: 0, object: 0, opacity: 2 })],
    ['with a place that is no place', track({ at: 0, object: 0, place: { origin: [0, 0, 0], basis: [[1, 0, 0], [0, NaN, 0], [0, 0, 1]] } })],
    ['with a place at the end of all numbers', track({ at: 0, object: 0, place: { origin: [1e200, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } })],
    ['with an axis that has no direction', track({ at: 0, object: 0 }, { at: 1, object: 0, way: { ...way, turn: { angle: 1, axis: [0, 0, 0], center: [0, 0, 0], by: [0, 0, 0] } } })],
    ['with names that are no text', track({ at: 0, object: 0 }, { at: 1, object: 1, way: { ...way, names: [['a', 1]] } })],
    ['with a million names', track({ at: 0, object: 0 }, { at: 1, object: 1, way: { ...way, names: Array(1e6).fill(['a', 'b']) } })],
    ['with a mark whose colour is a script', track({ at: 0, object: 0, marks: [{ part: 'a', color: 'url(//evil)' }] })],
    ['with a mark that is nowhere', track({ at: 0, object: 0, marks: [{ color: '#ff0000' }] })],
    ['with a line that is no line', { steps: [{ from: 0, to: 1, line: '<b>' }] }],
    ['that is a list', []], ['without tracks', { tracks: undefined }], ['with tracks that only look like a list', { tracks: { length: 1, 0: [{ at: 0, object: 0 }] } }],
  ])('is refused: %s', (_, change) => {
    expect(isTimeline(Array.isArray(change) ? change : { ...good, ...change }, scene)).toBe(false)
  })

  const still = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  const look = { at: 0, by: [0, 0, 0], zoom: 1, turn: 0, tilt: 0 }
  const straight = { shift: [0, 0], scale: [1, 1] }
  it('takes what is right for the frame itself', () => {
    const frame = {
      space: [{ at: 0, basis: still }, { at: 1, basis: still, way: { ...way, turn: { angle: 1, axis: [0, 0, 1] } } }], kept: [0], look: [look, { ...look, at: 1, zoom: 2, way }],
      bend: { states: [{ at: 0, bend: 0 }, { at: 1, bend: 1, way }], straight, grids: [2, 2] },
    }
    expect(isTimeline({ ...good, frame }, scene)).toBe(true)
  })
  it.each<[string, unknown]>([
    ['is no object', 'x'], ['has a basis of two', { space: [{ at: 0, basis: still.slice(0, 2) }] }], ['has a basis that is no number', { space: [{ at: 0, basis: [[NaN, 0, 0], ...still.slice(1)] }] }],
    ['has holes in the basis', { space: [{ at: 0, basis: holes([1, 0, 0], [0, 1, 0]) }] }], ['has endless vectors', { space: [{ at: 0, basis: [[1e300, 0, 0], ...still.slice(1)] }] }],
    ['has no states', { space: [] }], ['goes back in time', { look: [{ ...look, at: 1 }, look] }], ['goes on after the end', { look: [{ ...look, at: 3 }] }],
    ['turns around nothing', { space: [{ at: 0, basis: still }, { at: 1, basis: still, way: { ...way, turn: { angle: 1, axis: [0, 0, 0] } } }] }],
    ['zooms to nothing', { look: [{ ...look, zoom: 0 }] }], ['zooms without an end', { look: [{ ...look, zoom: 1e30 }] }], ['has no middle', { look: [{ ...look, by: [0, 0] }] }],
    ['keeps what is not there', { kept: [7] }], ['keeps a name', { kept: ['__proto__'] }], ['keeps a million', { kept: Array(1e6).fill(0) }],
    ['bends too far', { bend: { states: [{ at: 0, bend: 2 }], straight } }], ['bends without axes', { bend: { states: [{ at: 0, bend: 0 }] } }],
    ['has axes without a size', { bend: { states: [{ at: 0, bend: 0 }], straight: { shift: [0, 0], scale: [0, 1] } } }],
    ['has a grid that is none', { bend: { states: [{ at: 0, bend: 0 }], straight, grids: [0, 1] } }], ['has a million grids', { bend: { states: [{ at: 0, bend: 0 }], straight, grids: Array(1e6).fill(2) } }],
    ['has a million states', { look: Array.from({ length: 1e6 }, (_, index) => ({ ...look, at: index / 1e6 })) }],
  ])('is refused when the frame %s', (_, frame) => {
    expect(isTimeline({ ...good, frame }, scene)).toBe(false)
  })

  it('is refused at once with a million steps, tracks or states', () => {
    const million = 1_000_000
    const [steps, states] = [Array.from({ length: million }, (_, index) => ({ from: index / million, to: (index + 1) / million })), Array.from({ length: million }, (_, index) => ({ at: index / million, object: 0 }))]
    const single = states.map(state => [state])
    const start = performance.now()
    expect(isTimeline({ ...good, steps }, scene)).toBe(false)
    expect(isTimeline({ ...good, tracks: [states] }, scene)).toBe(false)
    expect(isTimeline({ ...good, tracks: single }, scene)).toBe(false)
    expect(performance.now() - start).toBeLessThan(200)
  })

  it('gives a scene that is right at every moment, also at moments that are none', () => {
    const wild: Timeline = {
      length: 2, steps: [], tracks: [[
        { at: 0, object: 0, place: { origin: [1e100, -1e100, 0], basis: [[1e100, 0, 0], [0, 1e100, 0], [0, 0, 1e100]] } },
        { at: 2, object: 0, place: { origin: [0, 0, 0], basis: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] }, way: { from: 0, ease: 'smooth', turn: { angle: 1e300, axis: [0, 0, 1], center: [1e100, 0, 0], by: [1e100, 0, 0] } } },
      ]],
    }
    expect(isTimeline(wild, scene)).toBe(true)
    for (const time of [-1, 0, 0.1, 1, 1.9, 2, 3, Infinity, -Infinity]) expect(isScene(pictureAt({ scene, timeline: wild }, time)), String(time)).toBe(true)
  })
})
