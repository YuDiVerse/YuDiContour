import { withDescendants } from '../core/board/commands'
import type { Film } from '../core/board/film'
import { fromPixels } from '../core/board/layout'
import { isText, type Scene } from '../core/board/scene'
import type { Frame } from '../core/board/schema'
import type { FormulaOutline } from '../core/text/outline'
import { formulaNow, momentsNow } from '../text/formulas'
import { useBuilding } from './building'
import { usePlaying } from './clock'
import { forget, useMoving } from './moving'
import { usePreferences, wantsStillness } from './preferences'
import { onUserRunsEnd, whenRunsEnd } from './runner'
import { useApp, type AppState } from './state'

/** Moves the clock of the animations. Python has nothing to do with it: `film.ts` makes the picture of a moment. */

const { getState, setState } = usePlaying

/** A page that was hidden goes on where it was, and does not jump. */
const LONGEST_STEP = 0.1
const SAME = 1e-6

type Films = AppState['films']
const all = (films: Films): Film[] => Object.values(films)

/** In seconds, and 0 without an animation. */
export const lengthOf = (films: Films): number => all(films).reduce((most, { timeline }) => Math.max(most, timeline.length), 0)

const known = new WeakMap<Films, readonly number[]>()

/** Something can be played. A frame that fills the board counts alone, with those inside of it. */
export function hasPlayer({ films, maximized, history: { board: { frames } } }: AppState): boolean {
  const ids = Object.keys(films)
  if (ids.length === 0 || !maximized) return ids.length > 0
  const inside = withDescendants(frames, [maximized.id])
  return ids.some(id => inside.has(id))
}

/** What is there from a moment on, without a `play` that brings it. */
const appearances = ({ timeline: { tracks } }: Film): number[] => tracks.flatMap(([{ at, opacity }]) => (at > 0 && opacity !== 0 ? [at] : []))

/** The moments at which one stops: the start, the end of each `play`, and where something is drawn after a `wait`. */
export function marksOf(films: Films): readonly number[] {
  let marks = known.get(films)
  if (!marks) {
    const ends = all(films).flatMap(film => [...film.timeline.steps.map(({ to }) => to), ...appearances(film)]).sort((a, b) => a - b)
    known.set(films, marks = [0, ...ends.filter((end, index) => index === 0 || end - ends[index - 1] > SAME)])
  }
  return marks
}

/** The last mark that is not after this moment. */
const markBefore = (marks: readonly number[], time: number): number | undefined => marks[marks.filter(mark => mark <= time + SAME).length - 1]

/** The mark after this moment or before it, or null when there is none. */
export function nextMark(films: Films, time: number | null, by: 1 | -1): number | null {
  const marks = marksOf(films)
  // After the last change nothing happens any more
  const now = Math.min(time ?? Infinity, marks[marks.length - 1])
  return (by === 1 ? marks.find(mark => mark > now + SAME) : markBefore(marks, now - 2 * SAME)) ?? null
}

/** The end is where a new run shows its last picture, whatever its length is. */
const momentOf = (films: Films, time: number): number | null => (time >= lengthOf(films) - SAME ? null : Math.max(0, time))

export function goTo(time: number | null): void {
  stop()
  setState({ time: time === null ? null : momentOf(useApp.getState().films, time), wasUsed: true })
}

/** False when there is no mark on this side. */
export function goToMark(by: 1 | -1): boolean {
  const { films } = useApp.getState()
  const mark = nextMark(films, getState().time, by)
  if (mark === null) return false
  goTo(mark === marksOf(films).at(-1) ? null : mark)
  return true
}

const withEach = (films: Films, change: (film: Film) => Film): Films => Object.fromEntries(Object.entries(films).map(([id, film]) => [id, change(film)]))

let request = 0
/** Where it is. With reduced motion the picture stays behind at the last mark. */
let position = 0

function stop() {
  if (request !== 0) cancelAnimationFrame(request)
  request = 0
  if (getState().direction !== 0) setState({ direction: 0 })
}

export function play(direction: 1 | -1 = 1): void {
  const { films } = useApp.getState()
  const length = lengthOf(films)
  if (length === 0) return
  const { time } = getState()
  const now = Math.min(time ?? length, length)
  position = direction === 1 ? (time === null ? 0 : now) : (now === 0 ? length : now)
  cancelAnimationFrame(request)
  setState({ direction, time: momentOf(films, position), wasUsed: true })
  let last = performance.now()
  request = requestAnimationFrame(function step(moment) {
    const passed = Math.min(LONGEST_STEP, Math.max(0, moment - last) / 1000)
    last = moment
    if (advance(passed)) request = requestAnimationFrame(step)
  })
}

/** False at the end. */
function advance(seconds: number): boolean {
  const { films } = useApp.getState()
  const { direction, speed, repeats } = getState()
  const length = lengthOf(films)
  position += direction * speed * seconds
  const isOver = direction === 1 ? position >= length : position <= 0
  if (isOver && !repeats) {
    setState({ direction: 0, time: direction === 1 ? null : 0 })
    return false
  }
  if (isOver) position = Math.min(length, Math.max(0, position - direction * length))
  setState({ time: momentOf(films, wantsStillness() ? markBefore(marksOf(films), position)! : position) })
  return true
}

export const togglePlay = (): void => { if (getState().direction === 0) play(1); else stop() }

/** Never when the system asks for less movement. */
function mayPlayAlone(occasion: 'run' | 'shared'): boolean {
  const { playsAlone } = usePreferences.getState()
  return playsAlone !== 'never' && (occasion === 'run' || playsAlone === 'shared') && !wantsStillness()
}

/** From the start, when the user wants it to play alone at this occasion. */
export function playAlone(occasion: 'run' | 'shared'): void {
  if (!mayPlayAlone(occasion)) return
  if (lengthOf(useApp.getState().films) === 0) return
  stop()
  setState({ time: 0 })
  play(1)
}

/**
 * Another step of a lesson comes, or a board that we made. What is there now stays at its end until its new picture is there, and the
 * new pictures wait at their start for `playWhenThere`.
 */
export function holdStart(): void {
  if (!mayPlayAlone('run')) return
  const isComing = hasPlayer(useApp.getState())
  stop()
  useApp.setState(({ films }) => ({ films: withEach(films, film => (film.awake ? film : film.resting())) }))
  setState({ time: 0, isComing })
}

/** Plays what `holdStart` has waited for, once the pictures of all frames are there. Not when the user was faster. */
export function playWhenThere(): void {
  whenRunsEnd(() => {
    const { time, direction } = getState()
    // A frame whose picture is the same as before did not run again
    useApp.setState(({ films }) => (all(films).some(({ awake }) => awake) ? { films: withEach(films, film => film.awake?.() ?? film) } : {}))
    setState({ isComing: false })
    if (time !== 0 || direction !== 0) return
    if (lengthOf(useApp.getState().films) === 0) setState({ time: null })
    else playAlone('run')
  })
}

/** The moment that the user chose, for pictures and for others. While it plays nobody has chosen one. */
export const chosenMoment = (): number | null => (getState().direction === 0 ? getState().time : null)

/** Another picture than the last one is there, and nothing of it is where the code says. */
export const isElsewhere = (frameId: string): boolean => getState().time !== null && useApp.getState().films[frameId] !== undefined

/** The outline of a formula when it is ready, for a film. */
function outlineOf(latex: string): FormulaOutline | null {
  const formula = formulaNow(latex)
  return formula && !('problem' in formula) ? formula : null
}

/** The scenes at a moment. `textColour` is that of a text without one. */
export function scenesAt({ scenes, films }: Pick<AppState, 'scenes' | 'films'>, time: number | null, textColour: string, frames: readonly Frame[]): Readonly<Record<string, Scene>> {
  const ids = Object.keys(films)
  if (time === null || ids.length === 0) return scenes
  return {
    ...scenes, ...Object.fromEntries(ids.map(id => {
      const frame = frames.find(one => one.id === id)
      return [id, films[id].at(time, { textColour, outlines: { outlineOf, toFrame: frame?.mode === '2d' ? fromPixels(frames, frame) : null } })]
    })),
  }
}

useApp.subscribe(({ films, history }, before) => {
  if (history.board.id !== before.history.board.id) {
    stop()
    setState({ time: null, wasUsed: false, isComing: false })
  } else if (films !== before.films && Object.keys(films).length === 0 && !getState().isComing) goTo(null)
  // Before it is needed
  if (films !== before.films && all(films).some(({ scene }) => scene.some(isText))) momentsNow()
})

onUserRunsEnd(() => playAlone('run'))

/** What the code says is what is there at the end, so whoever changes something sees that. */
const showEnd = () => { if (getState().time !== null) goTo(null) }
useMoving.subscribe(({ picked }, before) => { if (picked && !before.picked) showEnd() })
useBuilding.subscribe(({ building }, before) => { if (building && !before.building) showEnd() })
usePlaying.subscribe(({ time }, before) => { if (time !== null && before.time === null) forget() })
