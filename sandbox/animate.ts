import { numbersOf, outlineOf } from '../src/core/board/bounds'
import { eased, whenEased } from '../src/core/board/ease'
import { lookBetween, placed } from '../src/core/board/film'
import { LIMITS } from '../src/core/board/limits'
import { pointCount, type SceneObject } from '../src/core/board/scene'
import type { BendState, Ease, FrameTracks, LookState, SpaceState, State, Step, Timeline, Way } from '../src/core/board/timeline'
import { applyToDirection, compose } from '../src/core/math/affine'
import { enlargedBy, isInPlane, movedBy, STAYS, turned, type Place, type Turn } from '../src/core/math/place'
import { add, subtract, type Vec, type Vec2, type Vec3 } from '../src/core/math/vec'
import type { Mark } from '../src/core/text/marks'
import { plainLatex } from '../src/core/text/parts'

/**
 * Makes the timeline of a frame from what `play` and `wait` say. The other side is `sandbox/python/yudimath/_animate.py`.
 * Each thing that changes has a track, which has the number of the first object that it shows.
 */

/** What a change is about: the objects from one place in the scene to another, or those that a `change` drew. */
type What = { objects: [from: number, to: number] } | { change: number }

type Order =
  | { do: 'wait'; time: number }
  | { do: 'begin'; time: number; ease: Ease; line: number | null }
  | { do: 'end' }
  /** `sets`: from where to where in the scene the objects of each picture are. `change`: the number that it got when it was played before. */
  /** `basis` says where the base vectors go, and `turn` how much of that is a turn. */
  | { do: 'space'; basis: Vec3[]; turn: Pick<Turn, 'angle' | 'axis'> | null }
  /** `to`: what comes to the middle, in the coordinates of the code. The others are seen from now, or `isReset`: as at the start. */
  | { do: 'look'; name: 'view' | 'camera'; to?: Vec; zoom?: number; turn?: number; tilt?: number; isReset?: true }
  | { do: 'keep'; what: What }
  | { do: 'bend'; to: 0 | 1 }
  | { do: 'states'; sets: [number, number][]; change: number | null }
  | { what: What } & (
    | { do: 'to'; into: What; names?: [string, string][] }
    | { do: 'place'; at: Vec }
    | { do: 'move'; by: Vec3 }
    | { do: 'turn'; angle: number; axis: Vec3; around?: Vec3 }
    | { do: 'scale'; factor: number; around?: Vec3 }
    | { do: 'color'; color: string }
    | { do: 'opacity'; opacity: number }
    | { do: 'mark'; mark: Omit<Mark, 'box'> & { box?: string | null } }
    | { do: 'show' | 'hide' | 'write' }
  )

/** What the scene does for it. */
interface Host {
  scene: readonly SceneObject[]
  /** Only the end is seen, because a slider moves. */
  isDraft: boolean
  /** Adds an object, or says why not. */
  add(object: SceneObject): string | undefined
  /** The middle of the graph of a function. What is drawn of it depends on the view, and its middle must not. */
  middleOf(index: number): Vec2 | null
  /** What the user has in the middle of the frame, in its coordinates. Null for a frame in the picture of another one. */
  center: Vec | null
  /** For bent coordinates. */
  bent: {
    /** The object as the code gave it. */
    original(index: number): SceneObject | undefined
    bend(object: SceneObject): SceneObject | null
    /** The axes are bent this much from now on. `isStart`: so was everything that is there already. */
    shape(part: number, isStart: boolean): void
    /** Adds an object once more, as it is with axes that are bent this much. Gives its place in the scene, or null when it has none there. */
    again(index: number, part: number): number | null
  } | null
}

type LookOrder = Extract<Order, { do: 'look' }>

export interface Animator {
  /** Gives the number of a `change`, or a text when something is not possible. */
  animate(order: Order): number | string | undefined
  /** Nothing when no time passes. */
  timeline(): Timeline | null
}

/** Stops the change that is not possible. The code gets the message. */
export class Impossible extends Error {}

interface Draft { state: Omit<State, 'at' | 'way'>; done: Set<string>; /** What this play() says about the parts of a formula. */ newMarks: Mark[]; angle: number; turn: Omit<Turn, 'angle' | 'by'> | null; by: Vec3; growth: Place | null; bentWay: BentWay | null; way: Pick<Way, 'isWritten' | 'names'> }

/** The numbers of a thing go straight to others, so it goes along the bent axes. `start` is the thing as the code gave it. */
interface BentWay { start: SceneObject; from: readonly number[]; at: Vec }

const ALONE = 'A change() cannot go on while something else changes it. Write a play() for each of them'

const AS_IT_IS = { by: [0, 0, 0] as Vec3, zoom: 1, turn: 0, tilt: 0 }

/** Pictures on the way from straight axes to bent ones, and how many points they can have together. */
const [FEWEST_BENDS, MOST_BENDS, BEND_POINTS] = [12, 48, 250_000]

/** Pictures in a second for a way that is bent, and how many at least. */
const EACH_SECOND = 12

/** The same thing with other numbers. */
function withNumbers(object: SceneObject, numbers: Vec): SceneObject {
  switch (object.type) {
    case 'vector': {
      const start = numbers.length === 3 && object.start.length === 2 ? [...object.start, 0] as Vec3 : object.start
      return { ...object, start, end: start.map((value, axis) => value + (numbers[axis] ?? 0)) as unknown as Vec }
    }
    case 'points': return { ...object, dimension: numbers.length, points: Float64Array.from(numbers) }
    case 'text': case 'formula': return { ...object, position: numbers }
    default: return object
  }
}

const inSpace = (point: Vec): Vec3 => [point[0], point[1], point[2] ?? 0]
const pointIn = (object: SceneObject | null): Vec | null => (object?.type === 'points' && object.points.length > 0 ? [...object.points] as unknown as Vec : null)

const isMovable = (object: SceneObject) => object.type !== 'legend' && object.type !== 'grid' && !((object.type === 'text' || object.type === 'formula') && !object.position)

const latexIn = (object: SceneObject) => (object.type === 'formula' ? object.formula : '')

/** Whether the text of a formula has this part. The app finds out whether it is a part of its own, because only that knows LaTeX. */
const hasPart = (object: SceneObject, part: string) => object.type === 'formula' && plainLatex(object.formula).includes(plainLatex(part).trim())

function checkNames(names: readonly [string, string][], pairs: readonly [SceneObject, SceneObject][]) {
  const formulas = pairs.filter(([a, b]) => a.type === 'formula' && b.type === 'formula')
  if (formulas.length === 0) throw new Impossible('to() pairs are for a formula that becomes another formula')
  if (names.length > LIMITS.formulaParts) throw new Impossible(`to() can have up to ${LIMITS.formulaParts} pairs`)
  for (const [from, to] of names) {
    const [first, last] = formulas[0]
    if (!formulas.some(([one]) => hasPart(one, from))) throw new Impossible(`to() pairs: ${from} is not a part of ${latexIn(first)}`)
    if (!formulas.some(([, other]) => hasPart(other, to))) throw new Impossible(`to() pairs: ${to} is not a part of ${latexIn(last)}`)
  }
}

export function createAnimator(host: Host): Animator {
  const { scene } = host
  let now = 0
  let count = 0
  const steps: Step[] = []
  const tracks = new Map<number, State[]>()
  /** Since when an object is there. */
  const born = new Map<number, number>()
  /** How much of the scene has a time already. */
  let seen = 0
  /** Objects that are only there as a later state of a track. */
  const used = new Set<number>()
  /** What a track became: more tracks, or none any more. */
  const became = new Map<number, number[]>()
  const changes: number[][] = []
  /** The `play` in progress. */
  let play: { time: number; ease: Ease; line: number | null; drafts: Map<number, Draft>; states: Map<number, State[]>; space?: SpaceState; looks: LookOrder[]; bend?: BendState } | null = null
  /** The states of the frame itself. */
  const space: SpaceState[] = [{ at: 0, basis: [...STAYS.basis] }]
  const looks: LookState[] = [{ at: 0, ...AS_IT_IS }]
  /** What each of them came from, except the first one. */
  const looked: { orders: readonly LookOrder[]; basis: readonly Vec3[] }[] = []
  const kept: What[] = []
  /** Empty as long as the axes do not bend. */
  const bends: BendState[] = []
  /** So many pictures there are on the way from straight axes, for the whole run. The way back has the same ones. */
  let bendSteps = 0
  /** For an object at one of these steps: which one it is at another step. */
  const bentTwins = new Map<number, Map<number, number | null>>()

  function meetNew() {
    for (; seen < scene.length; seen++) born.set(seen, now)
  }

  const flat = (key: number): number[] => became.get(key)?.flatMap(one => (one === key ? [one] : flat(one))) ?? [key]

  /** The tracks that a name means now, and none when another thing has used all of it. */
  function leftOf(what: What): number[] {
    if ('change' in what) return changes[what.change].flatMap(flat)
    const [from, to] = what.objects
    return Array.from({ length: to - from }, (_, index) => from + index).filter(index => !used.has(index)).flatMap(flat)
  }

  /** The same for a name that something is asked of. */
  function membersOf(what: What): number[] {
    if (!('change' in what)) {
      const [from, to] = what.objects
      if (to > from && Array.from({ length: to - from }, (_, index) => from + index).every(index => used.has(index))) {
        throw new Impossible('This is a part of another thing now, because to() or change() has used it. Use the name of the other one')
      }
    }
    return leftOf(what)
  }

  function trackOf(key: number): State[] {
    let track = tracks.get(key)
    if (!track) tracks.set(key, track = [{ at: born.get(key) ?? now, object: key }])
    return track
  }
  const stateOf = (key: number): State => trackOf(key).at(-1)!
  const objectOf = ({ object, place }: Pick<State, 'object' | 'place'>) => (place ? placed(scene[object], place) : scene[object])

  /** The next state of a track, which starts as the last one. */
  function draftOf(key: number): Draft {
    let draft = play!.drafts.get(key)
    if (!draft) {
      if (play!.states.has(key)) throw new Impossible(ALONE)
      const { object, place, color, opacity, marks } = stateOf(key)
      draft = { state: { object, place, color, opacity, marks }, done: new Set(), newMarks: [], angle: 0, turn: null, by: [0, 0, 0], growth: null, bentWay: null, way: {} }
      play!.drafts.set(key, draft)
    }
    return draft
  }

  function note(draft: Draft, name: string) {
    const isNew = name === 'to'
    if ((isNew && ['to', 'move', 'rotate', 'scale'].some(one => draft.done.has(one))) || (!isNew && draft.done.has('to'))) {
      throw new Impossible('to() cannot change something together with another to(), move(), rotate() or scale(). Write a play() for each of them')
    }
    draft.done.add(name)
  }

  function animate(order: Order): number | string | undefined {
    try {
      return follow(order)
    } catch (problem) {
      if (problem instanceof Impossible) return problem.message
      throw problem
    }
  }

  function follow(order: Order): number | undefined {
    switch (order.do) {
      case 'wait':
        meetNew()
        pass(order.time)
        return
      case 'begin':
        meetNew()
        play = { time: order.time, ease: order.ease, line: order.line, drafts: new Map(), states: new Map(), looks: [] }
        return
      case 'end': return end()
      case 'space':
        if (play!.space) throw new Impossible('One play() can move the space once. Write a play() for each move')
        play!.space = { at: now + play!.time, basis: order.basis, way: { from: now, ease: play!.ease, ...(order.turn && { turn: order.turn }) } }
        return
      case 'look': return lookAt(order)
      case 'keep': return keep(order.what)
      case 'bend':
        if (!host.bent) throw new Impossible('This frame has straight axes already')
        if (play!.bend) throw new Impossible('One play() can bend or straighten the axes once')
        if (bends.length === 0) {
          bends.push({ at: 0, bend: 1 - order.to })
          host.bent.shape(1 - order.to, true)
          // The axes were like this from the start, so the points that somebody has looked at lie elsewhere
          looked.forEach(({ orders, basis }, index) => { looks[index + 1] = { ...looks[index + 1], ...lookAfter(looks[index], orders, basis) } })
        }
        play!.bend = { at: now + play!.time, bend: order.to, way: { from: now, ease: play!.ease } }
        return
      case 'states': return playStates(order.sets, order.change)
      case 'to':
        turnInto(membersOf(order.what), order.into, order.names)
        return
      case 'place':
        placeAt(membersOf(order.what), order.at)
        return
    }
    const members = membersOf(order.what)
    switch (order.do) {
      case 'move': case 'turn': case 'scale': {
        const movable = members.filter(key => isMovable(objectOf(stateOf(key))))
        if (members.length > 0 && movable.length === 0) throw new Impossible('This has no place of its own. A legend and a text in a corner stay where they are')
        const center = order.do === 'move' ? null : order.around ?? middleOf(movable)
        for (const key of movable) {
          const draft = draftOf(key)
          if (order.do === 'move') {
            note(draft, 'move')
            draft.by = add(draft.by, order.by)
          } else if (order.do === 'turn') {
            if (draft.done.has('rotate')) throw new Impossible('One play() can turn a thing once. Write a play() for each turn')
            note(draft, 'rotate')
            draft.angle = order.angle
            draft.turn = { axis: order.axis, center: center! }
          } else {
            note(draft, 'scale')
            draft.growth = compose(enlargedBy(order.factor, center!), draft.growth ?? STAYS)
          }
        }
        return
      }
      case 'color':
        if (members.length > 0 && members.every(key => ['cells', 'legend'].includes(scene[stateOf(key).object].type))) throw new Impossible('This has many colors, and color() gives only one')
        for (const key of members) {
          const { state, done } = draftOf(key)
          done.add('color')
          const object = scene[state.object]
          const own = 'color' in object && object.color !== undefined ? object.color.slice(7) : ''
          state.color = order.color.length === 7 ? order.color + own : order.color
        }
        return
      case 'opacity':
      case 'hide':
        for (const key of members) {
          const { state, done } = draftOf(key)
          done.add('opacity')
          state.opacity = 'opacity' in order ? order.opacity : 0
        }
        return
      case 'mark': {
        const { mark } = order
        const formulas = members.filter(key => scene[stateOf(key).object].type === 'formula')
        if (formulas.length === 0) throw new Impossible('part() is for a formula, such as f = show_formula(\'a^2 + b^2\', [0, 2])')
        const having = formulas.filter(key => hasPart(scene[stateOf(key).object], mark.part))
        if (having.length === 0) throw new Impossible(`${mark.part} is not a part of ${latexIn(scene[stateOf(formulas[0]).object])}`)
        for (const key of having) {
          const { state, newMarks } = draftOf(key)
          const isSame = (one: Mark) => one.part === mark.part && one.number === mark.number
          const { box, ...next }: typeof mark = { ...state.marks?.find(isSame), ...mark }
          const others = (state.marks ?? []).filter(one => !isSame(one))
          if (others.length >= LIMITS.formulaParts) throw new Impossible(`Up to ${LIMITS.formulaParts} parts of a formula can have a color or a frame`)
          const made: Mark[] = next.color !== undefined || box ? [{ ...next, ...(box && { box }) }] : []
          state.marks = [...others, ...made]
          newMarks.splice(0, newMarks.length, ...newMarks.filter(one => !isSame(one)), ...made)
        }
        return
      }
      case 'show':
      case 'write':
        for (const key of members) {
          const track = trackOf(key)
          // Nothing has happened to it, so it waits until now
          if (track.length === 1 && track[0].opacity === undefined && track[0].object === key) track[0] = { at: now, object: key, opacity: 0 }
          else if (stateOf(key).opacity !== 0) throw new Impossible(`${order.do === 'show' ? 'fade_in' : 'write'}() is for something that is not there, and this is there already`)
          const draft = draftOf(key)
          draft.state.opacity = undefined
          if (order.do === 'write') draft.way.isWritten = true
        }
    }
  }

  // The frame itself

  function lookAt(order: LookOrder): undefined {
    if (!host.center) throw new Impossible(`This frame is a part of the picture of the one around it. ${order.name === 'camera' ? 'Move the camera there' : 'It has no view of its own'}`)
    // Where it ends is known when everything else of this play() is
    play!.looks.push(order)
  }

  /** How one looks at the frame after these. `basis`: where the base vectors are then, because the numbers of the code go with the space. */
  function lookAfter(before: Omit<LookState, 'at' | 'way'>, orders: readonly LookOrder[], basis: readonly Vec3[]): Omit<LookState, 'at' | 'way'> {
    return orders.reduce(({ by, ...last }, { name, to, zoom = 1, turn = 0, tilt = 0, isReset }) => {
      let next = isReset ? AS_IT_IS : { by, zoom: last.zoom * zoom, turn: last.turn + turn, tilt: last.tilt + tilt }
      if (to) {
        const place = host.bent ? pointIn(host.bent.bend({ type: 'points', dimension: to.length, points: Float64Array.from(to), color: '#000000', size: 1 })) : to
        if (!place) throw new Impossible(`${name}.to() has no place in these coordinates`)
        next = { ...next, by: subtract(applyToDirection({ origin: [0, 0, 0], basis: [...basis] }, inSpace(place)), inSpace(host.center!)) }
      }
      if (!(next.zoom >= LIMITS.frameZoom[0] && next.zoom <= LIMITS.frameZoom[1])) throw new Impossible(`${name} cannot go so near or so far`)
      return next
    }, { by: before.by, zoom: before.zoom, turn: before.turn, tilt: before.tilt })
  }

  /** Everything that is there goes along with the axes. */
  function bendAll({ bend: to }: BendState, next: Map<number, State[]>) {
    const { time, ease } = play!
    const from = bends.at(-1)!.bend
    const stays = new Set(kept.flatMap(leftOf))
    const all = new Set([...born.keys()].filter(index => !used.has(index)).flatMap(flat))
    if (bendSteps === 0) {
      // Surfaces have fewer points on their way than at its ends, so this is on the safe side
      const points = [...all].reduce((sum, key) => sum + pointCount(scene[stateOf(key).object]), 0)
      bendSteps = host.isDraft ? 1 : Math.max(FEWEST_BENDS, Math.min(MOST_BENDS, Math.floor(BEND_POINTS / Math.max(1, points))))
    }
    for (const key of all) {
      const last = stateOf(key)
      if (stays.has(key) || !isMovable(scene[last.object])) continue
      if (next.has(key)) throw new Impossible('Nothing else can change while the axes bend. Write a play() for each')
      const { at: _at, way: _way, object, ...look } = last
      const states: State[] = []
      let before = now
      const twins = bentTwins.get(object) ?? new Map<number, number | null>([[from * bendSteps, object]])
      // Nobody sees the way of something that is hidden, but it can come back later
      for (let step = last.opacity === 0 ? bendSteps : 1; step <= bendSteps && from !== to; step++) {
        const place = to === 1 ? step : bendSteps - step
        if (!twins.has(place)) twins.set(place, host.bent!.again(object, place / bendSteps))
        const again = twins.get(place)!
        if (again === null) continue
        used.add(again)
        bentTwins.set(again, twins)
        const at = now + whenEased(step / bendSteps, ease) * time
        states.push({ at, object: again, ...look, way: { from: before, ease: 'linear', isCut: true } })
        before = at
      }
      if (states.length > 0) next.set(key, states)
    }
    host.bent!.shape(to, false)
  }

  function keep(what: What): undefined {
    for (const key of membersOf(what)) {
      // It would jump when it did not belong to the moving space until now
      if (space.some(({ at }) => at > (trackOf(key)[0].at) && at <= now)) throw new Impossible('space.keep() must come before the space moves')
    }
    kept.push(what)
  }

  /** The middle of several things. A single arrow turns around its start. */
  function middleOf(members: readonly number[]): Vec3 {
    if (members.length === 1) {
      const state = stateOf(members[0])
      const object = objectOf(state)
      if (object.type === 'vector') return [object.start[0], object.start[1], object.start[2] ?? 0]
    }
    const points = members.flatMap((key): Vec3[] => {
      const state = stateOf(key)
      const middle = host.middleOf(state.object)
      if (middle) {
        const { origin, basis: [i, j] } = state.place ?? STAYS
        return [[0, 1, 2].map(axis => origin[axis] + middle[0] * i[axis] + middle[1] * j[axis]) as Vec3]
      }
      const { endless, ...object } = objectOf(state) as SceneObject & { endless?: true }
      void endless
      return outlineOf(object as SceneObject)
    })
    if (points.length === 0) return [0, 0, 0]
    return [0, 1, 2].map(axis => (Math.min(...points.map(point => point[axis])) + Math.max(...points.map(point => point[axis]))) / 2) as Vec3
  }

  // Into something else

  function addOne(object: SceneObject): number {
    const problem = host.add(object)
    if (problem !== undefined) throw new Impossible(problem)
    used.add(scene.length - 1)
    return scene.length - 1
  }

  function placeAt(members: readonly number[], at: Vec) {
    if (members.length === 0) return
    const [key] = members
    const { object: index } = stateOf(key)
    const start = host.bent?.original(index) ?? objectOf(stateOf(key))
    const from = members.length === 1 ? numbersOf(start) : null
    if (!from) throw new Impossible('to() with numbers is for one vector, one point or one text. Turn everything else into another drawing, such as p.to(plot(…))')
    const draft = draftOf(key)
    note(draft, 'to')
    if (!host.bent) {
      Object.assign(draft.state, { object: addOne(withNumbers(start, at)), place: undefined })
      return
    }
    draft.bentWay = { start, from, at }
  }

  /** The states along a bent way. Whatever else changes at the same time is in `look`, which is how the thing looks at the end. */
  function statesAlong(key: number, { start, from, at }: BentWay, look: Pick<State, 'color' | 'opacity' | 'marks'>): State[] {
    const { time, ease } = play!
    const before = stateOf(key)
    const own = 'color' in start ? start.color : undefined
    const many = Math.max(EACH_SECOND, Math.min(5 * EACH_SECOND, Math.ceil(EACH_SECOND * time)))
    const states: State[] = []
    for (let step = 1; step <= many; step++) {
      const part = step / many
      const done = eased(part, ease)
      const bent = host.bent!.bend(withNumbers(start, from.map((value, axis) => value + done * ((at[axis] ?? 0) - value)) as Vec))
      if (!bent) throw new Impossible('A part of the way has no place in these coordinates. On a logarithmic axis only positive numbers have one')
      states.push({ at: now + part * time, object: addOne(bent), ...lookBetween(before, look, own, done), ...(look.marks && { marks: look.marks }), way: { from: now + (step - 1) / many * time, ease: 'linear' } })
    }
    return states
  }

  function turnInto(members: readonly number[], into: What, names?: [string, string][]) {
    const targets = membersOf(into)
    if (targets.some(key => members.includes(key))) throw new Impossible('to() needs another drawing')
    if (targets.some(key => (tracks.get(key)?.length ?? 1) > 1 || play!.drafts.has(key))) throw new Impossible('to() needs a drawing that has not changed yet')
    if (members.length === 0 || targets.length === 0) {
      for (const key of targets) animate({ do: 'show', what: { objects: [key, key + 1] } })
      for (const key of members) draftOf(key).state.opacity = 0
      return
    }
    const { pairs, rest, more } = paired(members, targets, key => scene[stateOf(key).object])
    if (names) checkNames(names, pairs.map(([key, target]) => [scene[stateOf(key).object], scene[target]]))
    for (const [key, target] of pairs) {
      const draft = draftOf(key)
      note(draft, 'to')
      if (names) draft.way.names = names
      tracks.delete(target)
      used.add(target)
      // It looks like the other drawing then, unless the same play() says something else
      const { color, opacity } = draft.state
      draft.state = {
        object: target, color: draft.done.has('color') ? color : undefined, opacity: draft.done.has('opacity') ? opacity : undefined,
        ...(draft.newMarks.length > 0 && scene[target].type === 'formula' && { marks: [...draft.newMarks] }),
      }
    }
    for (const key of rest) {
      draftOf(key).state.opacity = 0
      // What came to it before is still there
      became.set(key, (became.get(key) ?? []).filter(one => one !== key))
    }
    for (const key of more) {
      tracks.set(key, [{ at: now, object: key, opacity: 0 }])
      draftOf(key).state.opacity = undefined
      used.add(key)
    }
    const last = pairs[pairs.length - 1][0]
    if (more.length > 0) became.set(last, [...became.get(last) ?? [last], ...more])
  }

  /** Which of the objects belong together: first those of the same type, in their order. */
  function paired(members: readonly number[], targets: readonly number[], shownBy: (key: number) => SceneObject) {
    const [rest, left] = [[...members], [...targets]]
    const pairs: [number, number][] = []
    const take = (isFit: (a: SceneObject, b: SceneObject) => boolean) => {
      for (const target of [...left]) {
        const at = rest.findIndex(key => isFit(shownBy(key), scene[target]))
        if (at < 0) continue
        pairs.push([rest.splice(at, 1)[0], target])
        left.splice(left.indexOf(target), 1)
      }
    }
    take((a, b) => a.type === b.type && !('source' in a && 'source' in b && a.source !== b.source))
    take((a, b) => a.type === b.type)
    take(() => true)
    return { pairs, rest, more: left }
  }

  /** The pictures of a `change`, evenly over the time of the `play`. */
  function playStates(sets: readonly [number, number][], change: number | null): number {
    const { time, states } = play!
    // They are no things of their own
    for (const [from, to] of sets) for (let index = from; index < to; index++) used.add(index)
    seen = scene.length
    const isFirst = change === null
    const number = change ?? changes.push([]) - 1
    let members = changes[number].flatMap(flat)
    if (members.some(key => states.has(key) || play!.drafts.has(key))) throw new Impossible(ALONE)
    const last = sets.length - Number(isFirst)
    sets.forEach(([from, to], place) => {
      const step = place + Number(!isFirst)
      const [before, at] = [now + (step - 1) / last * time, step === last ? now + time : now + step / last * time]
      const targets = Array.from({ length: to - from }, (_, index) => from + index)
      if (isFirst && place === 0) {
        for (const key of targets) states.set(key, [{ at: now, object: key }])
        members = targets
        return
      }
      const listOf = (key: number) => {
        let list = states.get(key)
        if (!list) states.set(key, list = [])
        return list
      }
      const lastOf = (key: number) => states.get(key)?.at(-1) ?? stateOf(key)
      const { pairs, rest, more } = paired(members, targets, key => scene[lastOf(key).object])
      // What was moved or coloured before it goes on stays so, also what comes new
      const changed = ({ place, color, opacity }: Partial<State>) => ({ ...(place && { place }), ...(color !== undefined && { color }), ...(opacity !== undefined && { opacity }) })
      const marked = (key: number, target: number) => {
        const { marks } = lastOf(key)
        return marks && scene[target].type === 'formula' ? { marks } : {}
      }
      const shared = changed(members.length > 0 ? lastOf(members[0]) : {})
      for (const [key, target] of pairs) listOf(key).push({ at, object: target, ...changed(lastOf(key)), ...marked(key, target), way: { from: before, ease: 'linear', isCut: true } })
      for (const key of rest) listOf(key).push({ at, object: lastOf(key).object, ...changed(lastOf(key)), opacity: 0 })
      for (const key of more) states.set(key, [{ at, object: key, ...shared }])
      members = [...pairs.map(([key]) => key), ...more]
    })
    changes[number] = members
    return number
  }

  // The end of a play

  function end(): undefined {
    const { time, ease, line, drafts, states } = play!
    const to = now + time
    const next = new Map<number, State[]>(states)
    for (const [key, { state, angle, turn, by, growth, bentWay, way }] of drafts) {
      if (bentWay) {
        next.set(key, statesAlong(key, bentWay, state))
        continue
      }
      let { place } = state
      if (turn || growth || by.some(value => value !== 0)) {
        place = movedBy(by, compose(turn ? turned(angle, turn.axis, turn.center) : STAYS, compose(growth ?? STAYS, place ?? STAYS)))
        const shown = scene[state.object]
        const { type } = shown
        const isFlat = type === 'area' || type === 'cells' || (type === 'determinant' && shown.dimension === 2)
        if (isFlat && !isInPlane(place)) throw new Impossible('An area stays in the plane of the first two axes')
        if (type === 'cells' && turn) throw new Impossible('Colored cells cannot turn')
      }
      const { object, color, opacity, marks } = state
      next.set(key, [{
        at: to, object, ...(place && { place }), ...(color !== undefined && { color }), ...(opacity !== undefined && { opacity }), ...(marks && marks.length > 0 && { marks }),
        way: { from: now, ease, ...way, ...(turn && { turn: { ...turn, angle, by } }) },
      }])
    }
    if (play!.bend) {
      bendAll(play!.bend, next)
      bends.push(play!.bend)
    }
    // The axes have their new shape by now
    const basis = (play!.space ?? space.at(-1)!).basis
    const look = play!.looks.length > 0 ? lookAfter(looks.at(-1)!, play!.looks, basis) : null
    if (steps.length >= LIMITS.animationSteps) throw new Impossible(`An animation can have up to ${LIMITS.animationSteps} play()`)
    for (const [key, list] of next) {
      count += list.length
      const track = tracks.get(key)
      if (track) track.push(...list)
      else if (list[0].way) trackOf(key).push(...list)
      else tracks.set(key, list)
    }
    if (play!.space) count = space.push(play!.space) && count + 1
    if (look) {
      count = looks.push({ at: to, ...look, way: { from: now, ease } }) && count + 1
      looked.push({ orders: play!.looks, basis })
    }
    if (count > LIMITS.animationStates) throw new Impossible(`The things of an animation can change up to ${LIMITS.animationStates.toLocaleString('en')} times together`)
    const from = now
    pass(time)
    steps.push({ from, to: now, ...(line !== null && { line }) })
    play = null
  }

  function frameTracks(): { frame?: FrameTracks } {
    const stays = new Set(kept.flatMap(leftOf).flatMap(key => [key, ...tracks.get(key)?.map(({ object }) => object) ?? []]))
    if (space.length === 1 && looks.length === 1 && bends.length === 0) return {}
    return { frame: { ...(bends.length > 0 && { bend: { states: bends, straight: { shift: [], scale: [] } } }), ...(space.length > 1 && { space, ...(stays.size > 0 && { kept: [...stays] }) }), ...(looks.length > 1 && { look: looks }) } }
  }

  function pass(time: number) {
    if (now + time > LIMITS.animationSeconds) throw new Impossible(`An animation can take up to ${LIMITS.animationSeconds / 60} minutes`)
    now += time
  }

  return {
    animate,
    timeline() {
      meetNew()
      if (now === 0) return null
      for (const [index, at] of born) if (at > 0 && !used.has(index) && !tracks.has(index)) tracks.set(index, [{ at, object: index }])
      // A track that never changes is an object like every other one
      const all = [...tracks].filter(([, track]) => track.length > 1 || track[0].at > 0 || track[0].opacity !== undefined)
      return { length: now, steps, tracks: all.sort(([a], [b]) => a - b).map(([, track]) => track), ...frameTracks() }
    },
  }
}
