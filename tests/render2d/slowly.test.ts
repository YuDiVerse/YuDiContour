import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Scene, SceneObjectOf } from '../../src/core/board/scene'
import { buildWhenNeeded, isSlow } from '../../src/render2d/large'
import { inParts, SlowPictures } from '../../src/render2d/slowly'

const curveOf = (ends: number[]): SceneObjectOf<'curve'> =>
  ({ type: 'curve', source: 'drawn', dimension: 2, color: '#ff0000', points: Float64Array.from({ length: 2 * ends.at(-1)! }, (_, index) => index), ends: Uint32Array.from(ends) })
const cloudOf = (count: number): SceneObjectOf<'points'> => ({
  type: 'points', dimension: 3, size: 4, color: '#0000ff', points: Float64Array.from({ length: 3 * count }, (_, index) => (index % 1009) / 200), colors: Uint8Array.from({ length: 4 * count }, (_, index) => index % 251),
})

/** Every segment of a curve, as the numbers of its two points. */
function segmentsOf({ points, ends }: SceneObjectOf<'curve'>): string[] {
  const found: string[] = []
  let start = 0
  for (const end of ends) {
    for (let at = start; at + 1 < end; at++) found.push(`${points[2 * at] / 2}-${points[2 * at + 2] / 2}`)
    start = end
  }
  return found
}

describe('an object in parts', () => {
  it.each([[[5]], [[10]], [[11]], [[12]], [[100]], [[3, 6, 9, 40, 41, 60]], [[1, 2, 25]], [[9, 30]]])('has each segment of a curve with the ends %j once', ends => {
    const curve = curveOf(ends)
    const parts = [...inParts(curve, 10)] as SceneObjectOf<'curve'>[]
    expect(parts.flatMap(segmentsOf)).toEqual(segmentsOf(curve))
    for (const part of parts) {
      expect(part.points.length / 2).toBe(part.ends.at(-1))
      expect(part.points.length / 2).toBeLessThanOrEqual(21)
    }
    // A cut makes no dots, and keeps those that are there
    const dots = (one: SceneObjectOf<'curve'>) => [...one.ends].filter((end, index) => end - (one.ends[index - 1] ?? 0) === 1).length
    expect(parts.reduce((sum, part) => sum + dots(part), 0)).toBe(dots(curve))
  })

  it('has each point of a cloud once, with its colour', () => {
    const cloud = cloudOf(25)
    const parts = [...inParts(cloud, 10)] as SceneObjectOf<'points'>[]
    expect(parts.map(({ points }) => points.length / 3)).toEqual([10, 10, 5])
    expect(parts.flatMap(({ points }) => [...points])).toEqual([...cloud.points])
    expect(parts.flatMap(({ colors }) => [...colors!])).toEqual([...cloud.colors!])
  })

  it('cuts no arrow in two', () => {
    const arrows = { type: 'arrows', dimension: 2, color: '#ff0000', points: new Float64Array(4 * 12) } as SceneObjectOf<'arrows'>
    expect([...inParts(arrows, 5)].map(({ points }) => points.length / 4)).toEqual([3, 3, 3, 3])
  })
})

describe('a picture that is built slowly', () => {
  const place = { toScreen: { origin: [200, 150], basis: [[20, 0], [0, -20]] }, visible: { min: [0, 0], max: [400, 300] }, pixel: 1 } as const
  const colours = { text: '#000000', panel: '#ffffff', line: '#ff4500' }
  const moved = { ...place, toScreen: { origin: [210, 150] as const, basis: place.toScreen.basis } }
  let now = 0
  let texts: string[] = []
  let copies = 0
  /** Where the last picture was copied to: left, top, and width and height when it was moved */
  let copiedTo: number[] = []
  /** Records what it is told, and each use of the time costs some. */
  const context = () => new Proxy({}, {
    get: (_, name) => (...values: unknown[]) => {
      if (name === 'fillText') texts.push(String(values[0]))
      if (name === 'drawImage') {
        copies++
        copiedTo = values.slice(1) as number[]
      }
      if (name === 'fill') now += 0.01
    },
    set: () => true,
  }) as CanvasRenderingContext2D

  beforeEach(() => {
    [now, texts, copies] = [0, [], 0]
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => context()) as never)
  })
  afterEach(() => { vi.restoreAllMocks() })

  const draw = (slow: SlowPictures, scene: Scene, at: object = place, pixelRatio = 1) => {
    texts = []
    copies = 0
    slow.begin(new Set(['a']))
    slow.draw(context(), 'a', scene, at as never, pixelRatio, colours)
  }

  it('takes a short time for each picture, says how much is there, and ends', () => {
    const scene = [cloudOf(30_000)]
    expect([isSlow(scene), isSlow([cloudOf(500)])]).toEqual([true, false])
    const redraw = vi.fn()
    const slow = new SlowPictures(redraw)
    const said: string[] = []
    for (let turn = 1; turn < 100; turn++) {
      const before = now
      draw(slow, scene)
      expect(now - before).toBeLessThan(60)
      if (texts.length === 0) break
      said.push(...texts)
      expect(redraw).toHaveBeenCalledTimes(turn)
    }
    const numbers = said.map(text => Number(/^Drawing: (\d+)%$/.exec(text)![1]))
    expect(numbers.length).toBeGreaterThan(3)
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b))
    // Then it is only copied, and asks for nothing more
    const [calls, time] = [redraw.mock.calls.length, now]
    draw(slow, scene)
    expect([copies, texts.length, redraw.mock.calls.length, now]).toEqual([1, 0, calls, time])
  })

  it('shows the last picture where it is now, until the new one is ready', () => {
    const scene = [cloudOf(30_000)]
    const slow = new SlowPictures(() => {})
    do draw(slow, scene); while (texts.length > 0)
    draw(slow, scene, moved)
    expect([copies, texts.length]).toEqual([1, 1])
    do draw(slow, scene, moved); while (texts.length > 0)
    // Another scene has nothing to do with the old picture, and a frame that is gone needs none
    draw(slow, [cloudOf(30_000)], moved)
    expect(texts).toHaveLength(1)
    slow.begin(new Set())
    draw(slow, scene, moved)
    expect(texts).toHaveLength(1)
  })

  it('keeps the size of the last picture when the browser gets another zoom', () => {
    const scene = [cloudOf(30_000)]
    const slow = new SlowPictures(() => {})
    do draw(slow, scene); while (texts.length > 0)
    // The new one has twice as many pixels, and the old one still fills the same 400 by 300
    draw(slow, scene, place, 2)
    expect([copies, copiedTo]).toEqual([1, [0, 0, 400, 300]])
  })

  it('loads its code with the first frame that needs it', async () => {
    const redraw = vi.fn()
    const builder = buildWhenNeeded(redraw)
    const scene = [cloudOf(30_000)]
    const drawnBy = () => { builder.begin(new Set(['a'])); return builder.draw(context(), 'a', scene, place as never, 1, colours) }
    expect(drawnBy()).toBe(true)
    expect(drawnBy()).toBe(true)
    expect(texts).toEqual([])
    await vi.waitFor(() => expect(redraw).toHaveBeenCalledTimes(1))
    drawnBy()
    expect(texts[0]).toMatch(/^Drawing: /)
  })

  it('draws at once when that code cannot be loaded', async () => {
    vi.doMock('../../src/render2d/slowly', () => { throw new Error('No connection') })
    const redraw = vi.fn()
    const builder = buildWhenNeeded(redraw)
    const drawnBy = () => builder.draw(context(), 'a', [cloudOf(30_000)], place as never, 1, colours)
    expect(drawnBy()).toBe(true)
    await vi.waitFor(() => expect(redraw).toHaveBeenCalledTimes(1))
    expect(drawnBy()).toBe(false)
    vi.doUnmock('../../src/render2d/slowly')
  })
})
