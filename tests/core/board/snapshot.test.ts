import { describe, expect, it } from 'vitest'
import type { FilmData } from '../../../src/core/board/film'
import { pack, unpack } from '../../../src/core/board/gzip'
import { joinParts, splitParts } from '../../../src/core/board/parts'
import type { Scene, SceneObject } from '../../../src/core/board/scene'
import { packScenes, SHARED, unpackScenes } from '../../../src/core/board/snapshot'
import type { Way } from '../../../src/core/board/timeline'

/** What visitors of a shared board see. The reader must survive everything that a stranger can send. */

const curve = (points: number[], ends = [points.length / 2]): SceneObject =>
  ({ type: 'curve', source: 'plot', color: '#ff0000', line: 3, dimension: 2, points: Float64Array.from(points), ends: Uint32Array.from(ends) })
const there = async (scene: Scene) => {
  const bytes = await packScenes({ one: scene })
  return (await unpackScenes(bytes!))?.one as Scene | undefined
}

describe('a scene that is shared', () => {
  it('comes back with every type of object', async () => {
    const scene: Scene = [
      { type: 'vector', color: '#00ff00', start: [0, 0], end: [2, 3], line: 1 },
      { type: 'determinant', color: '#00ff0080', dimension: 2, vectors: [[1, 0], [0, 1]], determinant: 1 },
      { type: 'formula', formula: '\\frac{1}{2}', position: [1, 2], size: 20 },
      { type: 'points', color: '#0000ff', dimension: 3, points: Float64Array.of(0, 0.5, 1, -1, 2, 4), size: 6 },
      { type: 'arrows', color: '#0000ff', dimension: 2, points: Float64Array.of(0, 0, 1, 1), about: 'A field' },
      { type: 'area', color: '#0000ff', points: Float64Array.of(0, 0, 1, 0, 0, 1), ends: Uint32Array.of(3) },
      { type: 'grid', dimension: 2, points: Float64Array.of(0, 0, 1, 1, 0, 2, 2, 0), ends: Uint32Array.of(2, 4), axes: Uint8Array.of(0, 1), labels: [{ text: '2π', at: [1, 1], axis: 1 }] },
      curve([0, 0, 0.5, 0.25, 1, 1, 3, 9, 4, 16], [3, 5]),
      { type: 'mesh', source: 'plot_surface', grid: true, positions: Float64Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), normals: Float64Array.of(0, 0, 1, 0, 0, 1, 0, 0, -1), triangles: Uint32Array.of(2, 0, 1) },
    ]
    expect(await there(scene)).toEqual(scene)
    expect(await unpackScenes((await packScenes({}))!)).toEqual({})
  })

  it('keeps every digit of a line between two far ends', async () => {
    const scene = [curve([-1e5 / 3, -1e5 / 7, 1e5 / 3 + 1, 1e5 / 7 + 1])]
    expect(await there(scene)).toEqual(scene)
  })

  it('stays exact far away from 0, and near 0 beside huge numbers', async () => {
    // Many points have 32 bits for each number
    const long = (points: number[]) => curve([...points, ...Array.from({ length: 300 }, (_, index) => points[2 + (index % 2)])])
    const [object] = (await there([long([1e9, 1e9 + 0.001, 1e9 + 1, 1e9 + 2]), long([0, 1e-3, 5, 1e30])]))!
    const { points } = object as { points: Float64Array }
    expect(points[2] - points[0]).toBe(1)
    const [, wide] = (await there([long([1, 1, 2, 2]), long([-3, 1e-3, 5, 1e30])]))!
    expect((wide as { points: Float64Array }).points[1]).toBeCloseTo(1e-3, 9)
    // Beyond what 32 bits can say it stays a number
    const [far] = (await there([long([0, -1e300, 1, 1e300])]))!
    expect([...(far as { points: Float64Array }).points].every(Number.isFinite)).toBe(true)
  })

  it('keeps corners in any order, up to the largest number of points', async () => {
    const count = 200_000
    const triangles = Uint32Array.from({ length: 3000 }, (_, index) => (index * 7919 * 104729) % count)
    const [mesh] = (await there([{ type: 'mesh', source: 'drawn', grid: false, positions: new Float64Array(3 * count), normals: new Float64Array(3 * count), triangles }]))!
    expect((mesh as { triangles: Uint32Array }).triangles).toEqual(triangles)
  })

  it('is refused when all frames together are too much', async () => {
    const half = new Float64Array(3 * 400_000)
    const surface: Scene = [{ type: 'mesh', source: 'drawn', grid: false, positions: half, normals: half, triangles: Uint32Array.of(0, 1, 2) }]
    expect(await packScenes({ a: surface, b: surface })).not.toBeNull()
    expect(await packScenes({ a: surface, b: surface, c: surface })).toBeNull()
    const texts: Scene = Array.from({ length: 9 }, () => ({ type: 'formula', formula: 'x'.repeat(4000), position: [0, 0] }))
    expect(await packScenes({ a: texts })).not.toBeNull()
    expect(await packScenes({ a: texts, b: texts })).toBeNull()
  })

  it('holds the largest picture that a board can have', async () => {
    // Random numbers cannot be compressed, so nothing is larger
    let seed = 1
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const cloud = (): Scene => [{
      type: 'points', color: '#000000', dimension: 3, size: 4, points: Float64Array.from({ length: 3 * 500_000 }, random), colors: Uint8Array.from({ length: 4 * 500_000 }, () => 256 * random()),
    }]
    const bytes = await packScenes({ a: cloud(), b: cloud() })
    expect(bytes!.length).toBeLessThan(SHARED.bytes)
    expect((await unpackScenes(bytes!))!.b).toHaveLength(1)
  }, 30_000)
})

describe('an animation that is shared', () => {
  const way: Way = { from: 0, ease: 'smooth', turn: { angle: 1, axis: [0, 0, 1], center: [0, 0, 0], by: [0, 0, 0] } }
  const film: FilmData = {
    scene: [curve([0, 0, 1, 1]), curve([0, 0, 1, 2])],
    timeline: { length: 2, steps: [{ from: 0, to: 2, line: 4 }], tracks: [[{ at: 0, object: 0 }, { at: 2, object: 1, color: '#00ff00', opacity: 0.5, way }]] },
  }

  it('comes back with its timeline and the moment that was chosen', async () => {
    expect(await unpackScenes((await packScenes({ one: film, two: { ...film, moment: 1.5 } }))!)).toEqual({ one: film, two: { ...film, moment: 1.5 } })
  })

  it('counts everything that is there at any moment', async () => {
    const half = new Float64Array(3 * 600_000)
    const surface: Scene[number] = { type: 'mesh', source: 'drawn', grid: false, positions: half, normals: half, triangles: Uint32Array.of(0, 1, 2) }
    expect(await packScenes({ one: { ...film, scene: [surface, surface] } })).toBeNull()
  })

  it.each([
    ['a timeline that is none', { timeline: { length: 2, steps: [], tracks: [[{ at: 0, object: 7 }]] } }], ['no timeline', { timeline: undefined }],
    ['a moment that is no number', { moment: '1' }], ['a moment before the start', { moment: -1 }],
  ])('is refused with %s', async (_, change) => {
    expect(await unpackScenes((await packScenes({ one: { ...film, ...change } as unknown as Scene }))!)).toBeNull()
  })
})

describe('a file of an attacker', () => {
  /** As the format says, with any content. */
  async function file(json: unknown, arrays: Uint8Array = new Uint8Array()) {
    const text = new TextEncoder().encode(typeof json === 'string' ? json : JSON.stringify(json))
    const all = new Uint8Array(4 + text.length + arrays.length)
    new DataView(all.buffer).setUint32(0, text.length)
    all.set(text, 4)
    all.set(arrays, 4 + text.length)
    return pack(all)
  }
  const line = (change: object) => ({ type: 'curve', source: 'plot', color: '#ff0000', dimension: 2, arrays: [[4, 32], [1, 1]], ...change })
  const good = new Uint8Array(33)
  good[32] = 4

  it('is read when it is right, so that the cases below fail for their own reason', async () => {
    expect(await unpackScenes(await file({ one: [line({})] }, good))).toMatchObject({ one: [{ type: 'curve' }] })
  })

  it.each([
    ['no scenes', []], ['null', null], ['broken JSON', '{'], ['a scene that is no list', { one: {} }], ['an object that is null', { one: [null] }],
    ['an unknown type', { one: [{ type: 'script', color: '#ff0000' }] }],
    ['a type from the prototype', { one: [{ type: 'constructor', color: '#ff0000' }] }],
    ['a frame named __proto__', '{"__proto__":[]}'], ['a frame named constructor', { constructor: [] }],
    ['no arrays', { one: [line({ arrays: undefined })] }], ['arrays that are no list', { one: [line({ arrays: 'xx' })] }],
    ['too few arrays', { one: [line({ arrays: [[4, 32]] })] }],
    ['more numbers than bytes', { one: [line({ arrays: [[4e9, 32], [1, 1]] })] }],
    ['numbers below zero', { one: [line({ arrays: [[-4, 32], [1, 1]] })] }],
    ['a type that every object has', { one: [{ type: 'constructor', dimension: 2, arrays: [[0, 0]] }] }],
    ['a wrong dimension', { one: [line({ dimension: 1e9 })] }],
    ['a colour that is a script', { one: [line({ color: 'red;background:url(//evil)' })] }],
    ['arrays for a vector', { one: [{ type: 'vector', color: '#ff0000', start: [0, 0], end: [1, 1], arrays: [] }] }],
    ['a huge formula', { one: [{ type: 'formula', formula: 'x'.repeat(5001), position: [0, 0] }] }],
  ])('is refused with %s', async (_, json) => {
    expect(await unpackScenes(await file(json, good))).toBeNull()
  })

  it('is refused when many points begin at something that is no number', async () => {
    const manyPoints = (from: unknown) => file({ one: [line({ arrays: [[400, 1600, from], [1, 2]] })] }, Uint8Array.from({ length: 1602 }, (_, at) => [0x90, 0x03][at - 1600] ?? 0))
    expect(await unpackScenes(await manyPoints([0, 0]))).not.toBeNull()
    for (const from of [undefined, ['0', null], [0], [0, null]]) expect(await unpackScenes(await manyPoints(from))).toBeNull()
  })

  it('is refused when bytes are missing or left over, or a corner does not exist', async () => {
    expect(await unpackScenes(await file({ one: [line({})] }, good.subarray(0, 32)))).toBeNull()
    expect(await unpackScenes(await file({ one: [line({})] }, new Uint8Array(34)))).toBeNull()
    const outside = good.slice()
    outside[32] = 100
    expect(await unpackScenes(await file({ one: [line({})] }, outside))).toBeNull()
    // A number that never ends
    expect(await unpackScenes(await file({ one: [line({ arrays: [[4, 32], [1, 12]] })] }, new Uint8Array(44).fill(255)))).toBeNull()
  })

  it('is refused when it is not gzip, cut off, or grows beyond the limit', async () => {
    expect(await unpackScenes(new Uint8Array(100))).toBeNull()
    expect(await unpackScenes((await packScenes({ one: [curve([0, 0, 1, 1])] }))!.slice(0, 40))).toBeNull()
    const bomb = await pack(new Uint8Array(SHARED.unpackedBytes + 1))
    expect(bomb.length).toBeLessThan(100_000)
    expect(await unpack(bomb, SHARED.unpackedBytes)).toBeNull()
    expect(await unpackScenes(bomb)).toBeNull()
  })

  it('cannot have more objects than one shared board may', async () => {
    const many = Array.from({ length: 1500 }, () => ({ type: 'vector', color: '#ff0000', start: [0, 0], end: [1, 1] }))
    expect(await unpackScenes(await file({ a: many, b: many }))).not.toBeNull()
    expect(await unpackScenes(await file({ a: many, b: many, c: many }))).toBeNull()
  })
})

describe('several files as one', () => {
  it('come back as they were, also empty ones', () => {
    const parts = [Uint8Array.of(1, 2, 3), new Uint8Array(), Uint8Array.of(4)]
    expect(splitParts(joinParts(parts), 3)?.map(part => [...part])).toEqual([[1, 2, 3], [], [4]])
  })

  it('are refused when a length is too large', () => {
    expect(splitParts(Uint8Array.of(0, 0, 0, 9, 1), 2)).toBeNull()
    expect(splitParts(Uint8Array.of(255, 255, 255, 255, 1), 2)).toBeNull()
    expect(splitParts(Uint8Array.of(0, 0), 2)).toBeNull()
  })
})
