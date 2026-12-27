import { axesOf, slidersOf } from '../../../core/board/inputs'
import type { KnownName } from '../../../runtime/protocol'
import { valuesOf } from '../../../store/runner'
import { findFrame, useApp } from '../../../store/state'

const arrayOf = (name: string, shape: number[]): KnownName =>
  ({ name, about: `array, ${shape.length > 1 ? shape.join(' × ') : `${shape[0]} values`}`, like: { type: 'ndarray', shape } })

/** The names that the code of a frame has without defining them. */
export function givenNames(id: string): KnownName[] {
  const state = useApp.getState()
  const frame = findFrame(state, id)
  if (!frame) return []
  const size = axesOf(frame).origin.length
  return [
    ...Object.entries(slidersOf(frame)).map(([name, value]): KnownName => ({ name, about: `slider, now ${value}`, like: { type: 'float' } })),
    ...['origin', ...['base_i', 'base_j', 'base_k'].slice(0, size)].map(name => arrayOf(name, [size])), arrayOf('basis_matrix', [size, size]),
  ]
}

/** Those and what the last run has left. Code of somebody else has only the first ones, until the user runs it. */
export function knownNames(id: string): KnownName[] {
  const left = useApp.getState().foreignIds.has(id) ? [] : valuesOf(id)
  return [...left, ...givenNames(id).filter(({ name }) => !left.some(one => one.name === name))]
}
