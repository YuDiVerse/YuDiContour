import { amountOf, isWithinBoard } from './amount'
import { pack, unpack } from './gzip'
import { LIMITS } from './limits'
import type { FilmData } from './film'
import { isScene, type Scene, type SceneObject } from './scene'
import { isTimeline } from './timeline'

/**
 * What the frames of a shared board draw, so that a visitor sees it without Python. The browser of the owner makes
 * it and the browser of the visitor reads it. The owner can be an attacker, so the reader believes nothing.
 *
 * After gzip: the length of the JSON in four bytes, the JSON with the objects, and then their arrays in the same order.
 */

/** An animation, and the moment that a visitor sees first. Without one that is its end. */
export type SharedFilm = FilmData & { moment?: number }
export type Scenes = Readonly<Record<string, Scene | SharedFilm>>

export const isFilm = (drawn: Scene | SharedFilm): drawn is SharedFilm => 'timeline' in drawn
const objectsOf = (drawn: Scene | SharedFilm): Scene => (isFilm(drawn) ? drawn.scene : drawn)

/** For what every board can draw, see `amount.ts`. A million points with a colour for each in 3D take 14.4 MB. */
export const SHARED = {
  /** Compressed. The Worker refuses more. */
  bytes: 16 * 1024 * 1024,
  unpackedBytes: 32 * 1024 * 1024,
  jsonBytes: 4 * 1024 * 1024,
} as const

/**
 * `decimal`: 64 bits for each number of a few points, because a line between two far ends shows a small error in their place when one
 * zooms in. Else 32 bits, measured from the value of its axis that is nearest to 0. So a range far away from
 * 0 stays exact, and so do small values beside huge ones. `direction`: 16 bits for -1 to 1. `count`: the difference to the number before it.
 * `bytes`: as they are.
 */
type Kind = 'decimal' | 'direction' | 'count' | 'bytes'
const ARRAYS: Partial<Record<SceneObject['type'], readonly (readonly [name: string, kind: Kind, isOptional?: true])[]>> = {
  curve: [['points', 'decimal'], ['ends', 'count']],
  area: [['points', 'decimal'], ['ends', 'count']],
  points: [['points', 'decimal'], ['colors', 'bytes', true]],
  arrows: [['points', 'decimal']],
  grid: [['points', 'decimal'], ['ends', 'count'], ['axes', 'bytes']],
  cells: [['colors', 'bytes']],
  mesh: [['positions', 'decimal'], ['normals', 'direction'], ['triangles', 'count']],
}

/** How many numbers there are, how many bytes they need, and where each axis begins. */
type About = [length: number, bytes: number, from?: number[]]
type Packed = Record<string, unknown> & { arrays?: (About | null)[] }

/** The largest number of 32 bits. No screen shows a difference beyond it. */
const LARGEST = 3.4e38
const STEPS = 32767
/** So many points keep all of their digits. */
const FEW = 100

function packDecimals(values: Float64Array, dimension: number): [About, Uint8Array] {
  if (values.length <= FEW * dimension) return [[values.length, values.byteLength], new Uint8Array(values.slice().buffer)]
  const [min, max] = [Array<number>(dimension).fill(Infinity), Array<number>(dimension).fill(-Infinity)]
  for (let index = 0; index < values.length; index++) {
    const axis = index % dimension
    if (values[index] < min[axis]) min[axis] = values[index]
    if (values[index] > max[axis]) max[axis] = values[index]
  }
  const from = min.map((low, axis) => (values.length === 0 || (low <= 0 && max[axis] >= 0) ? 0 : low > 0 ? low : max[axis]))
  const small = Float32Array.from(values, (value, index) => Math.min(LARGEST, Math.max(-LARGEST, value - from[index % dimension])))
  return [[values.length, small.byteLength, from], new Uint8Array(small.buffer)]
}

function packDirections(values: Float64Array): [About, Uint8Array] {
  const small = Int16Array.from(values, value => Math.round(Math.min(1, Math.max(-1, value)) * STEPS))
  return [[values.length, small.byteLength], new Uint8Array(small.buffer)]
}

/** Seven bits in each byte, and the eighth says that there are more. Neighbouring triangles have neighbouring corners, so most need one byte or two. */
function packCounts(values: Uint32Array): [About, Uint8Array] {
  const bytes = new Uint8Array(5 * values.length)
  let [at, last] = [0, 0]
  for (const value of values) {
    const step = value - last
    last = value
    // Below 0 in the odd numbers. Not with `<<`, which has 32 bits
    let rest = step < 0 ? -2 * step - 1 : 2 * step
    while (rest > 127) {
      bytes[at++] = (rest % 128) | 128
      rest = Math.floor(rest / 128)
    }
    bytes[at++] = rest
  }
  return [[values.length, at], bytes.subarray(0, at)]
}

function readDecimals(bytes: Uint8Array<ArrayBuffer>, length: number, from: unknown, dimension: number): Float64Array | null {
  if (length <= FEW * dimension) return bytes.length === 8 * length ? new Float64Array(bytes.slice().buffer) : null
  if (bytes.length !== 4 * length || !Array.isArray(from) || from.length !== dimension || !from.every(Number.isFinite)) return null
  const small = new Float32Array(bytes.slice().buffer)
  return Float64Array.from(small, (value, index) => value + (from as number[])[index % dimension])
}

const readDirections = (bytes: Uint8Array<ArrayBuffer>, length: number) =>
  (bytes.length === 2 * length ? Float64Array.from(new Int16Array(bytes.slice().buffer), value => value / STEPS) : null)

function readCounts(bytes: Uint8Array, length: number): Uint32Array | null {
  const values = new Uint32Array(length)
  let [at, last] = [0, 0]
  for (let index = 0; index < length; index++) {
    let [rest, unit] = [0, 1]
    for (;;) {
      if (at >= bytes.length || unit > 2 ** 35) return null
      const byte = bytes[at++]
      rest += (byte & 127) * unit
      if (byte < 128) break
      unit *= 128
    }
    last += rest % 2 === 1 ? -(rest + 1) / 2 : rest / 2
    if (last < 0 || last > 0xffffffff) return null
    values[index] = last
  }
  return at === bytes.length ? values : null
}

/** Meshes are in space, areas and cells in the plane, and the others say it. */
const dimensionOf = ({ type, dimension }: Record<string, unknown>) => (type === 'mesh' ? 3 : type === 'area' || type === 'cells' ? 2 : dimension as number)

const PACK: Record<Kind, (values: never, dimension: number) => [About, Uint8Array]> = {
  decimal: packDecimals, direction: packDirections, count: packCounts, bytes: (values: Uint8Array) => [[values.length, values.length], values],
}
const READ: Record<Kind, (bytes: Uint8Array<ArrayBuffer>, length: number, from: unknown, dimension: number) => Float64Array | Uint32Array | Uint8Array | null> = {
  decimal: readDecimals, direction: readDirections, count: readCounts, bytes: (bytes, length) => (bytes.length === length ? bytes.slice() : null),
}

/** Null when that is too much for one shared board. */
export async function packScenes(scenes: Scenes): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!isWithinBoard(amountOf(Object.values(scenes).map(objectsOf)))) return null
  const arrays: Uint8Array[] = []
  const packObjects = (scene: Scene) => scene.map((object): Packed => {
    const next: Packed = { ...object }
    const abouts = ARRAYS[object.type]?.map(([name, kind]) => {
      const values = next[name]
      delete next[name]
      if (values === undefined) return null
      const [about, bytes] = PACK[kind](values as never, dimensionOf(next))
      arrays.push(bytes)
      return about
    })
    return abouts ? { ...next, arrays: abouts } : next
  })
  const packed = Object.fromEntries(Object.entries(scenes).map(([id, drawn]) => [id, isFilm(drawn) ? { ...drawn, scene: packObjects(drawn.scene) } : packObjects(drawn)]))
  const json = new TextEncoder().encode(JSON.stringify(packed))
  if (json.length > SHARED.jsonBytes) return null
  const head = new Uint8Array(4)
  new DataView(head.buffer).setUint32(0, json.length)
  const all = new Uint8Array(await new Blob([head, json, ...arrays as Uint8Array<ArrayBuffer>[]]).arrayBuffer())
  if (all.length > SHARED.unpackedBytes) return null
  const bytes = await pack(all)
  return bytes.length > SHARED.bytes ? null : bytes
}

/** Reads what a stranger has shared. Null when anything in it is not as `packScenes` makes it. */
export async function unpackScenes(bytes: Uint8Array<ArrayBuffer>): Promise<Scenes | null> {
  const all = bytes.length > SHARED.bytes ? null : await unpack(bytes, SHARED.unpackedBytes)
  if (!all || all.length < 4) return null
  const end = 4 + new DataView(all.buffer).getUint32(0)
  if (end > all.length || end > 4 + SHARED.jsonBytes) return null
  let data: unknown
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(all.subarray(4, end)))
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null

  let at = end
  const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
  /** Puts the arrays of an object back. False when they are not there. */
  function fill(object: Packed): boolean {
    // A type such as `constructor` must not find what every object has
    const names = typeof object.type === 'string' && Object.hasOwn(ARRAYS, object.type) ? ARRAYS[object.type as SceneObject['type']] : undefined
    const { arrays } = object
    delete object.arrays
    if (!names) return arrays === undefined
    const dimension = dimensionOf(object)
    if (!Array.isArray(arrays) || arrays.length !== names.length || (dimension !== 2 && dimension !== 3)) return false
    return names.every(([name, kind, isOptional], index) => {
      const about: unknown = arrays[index]
      if (about === null) return isOptional === true
      if (!Array.isArray(about)) return false
      const [length, size, from] = about as unknown[]
      // No array has more numbers than bytes, so nobody gets memory for numbers that are not there
      if (!isCount(length) || !isCount(size) || length > size || at + size > all!.length) return false
      const part = all!.subarray(at, at + size)
      at += size
      const values = READ[kind](part, length, from, dimension)
      object[name] = values
      return values !== null
    })
  }

  const scenes: Record<string, Scene | SharedFilm> = {}
  let left: number = LIMITS.objectsPerBoard
  for (const [id, drawn] of Object.entries(data)) {
    const isMoving = typeof drawn === 'object' && drawn !== null && !Array.isArray(drawn)
    const { scene, timeline, moment } = (isMoving ? drawn : { scene: drawn }) as Record<string, unknown>
    if (id in scenes || !Array.isArray(scene) || (left -= scene.length) < 0) return null
    for (const object of scene) if (typeof object !== 'object' || object === null || !fill(object as Packed)) return null
    if (!isScene(scene)) return null
    if (!isMoving) scenes[id] = scene
    else if (isTimeline(timeline, scene) && (moment === undefined || (Number.isFinite(moment) && (moment as number) >= 0))) scenes[id] = { scene, timeline, ...(moment !== undefined && { moment: moment as number }) }
    else return null
  }
  return at === all.length && isWithinBoard(amountOf(Object.values(scenes).map(objectsOf))) ? scenes : null
}
