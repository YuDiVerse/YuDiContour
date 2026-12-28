import * as THREE from 'three'
import { splitColour } from '../core/board/colour'
import type { CurveObject, MeshObject, Scene, SceneObjectOf } from '../core/board/scene'
import { floorCorners } from '../core/board/bounds'
import { SIGNS, type Sign } from '../core/board/sign'
import type { SpaceFrame } from '../core/board/space'
import { apply, type Affine } from '../core/math/affine'
import { coloursByHeight } from '../core/math/heightColours'
import { niceStep, stepValue } from '../core/math/ticks'
import { usualRange } from '../core/math/usualRange'
import { cross, dot, length, type Vec, type Vec3 } from '../core/math/vec'
import type { Colours } from '../render2d/colours'
import type { SpaceGrid } from './bent'
import { arrowMaterial, clearArrow, clearCurve, clearPointMaterial, curveMaterial, floorMaterial, glassCore, glassMaterial, pointMaterial, surfaceMaterial, thinLineMaterial } from './materials'
import { SURFACE_LAYER } from './shadow'

/**
 * The objects of Three.js for what a frame shows. They are made once for each result of the code. The
 * camera does not change them. All vectors of a frame are one object, all its curves are another one,
 * and so on, so a frame needs only a few draw calls.
 *
 * The graphics card has only 32 bits for a number. So positions are kept relative to a point in the
 * middle, and the matrix, which JavaScript calculates with 64 bits, brings them to their place.
 */

/** The opaque surfaces come first by themselves. `clear` are transparent lines, arrows and points. Three.js sorts them from far to near. */
export const ORDER = { shadow: 1, floor: 2, lines: 3, arrows: 4, points: 5, texts: 5.5, glass: 6, clear: 7, glassCore: 8, textsAgain: 9 }

const LINE_WIDTH = 2
const BASIS_WIDTH = 3
/** A surface has at most this many lines of equal height, and at least 40% of them. */
const MOST_LINES = 30

export function matrixOf({ origin: o, basis: [i, j, k] }: Affine<Vec3>): THREE.Matrix4 {
  return new THREE.Matrix4().set(i[0], j[0], k[0], o[0], i[1], j[1], k[1], o[1], i[2], j[2], k[2], o[2], 0, 0, 0, 1)
}

/** Objects do not move by themselves, so their matrix is only set here. */
export function place<T extends THREE.Object3D>(object: T, toWorld: Affine<Vec3>, order = 0): T {
  object.matrixAutoUpdate = false
  object.matrix.copy(matrixOf(toWorld))
  object.matrixWorldNeedsUpdate = true
  object.renderOrder = order
  // What is outside the picture is cut off by the graphics card. The shaders make things larger than the box says
  object.frustumCulled = false
  return object
}

/** `toWorld` for coordinates that are relative to `center`. */
const around = (toWorld: Affine<Vec3>, center: Vec3): Affine<Vec3> => ({ origin: apply(toWorld, center), basis: toWorld.basis })

const inSpace = (point: Vec): Vec3 => [point[0], point[1], point[2] ?? 0]

export function bytesOf(colour: string): [number, number, number, number] {
  const { rgb, alpha } = splitColour(colour)
  return [parseInt(rgb.slice(1, 3), 16), parseInt(rgb.slice(3, 5), 16), parseInt(rgb.slice(5, 7), 16), Math.round(255 * alpha)]
}

const colourAttribute = (bytes: Uint8Array) => new THREE.BufferAttribute(bytes, 4, true)

/** So many points say where the middle is. */
const MIDDLE_SAMPLE = 2000

/**
 * A point in the middle of flat points: half of them are on each side, along each axis. So one point that
 * is far away, as beside a pole, does not take the exact digits from all the others.
 */
function middleOf(all: readonly { points: Float64Array; dimension: 2 | 3 }[]): Vec3 {
  const count = all.reduce((sum, { points, dimension }) => sum + points.length / dimension, 0)
  const step = Math.ceil(count / MIDDLE_SAMPLE)
  return [0, 1, 2].map(axis => {
    const some: number[] = []
    for (const { points, dimension } of all) if (axis < dimension) for (let at = axis; at < points.length; at += step * dimension) some.push(points[at])
    return Float64Array.from(some).sort()[some.length >> 1] ?? 0
  }) as Vec3
}

/** Writes flat points as 32-bit numbers relative to the center. */
function writePoints(points: Float64Array, dimension: 2 | 3, center: Vec3, target: Float32Array, at: number) {
  const [x, y, z] = center
  for (let from = 0; from < points.length; from += dimension, at += 3) {
    target[at] = points[from] - x
    target[at + 1] = points[from + 1] - y
    target[at + 2] = dimension === 3 ? points[from + 2] - z : -z
  }
}

// Lines

const RIBBON = new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)

/** One object for lines through `points`: line `i` goes from point `i` to `i + 1`, with colour `i`, or is a gap without one. */
function lineObject(points: Float32Array, colours: Uint8Array, material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', RIBBON.clone())
  // Every point is the end of one line and the start of the next, so both read the same numbers
  const buffer = new THREE.InstancedInterleavedBuffer(points, 3)
  geometry.setAttribute('start', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
  geometry.setAttribute('end', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
  geometry.setAttribute('colour', new THREE.InstancedBufferAttribute(colours, 4, true))
  geometry.instanceCount = points.length / 3 - 1
  const mesh = new THREE.Mesh(geometry, material)
  // A strip of two triangles for each line
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  return mesh
}

/** Lines with two ends each. */
export function segments(lines: readonly { from: Vec3; to: Vec3; colour: string }[], toWorld: Affine<Vec3>, material: THREE.Material = thinLineMaterial): THREE.Object3D {
  const points = new Float32Array(6 * lines.length)
  const colours = new Uint8Array(4 * (2 * lines.length - 1))
  lines.forEach(({ from, to, colour }, index) => {
    points.set([...from, ...to], 6 * index)
    colours.set(bytesOf(colour), 8 * index)
  })
  return place(lineObject(points, colours, material), toWorld, ORDER.lines)
}

let lastMark = 0

/** Two objects that paint each pixel of transparent things once, see `once` in `materials.ts`. */
function clearObjects(mesh: THREE.Mesh, { depth, paint }: typeof clearCurve, toWorld: Affine<Vec3>): THREE.Object3D[] {
  // The graphics card has 8 bits for it. The picture starts with 0
  const mark = lastMark = (lastMark % 255) + 1
  mesh.material = depth
  const painted = new THREE.Mesh(mesh.geometry, paint)
  painted.onBeforeRender = () => { paint.stencilRef = mark }
  return [mesh, painted].map(one => place(one, toWorld, ORDER.clear))
}

function curves(all: readonly Pick<CurveObject, 'points' | 'dimension' | 'ends' | 'color'>[], toWorld: Affine<Vec3>, isClear: boolean, material = curveMaterial): THREE.Object3D[] {
  const count = all.reduce((sum, { points, dimension }) => sum + points.length / dimension, 0)
  if (count < 2) return []
  const center = middleOf(all)
  const points = new Float32Array(3 * count)
  const colours = new Uint8Array(4 * (count - 1))
  const words = new Uint32Array(colours.buffer)
  let first = 0
  for (const { points: values, dimension, ends, color } of all) {
    writePoints(values, dimension, center, points, 3 * first)
    const [word] = new Uint32Array(Uint8Array.from(bytesOf(color)).buffer)
    words.fill(word, first, first + values.length / dimension)
    // Nothing goes from the end of a part to the start of the next one
    for (const end of ends) if (first + end - 1 < words.length) words[first + end - 1] = 0
    first += values.length / dimension
  }
  const mesh = lineObject(points, colours, material)
  const there = around(toWorld, center)
  return isClear ? clearObjects(mesh, clearCurve, there) : [place(mesh, there, ORDER.lines)]
}

// Arrows

/** Around the arrow and along it, see the shader. The line has 8 sides and the head has 16. */
const ARROW = (() => {
  const points: number[] = []
  const triangles: number[] = []
  const ring = (sides: number, place: number) => {
    const first = points.length / 3
    for (let side = 0; side < sides; side++) points.push(Math.cos((2 * Math.PI * side) / sides), Math.sin((2 * Math.PI * side) / sides), place)
    return first
  }
  const join = (a: number, b: number, sides: number) => {
    for (let side = 0; side < sides; side++) {
      const next = (side + 1) % sides
      triangles.push(a + side, a + next, b + side, b + side, a + next, b + next)
    }
  }
  join(ring(8, 0), ring(8, 1), 8)
  join(ring(16, 2), ring(16, 3), 16)
  const back = ring(16, 4)
  for (let side = 1; side < 15; side++) triangles.push(back, back + side, back + side + 1)
  return { points: new Float32Array(points), triangles }
})()

export interface Arrow { start: Vec3; end: Vec3; colour: string; width: number }

function arrowsOf({ points, dimension, color }: SceneObjectOf<'arrows'>): Arrow[] {
  const at = (index: number): Vec3 => [points[index], points[index + 1], dimension === 3 ? points[index + 2] : 0]
  const list = Array.from({ length: points.length / dimension / 2 }, (_, index): Arrow =>
    ({ start: at(2 * index * dimension), end: at((2 * index + 1) * dimension), colour: color, width: 0.75 * LINE_WIDTH }))
  // An arrow without a length has no direction
  return list.filter(({ start, end }) => start.some((value, axis) => value !== end[axis]))
}

export function arrows(all: readonly Arrow[], toWorld: Affine<Vec3>, isClear = false): THREE.Object3D[] {
  const center = middleOf([{ points: Float64Array.from(all.flatMap(({ start, end }) => [...start, ...end])), dimension: 3 }])
  const relative = (pick: (arrow: Arrow) => Vec3) => Float32Array.from(all.flatMap(arrow => pick(arrow).map((value, axis) => value - center[axis])))
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(ARROW.points, 3))
  geometry.setIndex(ARROW.triangles)
  geometry.setAttribute('start', new THREE.InstancedBufferAttribute(relative(({ start }) => start), 3))
  geometry.setAttribute('end', new THREE.InstancedBufferAttribute(relative(({ end }) => end), 3))
  geometry.setAttribute('colour', new THREE.InstancedBufferAttribute(Uint8Array.from(all.flatMap(({ colour }) => bytesOf(colour))), 4, true))
  geometry.setAttribute('width', new THREE.InstancedBufferAttribute(Float32Array.from(all, ({ width }) => width), 1))
  geometry.instanceCount = all.length
  const mesh = new THREE.Mesh(geometry, arrowMaterial)
  const there = around(toWorld, center)
  return isClear ? clearObjects(mesh, clearArrow, there) : [place(mesh, there, ORDER.arrows)]
}

// Points

interface Dots { points: Float64Array; dimension: 2 | 3; size: number; colour: string; colors?: Uint8Array; sign?: Sign }

export function dots(all: readonly Dots[], toWorld: Affine<Vec3>, isClear = false): THREE.Object3D {
  const count = all.reduce((sum, { points, dimension }) => sum + points.length / dimension, 0)
  const center = middleOf(all)
  const positions = new Float32Array(3 * count)
  const colours = new Uint8Array(4 * count)
  const words = new Uint32Array(colours.buffer)
  const sizes = new Float32Array(count)
  const signs = new Float32Array(count)
  let first = 0
  for (const { points, dimension, size, colour, colors, sign = 'circle' } of all) {
    const next = first + points.length / dimension
    writePoints(points, dimension, center, positions, 3 * first)
    if (colors) colours.set(colors, 4 * first)
    else words.fill(new Uint32Array(Uint8Array.from(bytesOf(colour)).buffer)[0], first, next)
    sizes.fill(size, first, next)
    signs.fill(SIGNS.indexOf(sign), first, next)
    first = next
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('colour', colourAttribute(colours))
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1))
  geometry.setAttribute('sign_', new THREE.BufferAttribute(signs, 1))
  return place(new THREE.Points(geometry, isClear ? clearPointMaterial : pointMaterial), around(toWorld, center), isClear ? ORDER.clear : ORDER.points)
}

// Areas

/** An area in the coordinates of its frame, ready for the graphics card. */
interface Area {
  toWorld: Affine<Vec3>
  positions: Float64Array
  normals: Float64Array
  triangles: Uint32Array
  colours: Uint8Array
  /** The height in steps of the lines on it. Halves have no line. */
  levels: Float32Array
}

const isSeeThrough = ({ color, opacity = 1 }: { color?: string; opacity?: number }) => opacity < 1 || (color !== undefined && splitColour(color).alpha < 1)
const areSeeThrough = ({ colour, colors }: { colour: string; colors?: Uint8Array }) =>
  (colors ? colors.some((value, index) => index % 4 === 3 && value < 255) : isSeeThrough({ color: colour }))

/** Makes objects for the opaque things of a list and others for the transparent ones. */
function inTwo<T>(all: readonly T[], isClear: (one: T) => boolean, make: (some: T[], isClear: boolean) => THREE.Object3D[]): THREE.Object3D[] {
  const [solid, clear] = [all.filter(one => !isClear(one)), all.filter(isClear)]
  return [...solid.length > 0 ? make(solid, false) : [], ...clear.length > 0 ? make(clear, true) : []]
}

function evenColours(colour: string, count: number): Uint8Array {
  const colours = new Uint8Array(4 * count)
  new Uint32Array(colours.buffer).fill(new Uint32Array(Uint8Array.from(bytesOf(colour)).buffer)[0])
  return colours
}

/** The bytes of colours for something of which only a part is there. */
function fainter(colours: Uint8Array, opacity = 1): Uint8Array {
  if (opacity < 1) for (let at = 3; at < colours.length; at += 4) colours[at] = Math.round(colours[at] * opacity)
  return colours
}

/** The lines on a surface are at round heights. */
function levelsOf({ positions, grid }: MeshObject): Float32Array {
  const levels = new Float32Array(positions.length / 3).fill(0.5)
  const [low, high] = usualRange(positions, 2, 3) ?? [0, 0]
  if (!grid || !(high > low)) return levels
  const step = stepValue(niceStep((high - low) / MOST_LINES))
  // Every fifth line is stronger, so whole tens change nothing, and small numbers are exact
  const start = 10 * Math.floor(low / step / 10)
  for (let at = 0; at < levels.length; at++) levels[at] = positions[3 * at + 2] / step - start
  return levels
}

const surfaceArea = (object: MeshObject, toWorld: Affine<Vec3>, heights: readonly string[]): Area => ({
  toWorld, positions: object.positions, normals: object.normals, triangles: object.triangles,
  colours: fainter(object.color === undefined ? coloursByHeight(object.positions, heights) : evenColours(object.color, object.positions.length / 3), object.opacity),
  levels: levelsOf(object),
})

/** Large triangles cannot be sorted among small ones, so each side has this many cells across. */
const SIDE_CELLS = 12

/** The parallelogram or the six sides of a parallelepiped. */
function determinantArea({ origin: start, vectors, color, opacity }: SceneObjectOf<'determinant'>, toWorld: Affine<Vec3>): Area {
  const [a, b, c] = vectors.map(inSpace)
  const sides: [origin: Vec3, u: Vec3, v: Vec3][] = [[[0, 0, 0], a, b]]
  if (c) sides.push([[0, 0, 0], b, c], [[0, 0, 0], c, a], [c, a, b], [a, b, c], [b, c, a])
  const positions: number[] = []
  const normals: number[] = []
  const triangles: number[] = []
  for (const [origin, u, v] of sides) {
    const normal = cross(u, v)
    const size = length(normal) || 1
    const first = positions.length / 3
    for (let row = 0; row <= SIDE_CELLS; row++) {
      for (let column = 0; column <= SIDE_CELLS; column++) {
        for (let axis = 0; axis < 3; axis++) positions.push((start?.[axis] ?? 0) + origin[axis] + (column * u[axis] + row * v[axis]) / SIDE_CELLS)
        normals.push(...normal.map(value => value / size))
        const corner = first + row * (SIDE_CELLS + 1) + column
        if (row < SIDE_CELLS && column < SIDE_CELLS) {
          triangles.push(corner, corner + 1, corner + SIDE_CELLS + 2, corner, corner + SIDE_CELLS + 2, corner + SIDE_CELLS + 1)
        }
      }
    }
  }
  const count = positions.length / 3
  return {
    toWorld, positions: Float64Array.from(positions), normals: Float64Array.from(normals), triangles: Uint32Array.from(triangles),
    colours: fainter(evenColours(color, count), opacity), levels: new Float32Array(count).fill(0.5),
  }
}

/** The edges of the same shape, in the colour of the area but not transparent. */
function determinantEdges({ origin = [0, 0, 0], vectors, color, opacity = 1 }: SceneObjectOf<'determinant'>) {
  const colour = `${splitColour(color).rgb}${opacity < 1 ? Math.round(255 * opacity).toString(16).padStart(2, '0') : ''}`
  const all = vectors.map(inSpace)
  const lines: { from: Vec3; to: Vec3; colour: string }[] = []
  for (let corner = 0; corner < 2 ** all.length; corner++) {
    const from = all.reduce<Vec3>((sum, vector, index) => (corner & (1 << index) ? [sum[0] + vector[0], sum[1] + vector[1], sum[2] + vector[2]] : sum), inSpace(origin))
    all.forEach((vector, index) => {
      if (!(corner & (1 << index))) lines.push({ from, to: [from[0] + vector[0], from[1] + vector[1], from[2] + vector[2]], colour })
    })
  }
  return lines
}

function areaObject({ toWorld, positions, normals, triangles, colours, levels }: Area): THREE.Object3D {
  const center = middleOf([{ points: positions, dimension: 3 }])
  const points = new Float32Array(positions.length)
  writePoints(positions, 3, center, points, 0)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3))
  geometry.setAttribute('colour', colourAttribute(colours))
  geometry.setAttribute('level', new THREE.BufferAttribute(levels, 1))
  geometry.setIndex(new THREE.BufferAttribute(triangles, 1))
  const mesh = place(new THREE.Mesh(geometry, surfaceMaterial), around(toWorld, center))
  mesh.layers.enable(SURFACE_LAYER)
  return mesh
}

/**
 * All transparent areas of a space. What is behind must be painted first, so they are one object, and
 * its triangles are sorted from far to near when the camera moves.
 */
export class Glass {
  readonly object: THREE.Mesh
  /** Only its depth, for the texts. */
  readonly core: THREE.Mesh
  private readonly middles: Float32Array
  private readonly triangles: Uint32Array
  private readonly sorted: THREE.BufferAttribute
  private readonly keys: Uint16Array
  private readonly starts = new Uint32Array(65537)

  constructor(areas: readonly Area[]) {
    const count = areas.reduce((sum, { positions }) => sum + positions.length, 0)
    const inWorld = new Float64Array(count)
    const normals = new Float32Array(count)
    const colours = new Uint8Array((4 * count) / 3)
    const levels = new Float32Array(count / 3)
    this.triangles = new Uint32Array(areas.reduce((sum, { triangles }) => sum + triangles.length, 0))
    let [first, next] = [0, 0]
    for (const { toWorld: { origin: o, basis: [i, j, k] }, positions, normals: n, triangles, colours: paint, levels: heights } of areas) {
      // Base vectors that are not at right angles turn a normal in another way than a point
      const [ni, nj, nk] = [cross(j, k), cross(k, i), cross(i, j)]
      for (let at = 0; at < positions.length; at += 3) {
        for (let axis = 0; axis < 3; axis++) {
          inWorld[first + at + axis] = o[axis] + positions[at] * i[axis] + positions[at + 1] * j[axis] + positions[at + 2] * k[axis]
          normals[first + at + axis] = n[at] * ni[axis] + n[at + 1] * nj[axis] + n[at + 2] * nk[axis]
        }
        const size = Math.hypot(normals[first + at], normals[first + at + 1], normals[first + at + 2]) || 1
        for (let axis = 0; axis < 3; axis++) normals[first + at + axis] /= size
      }
      colours.set(paint, (4 * first) / 3)
      levels.set(heights, first / 3)
      for (let at = 0; at < triangles.length; at++) this.triangles[next + at] = triangles[at] + first / 3
      first += positions.length
      next += triangles.length
    }
    const center = middleOf([{ points: inWorld, dimension: 3 }])
    const points = new Float32Array(count)
    writePoints(inWorld, 3, center, points, 0)
    this.middles = new Float32Array(this.triangles.length)
    for (let at = 0; at < this.triangles.length; at += 3) {
      const [a, b, c] = [3 * this.triangles[at], 3 * this.triangles[at + 1], 3 * this.triangles[at + 2]]
      for (let axis = 0; axis < 3; axis++) this.middles[at + axis] = (points[a + axis] + points[b + axis] + points[c + axis]) / 3
    }
    this.keys = new Uint16Array(this.triangles.length / 3)

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geometry.setAttribute('colour', colourAttribute(colours))
    geometry.setAttribute('level', new THREE.BufferAttribute(levels, 1))
    this.sorted = new THREE.BufferAttribute(this.triangles.slice(), 1).setUsage(THREE.DynamicDrawUsage)
    geometry.setIndex(this.sorted)
    this.object = place(new THREE.Mesh(geometry, glassMaterial), { origin: center, basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, ORDER.glass)
    this.core = place(new THREE.Mesh(geometry, glassCore), { origin: center, basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, ORDER.glassCore)
  }

  /** Sorts from far to near, seen along `back`, which points to the viewer. Counting takes one step for each triangle. */
  sort(back: Vec3) {
    const { middles, triangles, keys, starts } = this
    const target = this.sorted.array as Uint32Array
    let [least, most] = [Infinity, -Infinity]
    const depth = (at: number) => middles[at] * back[0] + middles[at + 1] * back[1] + middles[at + 2] * back[2]
    for (let at = 0; at < middles.length; at += 3) {
      const value = depth(at)
      if (value < least) least = value
      if (value > most) most = value
    }
    const scale = most > least ? 65535 / (most - least) : 0
    starts.fill(0)
    for (let index = 0; index < keys.length; index++) {
      const key = ((depth(3 * index) - least) * scale) | 0
      keys[index] = key
      starts[key + 1]++
    }
    for (let key = 0; key < 65536; key++) starts[key + 1] += starts[key]
    for (let index = 0; index < keys.length; index++) {
      const at = 3 * starts[keys[index]]++
      target[at] = triangles[3 * index]
      target[at + 1] = triangles[3 * index + 1]
      target[at + 2] = triangles[3 * index + 2]
    }
    this.sorted.needsUpdate = true
  }
}

// Frames

/** What the code of a frame drew. The transparent areas are apart, because they are sorted together with those of other frames. */
export function sceneObjects(scene: Scene, toWorld: Affine<Vec3>, { heights }: Pick<Colours, 'heights'>): { objects: THREE.Object3D[]; glass: Area[] } {
  const all = <T extends Scene[number]['type']>(type: T) => scene.filter((object): object is SceneObjectOf<T> => object.type === type)
  const objects: THREE.Object3D[] = []
  const [vectors, lines, determinants] = [all('vector'), all('curve'), all('determinant')]

  const areas = [
    ...all('mesh').filter(({ triangles }) => triangles.length > 0).map(object => ({ isGlass: isSeeThrough(object), area: surfaceArea(object, toWorld, heights) })),
    ...determinants.map(object => ({ isGlass: isSeeThrough(object), area: determinantArea(object, toWorld) })),
  ]
  for (const { isGlass, area } of areas) if (!isGlass) objects.push(areaObject(area))
  objects.push(...inTwo(lines, isSeeThrough, (some, isClear) => curves(some, toWorld, isClear)))
  if (determinants.length > 0) objects.push(segments(determinants.flatMap(determinantEdges), toWorld))

  const hasLength = ({ start, end }: SceneObjectOf<'vector'>) => inSpace(start).some((value, axis) => value !== inSpace(end)[axis])
  const long = vectors.filter(hasLength).map(({ start, end, color }): Arrow => ({ start: inSpace(start), end: inSpace(end), colour: color, width: LINE_WIDTH }))
  for (const many of all('arrows')) long.push(...arrowsOf(many))
  objects.push(...inTwo(long, areSeeThrough, (some, isClear) => arrows(some, toWorld, isClear)))

  const single = [
    ...all('points').map(({ points, dimension, size, color, colors, sign }) => ({ points, dimension, size, colour: color, colors, sign })),
    // A vector without a length, and a part of a curve that is only a point
    ...vectors.filter(vector => !hasLength(vector)).map(({ start, color }) => ({ points: Float64Array.from(inSpace(start)), dimension: 3 as const, size: 2.5 * LINE_WIDTH, colour: color })),
    ...lines.flatMap(curve => [...curve.ends].flatMap((end, part) => (end - (part > 0 ? curve.ends[part - 1] : 0) === 1
      ? [{ points: curve.points.slice((end - 1) * curve.dimension, end * curve.dimension), dimension: curve.dimension, size: 3 * LINE_WIDTH, colour: curve.color }]
      : []))),
  ].filter(({ points }) => points.length > 0)
  objects.push(...inTwo<Dots>(single, areSeeThrough, (some, isClear) => [dots(some, toWorld, isClear)]))
  return { objects, glass: areas.filter(({ isGlass }) => isGlass).map(({ area }) => area) }
}

export type { Area }

/** How strong the lines of a mapping are, as the end of a colour. */
const LINES_STRENGTH = 'cc'

const UNITS: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]

/** The base vectors, and for a frame inside another one also its floor and axes. */
export function frameObjects(one: SpaceFrame, colours: Colours, level: number, isSelected: boolean, look: SpaceGrid): THREE.Object3D[] {
  const { frame, parent, toWorld } = one
  const axes = [colours.baseI, colours.baseJ, colours.baseK]
  const objects: THREE.Object3D[] = []
  const long = UNITS.map((end, axis): Arrow => ({ start: [0, 0, 0], end, colour: axes[axis], width: BASIS_WIDTH })).filter((_, axis) => length(toWorld.basis[axis]) > 0)
  const border = isSelected ? colours.primary : colours.levels[level % colours.levels.length]
  const isLines = look.kind === 'lines'
  // On axes that are not those of the base vectors, the vectors would only be in the way
  if (long.length > 0 && (!isLines || frame.showsBasis)) objects.push(...arrows(long, toWorld))
  if (isLines && look.grid) objects.push(...curves([{ ...look.grid, color: `${splitColour(parent ? border : colours.grid).rgb}${LINES_STRENGTH}` }], toWorld, false, thinLineMaterial))
  if (!parent) return objects

  const corners = floorCorners(one)
  const size = corners[2][0]
  objects.push(segments([
    ...corners.map((from, index) => ({ from, to: corners[(index + 1) % 4], colour: border })),
    ...(isLines ? [] : UNITS).map((unit, axis) => ({ from: unit.map(value => (axis === 2 ? 0 : -size * value)) as Vec3, to: unit.map(value => size * value) as Vec3, colour: `${axes[axis]}90` })),
  ], toWorld, isSelected ? curveMaterial : thinLineMaterial))
  if (isLines) return objects
  const floor = floorObject(border)
  setFloor(floor, { toWorld, center: [0, 0, 0], u: [size, 0, 0], v: [0, size, 0], step: frame.gridStep, isRound: look.kind === 'round' })
  objects.push(floor)
  return objects
}

/** Which part of the plane a floor shows, and how. */
export interface FloorPlace {
  toWorld: Affine<Vec3>
  center: Vec3
  /** From the center to the borders, each along one base vector. */
  u: Vec3
  v: Vec3
  step: number
  /** Without an end the lines fade out to the border. `weak` is the strength of the lines between every tenth one. */
  endless?: { weak: number }
  /** Circles and rays instead of squares. */
  isRound?: boolean
}

const FLOOR_STRENGTH = 0.8

type Floor = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>

export function floorObject(colour: string): Floor {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), floorMaterial)
  const [red, green, blue] = bytesOf(colour)
  const own = { start: new THREE.Vector2(), size: new THREE.Vector2(), colour: new THREE.Vector4(red / 255, green / 255, blue / 255, FLOOR_STRENGTH), weak: 1, isEndless: 0, isRound: 0 }
  floor.userData = own
  // All floors share one material, so each one sets its numbers right before it is drawn
  floor.onBeforeRender = () => {
    const { uniforms } = floorMaterial
    uniforms.start.value.copy(own.start)
    uniforms.size.value.copy(own.size)
    uniforms.colour.value.copy(own.colour)
    uniforms.weak.value = own.weak
    uniforms.isEndless.value = own.isEndless
    uniforms.isRound.value = own.isRound
    floorMaterial.uniformsNeedUpdate = true
  }
  return floor
}

export function setFloor(floor: Floor, { toWorld, center, u, v, step, endless, isRound = false }: FloorPlace): void {
  const turned = (vector: Vec3): Vec3 => [0, 1, 2].map(axis => toWorld.basis.reduce((sum, base, index) => sum + base[axis] * vector[index], 0)) as Vec3
  const [first, second] = [turned(u), turned(v)]
  place(floor, { origin: apply(toWorld, center), basis: [first, second, cross(first, second)] }, ORDER.floor)
  const along = (vector: Vec3) => {
    const size = length(vector)
    const middle = dot(center, vector) / size / step
    // Every tenth line is stronger, so whole hundreds change nothing. Circles have to know where zero is
    return { start: isRound ? middle : middle - 100 * Math.floor(middle / 100), size: size / step }
  }
  const [x, y] = [along(u), along(v)]
  floor.userData.start.set(x.start, y.start)
  floor.userData.size.set(x.size, y.size)
  floor.userData.weak = endless?.weak ?? 1
  floor.userData.isEndless = endless ? 1 : 0
  floor.userData.isRound = isRound ? 1 : 0
}

/** Frees the memory of the graphics card. The materials stay, because everything shares them. */
export function free(object: THREE.Object3D): void {
  object.traverse(one => {
    if (one instanceof THREE.Mesh || one instanceof THREE.Points) one.geometry.dispose()
  })
  object.removeFromParent()
}
