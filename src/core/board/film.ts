import { alignLines, type Aligned } from '../math/morph'
import { firstPart, type Lines } from '../math/lines'
import { mixColours, type Rgba } from '../math/mixColours'
import { applyToDirection } from '../math/affine'
import { atPlace, isInPlane, placeBetween, pointsAtPlace, STAYS, type Place } from '../math/place'
import { length, mix, type Vec, type Vec3 } from '../math/vec'
import type { Names } from '../text/changing'
import type { Mark, ShownMark } from '../text/marks'
import { fainter, mixedColour, rgbaOf, splitColour } from './colour'
import { eased } from './ease'
import type { ShownCoordinates } from './coordinates'
import { cameraWithout, coordinatesAt, frameAt, glanceAt, gridAt, viewWith, viewWithout } from './frameFilm'
import type { ShownFrame } from './moved'
import { isText, type FormulaObject, type IntoFormula, type AreaObject, type CellsObject, type CurveObject, type DeterminantObject, type MeshObject, type PointsObject, type Scene, type SceneObject, type TextObject, type VectorObject } from './scene'
import type { Camera, Frame, View } from './schema'
import { shapeBetween, type Outlines } from './shapes'
import type { UpAxis } from './space'
import { USUAL_SIZE } from './text'
import type { State, Timeline, Way } from './timeline'

/**
 * The picture of an animation at a moment. It only depends on the moment, so it is the same forwards, backwards and
 * after a jump. Python has nothing to do with it.
 */
export interface FilmData {
  /** Everything that is there at any moment. */
  scene: Scene
  timeline: Timeline
}

/** What a picture depends on besides the moment. */
export interface Sight {
  /** That of a text that has none, which depends on the theme. */
  textColour?: string
  /** For a formula that turns into something else. */
  outlines?: Outlines
}

/** It brings its own functions, so that a board without an animation does not have to load this file. */
export interface Film extends FilmData {
  /** The picture at a moment, see `pictureAt`. */
  at(time: number, sight?: Sight): Scene
  /** The same film with finer curves. */
  withScene(scene: Scene): Film
  /** The same film as it is at its end, whatever the moment is. */
  resting(): Film
  /** The film itself, for one that rests. */
  awake?(): Film
  /** For a film that moves its frame or how one looks at it. */
  frame?: {
    at(time: number, frame: Frame, up: UpAxis): ShownFrame
    /** How the user looks at the frame when the screen shows this at the moment. */
    viewBehind(time: number, view: View, limits?: readonly [number, number]): View
    cameraBehind(time: number, camera: Camera, frame: Frame, up: UpAxis): Camera
    /** What its numbers mean at the moment. The same object for the same moment. */
    coordinates(time: number, given: ShownCoordinates): ShownCoordinates
    /** The view on the screen, when the user has this one. */
    viewFrom(time: number, view: View, limits?: readonly [number, number]): View
  }
}

/** The end of a film at every moment. */
function restingFilm(film: Film): Film {
  const { frame } = film
  return {
    ...film, at: (_, sight) => film.at(Infinity, sight), withScene: next => restingFilm(film.withScene(next)), awake: () => film,
    ...(frame && {
      frame: {
        at: (_, given, up) => frame.at(Infinity, given, up), coordinates: (_, given) => frame.coordinates(Infinity, given),
        viewFrom: (_, view, limits) => frame.viewFrom(Infinity, view, limits), viewBehind: (_, view, limits) => frame.viewBehind(Infinity, view, limits),
        cameraBehind: (_, camera, given, up) => frame.cameraBehind(Infinity, camera, given, up),
      },
    }),
  }
}

export function createFilm({ scene, timeline }: FilmData): Film {
  const { frame, length } = timeline
  const film: Film = { scene, timeline, at: (time, sight) => pictureAt(film, time, sight), withScene: next => createFilm({ scene: next, timeline }), resting: () => restingFilm(film) }
  if (frame) {
    const last = new WeakMap<ShownCoordinates, { time: number; found: ShownCoordinates }>()
    const coordinates = (time: number, given: ShownCoordinates): ShownCoordinates => {
      if (!frame.bend) return given
      let one = last.get(given)
      if (one?.time !== time) last.set(given, one = { time, found: coordinatesAt(frame.bend, Math.min(length, time), given) })
      return one.found
    }
    const glance = (time: number) => glanceAt(frame.look, Math.min(length, time))
    film.frame = {
      at: (time, given, up) => ({ ...frameAt(frame, Math.min(length, time), given, up), ...(given.coordinates && { coordinates: coordinates(time, given.coordinates) }) }),
      coordinates,
      viewFrom: (time, view, limits) => viewWith(view, glance(time), limits),
      viewBehind: (time, view, limits) => viewWithout(view, glance(time), limits),
      cameraBehind: (time, camera, { basis }, up) => cameraWithout(camera, basis, glance(time), up),
    }
  }
  return film
}

type Look = Pick<State, 'color' | 'opacity'>

/** Something that is never seen. */
const NOTHING = 1e-3

/** What was found out about a film and is needed again for the next picture. */
interface Memory {
  /** For each object: its track when it is the first one of it, null when a track shows it later, and undefined when it is always there. */
  plan: (readonly State[] | null | undefined)[]
  /** How the object of a state looks. */
  states: Map<State, SceneObject>
  /** The same while nothing happens to it. */
  resting: Map<State, readonly SceneObject[]>
  /** The same objects with the mark that they stay where they are. */
  kept: WeakMap<SceneObject, SceneObject>
  isKept: ReadonlySet<number>
}

const memories = new WeakMap<FilmData, Memory>()

function memoryOf(film: FilmData): Memory {
  let memory = memories.get(film)
  if (!memory) {
    const plan = Array<readonly State[] | null | undefined>(film.scene.length).fill(undefined)
    for (const track of film.timeline.tracks) for (const { object } of track) plan[object] = null
    for (const grid of film.timeline.frame?.bend?.grids ?? []) plan[grid] = null
    for (const track of film.timeline.tracks) plan[track[0].object] = track
    memories.set(film, memory = { plan, states: new Map(), resting: new Map(), kept: new WeakMap(), isKept: new Set(film.timeline.frame?.kept) })
  }
  return memory
}

/** The last state that began before this moment or at it, or -1. */
function stateBefore(track: readonly State[], time: number): number {
  let [low, high] = [-1, track.length - 1]
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (track[middle].at <= time) low = middle
    else high = middle - 1
  }
  return low
}

/**
 * The picture at a moment, in seconds.
 * What does not change at the moment is the same object as before, so nothing of it has to be made again.
 */
export function pictureAt(film: FilmData, time: number, { textColour = '#808080', outlines }: Sight = {}): Scene {
  const at = Math.min(film.timeline.length, Math.max(0, time))
  const { plan, isKept, kept } = memoryOf(film)
  const keep = (object: SceneObject): SceneObject => {
    if (object.type === 'grid') return object
    let found = kept.get(object)
    if (!found) kept.set(object, found = { ...object, isKept: true })
    return found
  }
  const { bend } = film.timeline.frame ?? {}
  const grid = bend && gridAt(bend, at, film.scene)
  const shown = film.scene.flatMap((object, index): readonly SceneObject[] => {
    const track = plan[index]
    if (track === null) return []
    const shown = track ? partOf(film, track, at, textColour, outlines) : [object]
    return isKept.has(index) ? shown.map(keep) : shown
  })
  return grid ? [...shown, grid] : shown
}

function partOf(film: FilmData, track: readonly State[], time: number, textColour: string, outlines: Outlines | undefined): readonly SceneObject[] {
  const index = stateBefore(track, time)
  if (index < 0) return []
  const [before, after] = [track[index], track[index + 1] as State | undefined]
  const way = after?.way
  if (!after || !way || time <= way.from) return restingAt(film, track, index)
  const part = eased((time - way.from) / (after.at - way.from), way.ease)
  if (way.isWritten && before.object === after.object) return writtenTo(stateOf(film, after), part)
  if (before.object !== after.object) {
    const [a, b] = [stateOf(film, before), stateOf(film, after)]
    const found = before.opacity === 0 || after.opacity === 0 ? null : between(a, b, part, textColour, way, outlines)
    return (found ?? (way.isCut ? [part < 0.5 ? a : b] : [...faded(a, 1 - part), ...faded(b, part)])).filter(isSeen)
  }
  const object = film.scene[before.object]
  const place = before.place || after.place ? placeBetween(before.place ?? STAYS, after.place ?? STAYS, part, way.turn) : undefined
  const marks = marksBetween(before.marks, after.marks, part)
  return mixedLook(place ? placed(object, place) : object, before, after, part, textColour).filter(isSeen).map(one => withMarks(one, marks))
}

/** What is invisible is not in the picture, so nobody can hear or touch it either. */
const isSeen = (object: SceneObject) => opacityOf(object) > NOTHING

function opacityOf(object: SceneObject): number {
  if (isText(object)) return object.opacity ?? 1
  if (object.type === 'mesh' || object.type === 'determinant') return object.opacity ?? 1
  return 'color' in object && object.color !== undefined && !('colors' in object) ? splitColour(object.color).alpha : 1
}

function restingAt(film: FilmData, track: readonly State[], index: number): readonly SceneObject[] {
  const state = track[index]
  const { resting } = memoryOf(film)
  let found = resting.get(state)
  if (!found) {
    found = state.opacity !== undefined && state.opacity <= NOTHING ? [] : [stateOf(film, state)]
    // Its place is not the one that the code says
    if (state.place || track.slice(0, index).some(({ object }) => object !== state.object)) found = found.map(one => ({ ...one, isPlayed: true as const, firstLine: film.scene[track[0].object].line }))
    resting.set(state, found)
  }
  return found
}

/** An object as it is in a state. */
function stateOf(film: FilmData, state: State): SceneObject {
  const { states } = memoryOf(film)
  let found = states.get(state)
  if (!found) {
    const object = film.scene[state.object]
    found = withMarks(coloured(state.place ? placed(object, state.place) : object, state.color, state.opacity ?? 1), state.marks)
    states.set(state, found)
  }
  return found
}

// Places

const sizeOf = ({ basis: [i] }: Place) => length(i)

/** An object that was moved, turned and made larger. */
export function placed(object: SceneObject, place: Place): SceneObject {
  switch (object.type) {
    case 'vector': {
      const isFlat = object.start.length === 2 && isInPlane(place)
      return { ...object, start: atPlace(place, object.start, isFlat), end: atPlace(place, object.end, isFlat) }
    }
    case 'determinant': {
      // A volume, or an area in the plane, which cannot leave it
      const isFlat = object.dimension === 2
      const zero: Vec = isFlat ? [0, 0] : [0, 0, 0]
      const vectors = object.vectors.map(([x, y, z]): Vec => {
        const [u, v, w] = applyToDirection(place, [x, y, z ?? 0])
        return isFlat ? [u, v] : [u, v, w]
      })
      return { ...object, origin: atPlace(place, object.origin ?? zero, isFlat), vectors, determinant: object.determinant * sizeOf(place) ** object.dimension }
    }
    case 'formula': case 'text': return placedText(object, place)
    case 'points': case 'arrows': case 'curve': return { ...object, ...pointsAtPlace(place, object.points, object.dimension) }
    case 'area': {
      const { points, dimension } = pointsAtPlace(place, object.points, 2)
      return dimension === 2 ? { ...object, points } : object
    }
    case 'mesh': return {
      ...object, positions: pointsAtPlace(place, object.positions, 3).points,
      normals: pointsAtPlace({ origin: [0, 0, 0], basis: place.basis.map(vector => vector.map(value => value / sizeOf(place)) as Vec3) }, object.normals, 3).points,
    }
    case 'cells': {
      const [x, y] = atPlace(place, [object.corner[0], object.corner[1]], true)
      return { ...object, corner: [x, y], size: object.size.map(value => value * sizeOf(place)) }
    }
    case 'legend': case 'grid': return object
  }
}

function placedText<T extends TextObject>(object: T, place: Place): T {
  if (!object.position) return object
  const size = sizeOf(place)
  const [[x, y]] = place.basis
  const isFlat = object.position.length === 2 && isInPlane(place)
  const turn = isFlat ? ((object.turn ?? 0) + Math.atan2(y, x) * 180 / Math.PI) % 360 : object.turn
  return {
    ...object, position: atPlace(place, object.position, isFlat),
    ...(size !== 1 && { size: (object.size ?? USUAL_SIZE) * size, ...(object.distance !== undefined && { distance: object.distance * size }) }),
    ...(turn !== undefined && turn !== 0 && { turn }),
    ...(object.plane && { plane: object.plane.map(vector => applyToDirection(place, vector as Vec3).map(value => value / size) as Vec3) }),
  }
}

// Colours

function fainterBytes(colors: Uint8Array, opacity: number): Uint8Array {
  const next = colors.slice()
  for (let index = 3; index < next.length; index += 4) next[index] = Math.round(next[index] * opacity)
  return next
}

/** An object with another colour, and with less of it. Something with many colours keeps them, or gets only the new one. */
function coloured(object: SceneObject, color: string | undefined, opacity: number): SceneObject {
  if (color === undefined && opacity === 1) return object
  switch (object.type) {
    case 'formula': case 'text': return { ...object, ...(color !== undefined && { color }), opacity: (object.opacity ?? 1) * opacity }
    // Not in the colour, because the edges of an area and the heights of a surface have others
    case 'mesh': case 'determinant': return { ...object, ...(color !== undefined && { color }), ...(opacity !== 1 && { opacity: (object.opacity ?? 1) * opacity }) }
    case 'cells': return { ...object, colors: fainterBytes(object.colors, opacity) }
    case 'points': {
      if (color === undefined && object.colors) return { ...object, colors: fainterBytes(object.colors, opacity) }
      const { colors, ...rest } = object
      void colors
      return { ...rest, color: fainter(color ?? object.color, opacity) }
    }
    case 'legend': case 'grid': return object
    default: return { ...object, color: fainter(color ?? object.color, opacity) }
  }
}

/** What cannot shine through is there for one half of the time. */
const faded = (object: SceneObject, opacity: number): SceneObject[] =>
  (object.type !== 'legend' && object.type !== 'grid' ? [coloured(object, undefined, opacity)] : opacity < 0.5 ? [] : [object])

const mixedNumber = (a: number, b: number, part: number) => a + part * (b - a)

/** The color and the opacity on the way between two looks. `own` is the color that the object has without one. */
export function lookBetween(a: Look, b: Look, own: string | undefined, part: number): Look {
  const [from, to] = [a.color ?? own, b.color ?? own]
  const color = a.color === b.color ? a.color : from !== undefined && to !== undefined ? mixedColour(from, to, part) : part < 0.5 ? a.color : b.color
  const opacity = a.opacity === b.opacity ? a.opacity : mixedNumber(a.opacity ?? 1, b.opacity ?? 1, part)
  return { ...(color !== undefined && { color }), ...(opacity !== undefined && { opacity }) }
}

/** The same object on the way between two looks. */
function mixedLook(object: SceneObject, a: State, b: State, part: number, textColour: string): SceneObject[] {
  const opacity = mixedNumber(a.opacity ?? 1, b.opacity ?? 1, part)
  if (object.type === 'legend' || object.type === 'grid') return faded(object, opacity)
  if (a.color === b.color) return [coloured(object, a.color, opacity)]
  if (object.type === 'points' && object.colors) {
    const [from, to] = [a, b].map(({ color }) => (color === undefined ? object.colors! : bytesOf(color, object.colors!.length / 4)))
    return [coloured({ ...object, colors: mixedBytes(from, to, part) }, undefined, opacity)]
  }
  const own = object.type === 'cells' ? undefined : object.color ?? (isText(object) ? textColour : undefined)
  // A surface that shows its height has no colour from which it could start
  return [coloured(object, lookBetween(a, b, own, part).color, opacity)]
}

function bytesOf(colour: string, count: number): Uint8Array {
  const [red, green, blue, alpha] = rgbaOf(colour)
  const bytes = new Uint8Array(4 * count)
  for (let index = 0; index < bytes.length; index += 4) bytes.set([red, green, blue, Math.round(255 * alpha)], index)
  return bytes
}

function mixedBytes(a: Uint8Array, b: Uint8Array, part: number): Uint8Array {
  const mixed = new Uint8Array(a.length)
  // Most points share a few colours
  const known = new Map<number, Map<number, Rgba>>()
  const [from, to] = [new DataView(a.buffer, a.byteOffset, a.byteLength), new DataView(b.buffer, b.byteOffset, b.byteLength)]
  for (let at = 0; at < a.length; at += 4) {
    const [one, other] = [from.getUint32(at), to.getUint32(at)]
    if (one === other) {
      mixed.set(a.subarray(at, at + 4), at)
      continue
    }
    let others = known.get(one)
    if (!others) known.set(one, others = new Map())
    let colour = others.get(other)
    if (!colour) others.set(other, colour = mixColours([a[at], a[at + 1], a[at + 2], a[at + 3]], [b[at], b[at + 1], b[at + 2], b[at + 3]], part))
    for (let index = 0; index < 4; index++) mixed[at + index] = Math.round(colour[index])
  }
  return mixed
}

// Parts of a formula, and things that are written

const withMarks = (object: SceneObject, marks: readonly ShownMark[] | undefined): SceneObject => (marks && marks.length > 0 && object.type === 'formula' ? { ...object, marks } : object)

/** Marks that come and go. One that stays the same is as it was, so its formula does not have to be made again. */
function marksBetween(a: readonly Mark[] = [], b: readonly Mark[] = [], part: number): readonly ShownMark[] {
  if (a === b) return a
  const keyOf = ({ part, number }: Mark) => `${number ?? ''} ${part}`
  const [from, to] = [a, b].map(list => new Map(list.map(mark => [keyOf(mark), mark])))
  const mixed = (one: string | undefined, other: string | undefined) => (one !== undefined && other !== undefined ? { value: mixedColour(one, other, part), amount: 1 } : { value: one ?? other, amount: one === undefined ? part : 1 - part })
  return [...new Map([...from, ...to]).entries()].map(([key, mark]): ShownMark => {
    const [one, other] = [from.get(key), to.get(key)]
    const [color, box] = [mixed(one?.color, other?.color), mixed(one?.box, other?.box)]
    return {
      part: mark.part, ...(mark.number !== undefined && { number: mark.number }),
      ...(color.value !== undefined && { color: color.value, strength: color.amount }), ...(box.value !== undefined && { box: box.value, drawn: box.amount }),
    }
  })
}

/** A thing that is written from its start to its end: a text letter by letter, a line along its length, an arrow from where it starts. */
function writtenTo(object: SceneObject, part: number): SceneObject[] {
  if (part <= 0) return []
  switch (object.type) {
    case 'formula': case 'text': return [{ ...object, written: part }]
    case 'vector': return [{ ...object, end: mix(object.start, object.end, part) }]
    case 'curve': {
      const lines = firstPart(object, part)
      return lines ? [{ ...object, ...lines }] : []
    }
    case 'points': {
      const count = Math.round(part * object.points.length / object.dimension)
      return count > 0 ? [{ ...object, points: object.points.subarray(0, count * object.dimension), ...(object.colors && { colors: object.colors.subarray(0, 4 * count) }) }] : []
    }
    default: return faded(object, part)
  }
}

// One object that turns into another one

/** What lies between two objects, or null when they are too different and one has to disappear while the other appears. */
function between(a: SceneObject, b: SceneObject, part: number, textColour: string, way: Way, outlines: Outlines | undefined): SceneObject[] | null {
  if (part <= 0) return [a]
  if (part >= 1) return [b]
  const isCut = way.isCut === true
  if (a.type === 'vector' && b.type === 'vector') return [mixedVector(a, b, part)]
  if (a.type === 'determinant' && b.type === 'determinant' && a.dimension === b.dimension) return [mixedDeterminant(a, b, part)]
  if (isText(a) && isText(b)) return mixedText(a, b, part, textColour, isCut, way.names)
  if (a.type === 'points' && b.type === 'points') return mixedPoints(a, b, part)
  if (a.type === 'arrows' && b.type === 'arrows') return [{ ...a, ...mixedFlat(a, b, 2, part), color: mixedColour(a.color, b.color, part) }]
  if ((a.type === 'curve' && b.type === 'curve') || (a.type === 'area' && b.type === 'area')) return mixedLines(a, b, part)
  if (a.type === 'mesh' && b.type === 'mesh') return mixedMesh(a, b, part)
  if (a.type === 'cells' && b.type === 'cells' && a.columns === b.columns && a.rows === b.rows) return [mixedCells(a, b, part)]
  return isCut ? null : shapeBetween(a, b, part, textColour, outlines)
}

/** Two points, in the plane or in space. */
const mixedPoint = (a: Vec, b: Vec, part: number): Vec =>
  (a.length === b.length ? mix(a, b, part) : mix<Vec3>([a[0], a[1], a[2] ?? 0], [b[0], b[1], b[2] ?? 0], part))

const mixedVector = (a: VectorObject, b: VectorObject, part: number): VectorObject =>
  ({ ...a, start: mixedPoint(a.start, b.start, part), end: mixedPoint(a.end, b.end, part), color: mixedColour(a.color, b.color, part) })

function mixedDeterminant(a: DeterminantObject, b: DeterminantObject, part: number): DeterminantObject {
  const zero: Vec = a.dimension === 2 ? [0, 0] : [0, 0, 0]
  const opacity = mixedNumber(a.opacity ?? 1, b.opacity ?? 1, part)
  return {
    ...a, ...(opacity < 1 && { opacity }), vectors: a.vectors.map((vector, index) => mixedPoint(vector, b.vectors[index], part)), color: mixedColour(a.color, b.color, part),
    determinant: mixedNumber(a.determinant, b.determinant, part), ...((a.origin || b.origin) && { origin: mixedPoint(a.origin ?? zero, b.origin ?? zero, part) }),
  }
}

const wordsOf = (object: TextObject) => (object.type === 'formula' ? object.formula : object.text)

/** What a formula has to know about the one that it comes from or goes to. */
const endOf = ({ formula, bold, marks, side }: FormulaObject): IntoFormula['from'] => ({ formula, ...(bold && { bold }), ...(marks && { marks }), ...(side && { side }) })

function mixedText(a: TextObject, b: TextObject, part: number, textColour: string, isCut: boolean, names?: Names): SceneObject[] | null {
  const isSame = a.type === b.type && wordsOf(a) === wordsOf(b) && a.bold === b.bold
  const into = a.type === 'formula' && b.type === 'formula' && !isCut && !(isSame && a.marks === b.marks) ? { into: { from: endOf(a), to: endOf(b), part, ...(names && { names }) } } : null
  const isPlain = a.color === undefined && b.color === undefined
  const color = !isPlain && { color: mixedColour(a.color ?? textColour, b.color ?? textColour, part) }
  const mixedOpacity = mixedNumber(a.opacity ?? 1, b.opacity ?? 1, part)
  if (!a.position || !b.position) {
    if (a.corner !== b.corner) return null
    if (into) return [{ ...(part < 0.5 ? a : b), size: mixedNumber(a.size ?? USUAL_SIZE, b.size ?? USUAL_SIZE, part), ...into, ...color, ...(mixedOpacity < 1 && { opacity: mixedOpacity }) }]
    const one = part < 0.5 ? a : b
    // Two texts in a corner stand below each other, so the second one comes when the first one is gone
    return isSame || isCut ? [one] : [{ ...one, opacity: (one.opacity ?? 1) * Math.abs(1 - 2 * part) }].filter(isSeen)
  }
  const position = mixedPoint(a.position, b.position, part)
  const half = 360 * Math.round(((b.turn ?? 0) - (a.turn ?? 0)) / 360)
  const turn = mixedNumber(a.turn ?? 0, (b.turn ?? 0) - half, part) % 360
  const shared = {
    position, size: mixedNumber(a.size ?? USUAL_SIZE, b.size ?? USUAL_SIZE, part),
    ...((a.distance ?? b.distance) !== undefined && { distance: mixedNumber(a.distance ?? 0, b.distance ?? 0, part) }), ...(turn !== 0 && { turn }),
    ...(a.plane && b.plane && { plane: a.plane.map((vector, index) => mixedPoint(vector, b.plane![index], part)) }),
  }
  const [opacityA, opacityB] = [a.opacity ?? 1, b.opacity ?? 1]
  if (into || isCut || isSame) return [{ ...(part < 0.5 ? a : b), ...shared, ...into, ...color, ...(mixedOpacity < 1 && { opacity: mixedOpacity }) }]
  return [{ ...a, ...shared, opacity: opacityA * (1 - part) }, { ...b, ...shared, opacity: opacityB * part }].filter(isSeen)
}

interface Flat { dimension: 2 | 3; points: Float64Array }

/** Points, or groups of `size` points. When one side has fewer, several of the others come from the same or go to it. */
function mixedFlat(a: Flat, b: Flat, size: number, part: number): Flat {
  const dimension = a.dimension === 3 || b.dimension === 3 ? 3 : 2
  const [countA, countB] = [a, b].map(({ points, dimension }) => points.length / dimension / size)
  const count = Math.max(countA, countB)
  const points = new Float64Array(count * size * dimension)
  if (countA === 0 || countB === 0) return part < 0.5 ? { dimension: a.dimension, points: a.points } : { dimension: b.dimension, points: b.points }
  for (let index = 0; index < count; index++) {
    const [fromA, fromB] = [index % countA * size, index % countB * size]
    for (let inside = 0; inside < size; inside++) {
      for (let axis = 0; axis < dimension; axis++) {
        const one = axis < a.dimension ? a.points[(fromA + inside) * a.dimension + axis] : 0
        const other = axis < b.dimension ? b.points[(fromB + inside) * b.dimension + axis] : 0
        points[(index * size + inside) * dimension + axis] = one + part * (other - one)
      }
    }
  }
  return { dimension, points }
}

/** Two lists of more points than this are mixed by their order. */
const MOST_COMPARED = 20_000

/** The points that two lists share, in the same order, and those that only one of them has. */
interface Shared {
  before: PointsObject
  after: PointsObject
  leaving: PointsObject
  arriving: PointsObject
}

const comparisons = new WeakMap<PointsObject, WeakMap<PointsObject, Shared | null>>()

/**
 * What stays when some points join a list and others leave it, as when a point gets another group. Null when the points
 * themselves move: most are somewhere else, or those that stayed kept their number, so the others did too.
 */
function sharedBy(a: PointsObject, b: PointsObject): Shared | null {
  let others = comparisons.get(a)
  if (!others) comparisons.set(a, others = new WeakMap())
  let found = others.get(b)
  if (found === undefined) others.set(b, found = compared(a, b))
  return found
}

function compared(first: PointsObject, last: PointsObject): Shared | null {
  const [{ points: a, dimension }, { points: b, dimension: other }] = [first, last]
  const [countA, countB] = [a.length / dimension, b.length / other]
  if (dimension !== other || countA === 0 || countB === 0 || countA + countB > MOST_COMPARED) return null
  const keyOf = (points: Float64Array, index: number) => points[index * dimension] + 0.618034 * points[index * dimension + 1] + (dimension === 3 ? 0.414214 * points[index * dimension + 2] : 0)
  const places = new Map<number, number[]>()
  for (let index = countB - 1; index >= 0; index--) {
    const key = keyOf(b, index)
    const same = places.get(key)
    if (same) same.push(index)
    else places.set(key, [index])
  }
  const isAt = (index: number, second: number) => {
    for (let axis = 0; axis < dimension; axis++) if (a[index * dimension + axis] !== b[second * dimension + axis]) return false
    return true
  }
  const [staying, leaving, isUsed]: [[number, number][], number[], Set<number>] = [[], [], new Set()]
  let inPlace = 0
  for (let index = 0; index < countA; index++) {
    const same = places.get(keyOf(a, index))
    // The first one that nobody has yet
    const second = same?.at(-1)
    if (second === undefined || !isAt(index, second)) {
      leaving.push(index)
      continue
    }
    same!.pop()
    isUsed.add(second)
    staying.push([index, second])
    if (second === index) inPlace++
  }
  if (2 * staying.length < Math.min(countA, countB) || (countA === countB && inPlace === staying.length)) return null
  return {
    before: chosen(first, staying.map(([one]) => one)), after: chosen(last, staying.map(([, other]) => other)), leaving: chosen(first, leaving),
    arriving: chosen(last, Array.from({ length: countB }, (_, index) => index).filter(index => !isUsed.has(index))),
  }
}

/** Some points of an object. */
function chosen(object: PointsObject, places: readonly number[]): PointsObject {
  const { points, colors, dimension } = object
  const [some, colours] = [new Float64Array(places.length * dimension), colors && new Uint8Array(4 * places.length)]
  places.forEach((place, index) => {
    some.set(points.subarray(place * dimension, (place + 1) * dimension), index * dimension)
    colours?.set(colors!.subarray(4 * place, 4 * place + 4), 4 * index)
  })
  return { ...object, points: some, ...(colours && { colors: colours }) }
}

function mixedPoints(a: PointsObject, b: PointsObject, part: number): PointsObject[] {
  const shared = sharedBy(a, b)
  if (!shared) return [movedPoints(a, b, part)]
  const { before, after, leaving, arriving } = shared
  return [movedPoints(before, after, part), ...faded(leaving, 1 - part) as PointsObject[], ...faded(arriving, part) as PointsObject[]].filter(({ points }) => points.length > 0)
}

function movedPoints(a: PointsObject, b: PointsObject, part: number): PointsObject {
  const { colors: colorsA, ...rest } = a
  const { points, dimension } = mixedFlat(a, b, 1, part)
  const count = points.length / dimension
  // The few that are left come from only one side
  if (a.points.length === 0 || b.points.length === 0) return part < 0.5 ? a : b
  const shared = { ...rest, points, dimension, size: mixedNumber(a.size, b.size, part), sign: part < 0.5 ? a.sign : b.sign }
  if (!colorsA && !b.colors) return { ...shared, color: mixedColour(a.color, b.color, part) }
  const all = ({ color, colors }: PointsObject) => {
    if (!colors) return bytesOf(color, count)
    const bytes = new Uint8Array(4 * count)
    for (let at = 0; at < bytes.length && colors.length > 0; at++) bytes[at] = colors[at % colors.length]
    return bytes
  }
  const [from, to] = [all(a), all(b)]
  return from.length === 0 || to.length === 0 ? shared : { ...shared, colors: mixedBytes(from, to, part) }
}

const alignments = new WeakMap<Lines | AreaObject, WeakMap<Lines | AreaObject, Aligned>>()

/** Finding out what belongs together takes longer than a picture may, so it is done once for each change. */
function alignmentOf(a: CurveObject | AreaObject, b: CurveObject | AreaObject): Aligned {
  let others = alignments.get(a)
  if (!others) alignments.set(a, others = new WeakMap())
  let found = others.get(b)
  if (!found) {
    const linesOf = (object: CurveObject | AreaObject): Lines => (object.type === 'curve' ? object : { dimension: 2, points: object.points, ends: object.ends })
    others.set(b, found = alignLines(linesOf(a), linesOf(b), a.type === 'area'))
  }
  return found
}

function mixedLines(a: CurveObject | AreaObject, b: CurveObject | AreaObject, part: number): SceneObject[] {
  const { from, to, ends, dimension, leaving, arriving } = alignmentOf(a, b)
  const points = new Float64Array(from.length)
  for (let index = 0; index < points.length; index++) points[index] = from[index] + part * (to[index] - from[index])
  const color = mixedColour(a.color, b.color, part)
  const made = (object: CurveObject | AreaObject, lines: Lines, color: string): SceneObject =>
    (object.type === 'curve' ? { ...object, ...lines, color } : { ...object, points: lines.points, ends: lines.ends, color })
  return [
    ...(ends.length > 0 ? [made(a, { dimension, points, ends }, color)] : []),
    ...(leaving ? [made(a, leaving, fainter(a.color, 1 - part))] : []),
    ...(arriving ? [made(b, arriving, fainter(b.color, part))] : []),
  ]
}

const meshes = new WeakMap<MeshObject, WeakMap<MeshObject, boolean>>()

/** Two surfaces over the same cells. */
function haveSameTriangles(a: MeshObject, b: MeshObject): boolean {
  let others = meshes.get(a)
  if (!others) meshes.set(a, others = new WeakMap())
  let isSame = others.get(b)
  if (isSame === undefined) {
    isSame = a.positions.length === b.positions.length && a.triangles.length === b.triangles.length
    for (let index = 0; isSame && index < a.triangles.length; index++) isSame = a.triangles[index] === b.triangles[index]
    others.set(b, isSame)
  }
  return isSame
}

function mixedMesh(a: MeshObject, b: MeshObject, part: number): SceneObject[] | null {
  if (!haveSameTriangles(a, b)) return null
  const mixed = (from: Float64Array, to: Float64Array) => {
    const values = new Float64Array(from.length)
    for (let index = 0; index < values.length; index++) values[index] = from[index] + part * (to[index] - from[index])
    return values
  }
  const opacity = mixedNumber(a.opacity ?? 1, b.opacity ?? 1, part)
  const color = a.color !== undefined && b.color !== undefined ? mixedColour(a.color, b.color, part) : part < 0.5 ? a.color : b.color
  return [{
    ...a, positions: mixed(a.positions, b.positions), normals: mixed(a.normals, b.normals), grid: part < 0.5 ? a.grid : b.grid, color,
    ...(opacity < 1 && { opacity }),
  }]
}

const mixedCells = (a: CellsObject, b: CellsObject, part: number): CellsObject => ({
  ...a, colors: mixedBytes(a.colors, b.colors, part),
  corner: a.corner.map((value, axis) => mixedNumber(value, b.corner[axis], part)), size: a.size.map((value, axis) => mixedNumber(value, b.size[axis], part)),
})
