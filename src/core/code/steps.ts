import type { FilmData } from '../board/film'
import { drawnOf, type DrawnObject } from '../board/scene'
import type { State, Step } from '../board/timeline'
import { numberText } from '../math/ticks'
import { length, type Vec3 } from '../math/vec'
import type { FrameAxes } from './axes'
import { describeObject, listObjects } from './describe'

/** What one `play` of an animation does, in words, for people who cannot see it. */

/** A longer list says less. */
const MOST = 5
const SAME = 1e-6

const isThere = ({ opacity = 1 }: State) => opacity > 0

const tuple = (vector: Vec3) => `(${(Math.abs(vector[2]) < SAME ? vector.slice(0, 2) : vector).map(numberText).join(', ')})`

/** How a thing gets from one state to another one of the same object. */
function changesBetween(a: State, b: State): string[] {
  const texts: string[] = []
  const size = ({ place }: State) => (place ? length(place.basis[0]) : 1)
  const { turn } = b.way ?? {}
  if (turn) texts.push(`turns by ${numberText(turn.angle * 180 / Math.PI)}°`)
  const growth = size(b) / size(a)
  if (Math.abs(growth - 1) > SAME) texts.push(growth > 1 ? `gets ${numberText(growth)} times as large` : `shrinks to ${numberText(100 * growth)}%`)
  const origin = (state: State): Vec3 => state.place?.origin ?? [0, 0, 0]
  const by = turn?.by ?? origin(b).map((value, axis) => value - origin(a)[axis]) as Vec3
  // Whatever grows from its middle has another origin too
  if ((turn || Math.abs(growth - 1) <= SAME) && length(by) > SAME) texts.push(`moves by ${tuple(by)}`)
  if (a.color !== b.color) texts.push('changes its colour')
  const [before, after] = [a.opacity ?? 1, b.opacity ?? 1]
  if (after < before) texts.push('fades')
  else if (after > before) texts.push('gets stronger')
  for (const { part, number, color, box } of b.marks ?? []) {
    const old = a.marks?.find(one => one.part === part && one.number === number)
    if (color !== undefined && color !== old?.color) texts.push(`colours ${part}`)
    if (box !== undefined && box !== old?.box) texts.push(`shows a frame around ${part}`)
  }
  for (const { part, number, box } of a.marks ?? []) {
    if (box !== undefined && b.marks?.find(one => one.part === part && one.number === number)?.box === undefined) texts.push(`takes the frame from ${part}`)
  }
  return texts
}

/** `code` is null when it has changed since the run, because its lines can be others now. */
export function tellStep({ scene, timeline: { tracks } }: FilmData, { from, to }: Step, code: string | null, axes: FrameAxes): string {
  const names = new Map<DrawnObject, string>()
  for (const { object, title } of listObjects(scene, code, axes)) names.set(object, title)
  const nameOf = ({ object }: State) => {
    const [drawn] = drawnOf([scene[object]])
    // Several objects of one line share the name of the first one
    return /^\d/.test(names.get(drawn) ?? '') ? describeObject(drawn, null, axes).title : names.get(drawn) ?? describeObject(drawn, null, axes).title
  }
  const texts = tracks.flatMap((track): string[] => {
    const inside = track.filter(({ at, way }) => (way ? way.from >= from - SAME && at <= to + SAME : at > 0 && at >= from - SAME && at < to - SAME))
    if (inside.length === 0) return []
    const last = inside[inside.length - 1]
    const before = track[track.indexOf(inside[0]) - 1] as State | undefined
    if (!before || !isThere(before)) return isThere(last) ? [`${nameOf(last)} ${last.way?.isWritten ? 'is written' : 'appears'}`] : []
    if (!isThere(last)) return [`${nameOf(before)} disappears`]
    if (before.object !== last.object) {
      const [a, b] = [nameOf(before), nameOf(last)]
      return [a === b ? `${a} changes` : `${a} becomes ${b}`]
    }
    const changes = changesBetween(before, last)
    return changes.length > 0 ? [`${nameOf(last)} ${changes.join(' and ')}`] : []
  })
  const more = texts.length - MOST
  return texts.length === 0 ? 'Nothing changes' : `${texts.slice(0, MOST).join('. ')}${more > 0 ? `. And ${more} more` : ''}`
}
